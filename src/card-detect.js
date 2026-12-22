// Shared card-scan geometry and image helpers. The model itself lives in
// card-scan.js so a new export can be swapped in without touching the flow.

export const SCAN = {
  // Single-class YOLO11-seg exports. The default still/upload model is
  // cards.onnx at 384 square with 32 mask prototypes; a 320, 384 or 512 export
  // is selected by modelSide. Swap weights by replacing models/segments/*.onnx
  // (copied to dist/), or pass options.model/options.modelSide to the worker.
  modelFile: 'cards.onnx',
  modelSide: 384,
  // Optional model for the light live viewfinder pass (for example 320/384
  // while stills use 512). Null uses modelFile/modelSide. Upload/review and
  // capture scans use modelFile/modelSide unless captureModelFile is set.
  liveModelFile: null,
  liveModelSide: null,
  // Capture-time full scan uses the still model (its masks gave the cleanest
  // overlapped crops in the camera regression). When that scan finds nothing
  // (pale or close-up cards), the monitor retries the frame with this fallback.
  captureModelFile: null,
  captureModelSide: null,
  captureFallbackModelFile: 'cards-512.onnx',
  captureFallbackModelSide: 512,
  // Live fallback: when the primary live model finds nothing, the monitor can
  // retry the frame with a stronger model before the tick is declared empty.
  liveFallbackModelFile: 'cards-512.onnx',
  liveFallbackModelSide: 512,
  // Two-stage confidence: proposals are decoded at decodeConfidence so weak
  // views can add geometry/masks and merge across views; a cluster then has to
  // reach confidence (0.35 by default) to be accepted. Live keeps the older
  // 0.40 accept bar and may use its own decode base.
  liveConfidence: 0.4,
  liveDecodeConfidence: null,
  confidence: 0.35,
  decodeConfidence: 0.3,
  iou: 0.55,
  decodeMaxCards: 32,
  maxCards: 32,
  liveMaxCards: 16,
  working: 1024,
  edgeWorking: 1800,
  tileGrid: 3,
  tileFraction: 0.58,
  minCardFraction: 0.085,
  maxAspect: 2.55,
  contrast: { radius: 2, amount: 2.2 },
  clahe: { grid: 8, clip: 3 },
  tilePrep: 'plain',
  // 'fallback' (shipped): full plain + full CLAHE, with tiles only when the
  // full views find nothing. 'dense' also tiles whenever the full view finds
  // several cards; it suits the old synthetic-only model but the fine-tuned
  // model over-detects on tiles.
  tiles: 'fallback',
  cluster: { bbox: 0.42, mask: 0.52, edge: 0.35 },
  suppress: { containment: 0.8, areaRatio: 1.8, scoreGap: 0.06, smallRatio: 0.3 },
  edge: { strongFraction: 0.3, score: 0.8 },
  reject: { fraction: 0.3, overlap: 0.08, area: 0.55 },
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

export function createCanvas(width, height) {
  const w = Math.max(1, Math.round(width)),
    h = Math.max(1, Math.round(height))
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  return new OffscreenCanvas(w, h)
}

// High quality downscale. Canvas smoothing is area-like on Chromium, unlike
// the one-step 2800 -> 384 draw that aliased small cards in the old review path.
export function fitCanvas(source, maxSide, background = '#fff') {
  const s = Math.min(1, maxSide / Math.max(source.width, source.height))
  const c = createCanvas(source.width * s, source.height * s)
  const ctx = c.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, c.width, c.height)
  }
  ctx.drawImage(source, 0, 0, c.width, c.height)
  return c
}

export function canvasPixels(canvas) {
  return canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height)
}

// Draw one source rectangle as a letterboxed square view at the model size.
// Pick the model file and input size for one scan. Live ticks may use a
// lighter second model (config.liveModelFile/liveModelSide); uploads, review
// and the capture-time full scan use modelFile/modelSide. Explicit options win
// so probes and tests can pin any candidate.
export function resolveModel(live, options = {}, config = SCAN, capture = false) {
  const still = { file: config.modelFile || 'cards.onnx', side: config.modelSide || 384 }
  const captureChoice =
    capture && config.captureModelFile
      ? { file: config.captureModelFile, side: config.captureModelSide || still.side }
      : still
  const liveChoice =
    live && config.liveModelFile
      ? { file: config.liveModelFile, side: config.liveModelSide || still.side }
      : still
  // options.model pins one model for this scan regardless of mode. A bare
  // options.modelSide is the still input size passed through the config merge;
  // it must not override liveModelSide on a live tick that has its own model.
  const chosen = live ? liveChoice : captureChoice
  if (options.model) return { file: options.model, side: options.modelSide || chosen.side }
  if (options.modelSide && !(live && config.liveModelFile)) return { file: chosen.file, side: options.modelSide }
  return chosen
}

// Confidence for one scan: live ticks may use their own threshold, while
// uploads, review and capture scans use the still confidence.
export function resolveConfidence(live, options = {}, config = SCAN) {
  if (options.confidence != null) return options.confidence
  return live && config.liveConfidence != null ? config.liveConfidence : config.confidence
}

// Base decode threshold for multi-view proposals. It is capped by the accept
// threshold so a high final bar never decodes looser than it accepts.
export function resolveDecodeConfidence(live, options = {}, config = SCAN) {
  const accept = resolveConfidence(live, options, config)
  const base =
    live && config.liveDecodeConfidence != null ? config.liveDecodeConfidence : config.decodeConfidence
  return base == null ? accept : Math.min(accept, base)
}

export function drawView(source, view, size = SCAN.modelSide) {
  const scale = size / Math.max(view.w, view.h)
  const mw = Math.max(1, Math.round(view.w * scale)),
    mh = Math.max(1, Math.round(view.h * scale))
  const dx = Math.floor((size - mw) / 2),
    dy = Math.floor((size - mh) / 2)
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#727272'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(source, view.x, view.y, view.w, view.h, dx, dy, mw, mh)
  return { canvas, scale, dx, dy, mw, mh }
}

export function fullView(width, height) {
  return { id: 'full', x: 0, y: 0, w: width, h: height }
}

// Overlapping tile grid. Cards stay large in each 384px view.
export function tileViews(width, height, { grid = SCAN.tileGrid, fraction = SCAN.tileFraction } = {}) {
  const n = Math.max(1, Math.min(grid, 5))
  if (n === 1) return [fullView(width, height)]
  const tw = Math.min(width, width * fraction),
    th = Math.min(height, height * fraction)
  const xs = Array.from({ length: n }, (_, i) => Math.round(((width - tw) * i) / (n - 1)))
  const ys = Array.from({ length: n }, (_, i) => Math.round(((height - th) * i) / (n - 1)))
  const views = []
  for (const y of ys) for (const x of xs) views.push({ id: `t${n}-${x}-${y}`, x, y, w: tw, h: th })
  return views
}

// Local contrast on luminance (unsharp mask). Chroma is preserved; radius is
// in pixels of the view raster, so it matches the captured size of the card.
export function unsharpCanvas(canvas, { radius = SCAN.contrast.radius, amount = SCAN.contrast.amount } = {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const w = canvas.width,
    h = canvas.height,
    n = w * h
  const img = ctx.getImageData(0, 0, w, h),
    d = img.data
  const luma = new Float32Array(n),
    tmp = new Float32Array(n),
    blur = new Float32Array(n)
  for (let i = 0; i < n; i++) luma[i] = (d[4 * i] * 77 + d[4 * i + 1] * 150 + d[4 * i + 2] * 29) / 256
  const r = Math.max(1, Math.round(radius)),
    win = 2 * r + 1
  for (let y = 0; y < h; y++) {
    let sum = 0
    const row = y * w
    for (let x = -r; x <= r; x++) sum += luma[row + clamp(x, 0, w - 1)]
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win
      sum += luma[row + clamp(x + r + 1, 0, w - 1)] - luma[row + clamp(x - r, 0, w - 1)]
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0
    for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x]
    for (let y = 0; y < h; y++) {
      blur[y * w + x] = sum / win
      sum += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x]
    }
  }
  for (let i = 0; i < n; i++) {
    const delta = amount * (luma[i] - blur[i])
    d[4 * i] = clamp(Math.round(d[4 * i] + delta), 0, 255)
    d[4 * i + 1] = clamp(Math.round(d[4 * i + 1] + delta), 0, 255)
    d[4 * i + 2] = clamp(Math.round(d[4 * i + 2] + delta), 0, 255)
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

// Per-channel percentile stretch for the edge fallback. White-on-white cards
// often differ from the wall mostly in colour temperature, so stretching each
// channel keeps the boundary that a luma-only stretch would erase.
export function stretchImage({ width, height, data }, cut = 0.015) {
  const n = width * height,
    out = new Uint8ClampedArray(data.length)
  for (let c = 0; c < 3; c++) {
    const hist = new Uint32Array(256)
    for (let i = 0; i < n; i++) hist[data[4 * i + c]]++
    let lo = 0,
      hi = 255,
      acc = 0
    for (let v = 0; v < 256; v++) {
      acc += hist[v]
      if (acc > n * cut) {
        lo = v
        break
      }
    }
    acc = 0
    for (let v = 255; v >= 0; v--) {
      acc += hist[v]
      if (acc > n * cut) {
        hi = v
        break
      }
    }
    const range = Math.max(8, hi - lo)
    for (let i = 0; i < n; i++)
      out[4 * i + c] = clamp(Math.round(((data[4 * i + c] - lo) * 255) / range), 0, 255)
  }
  for (let i = 0; i < n; i++) out[4 * i + 3] = 255
  return { width, height, data: out }
}

// Compact CLAHE on luminance. White cards on white walls gain edges that the
// global detector misses; this is only used as a fallback.
export function claheImage({ width, height, data }, { grid = 8, clip = 3 } = {}) {
  const n = width * height,
    gray = new Uint8Array(n)
  for (let i = 0; i < n; i++) gray[i] = (data[4 * i] * 77 + data[4 * i + 1] * 150 + data[4 * i + 2] * 29) >> 8
  const gx = Math.max(1, Math.min(grid, width)),
    gy = Math.max(1, Math.min(grid, height)),
    tw = Math.ceil(width / gx),
    th = Math.ceil(height / gy)
  const luts = new Uint8Array(gx * gy * 256)
  for (let ty = 0; ty < gy; ty++) {
    for (let tx = 0; tx < gx; tx++) {
      const x0 = tx * tw,
        x1 = Math.min(width, x0 + tw),
        y0 = ty * th,
        y1 = Math.min(height, y0 + th)
      const hist = new Uint32Array(256)
      let count = 0
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          hist[gray[y * width + x]]++
          count++
        }
      }
      if (!count) continue
      const limit = Math.max(1, Math.round((clip * count) / 256))
      let excess = 0
      for (let v = 0; v < 256; v++) {
        if (hist[v] > limit) {
          excess += hist[v] - limit
          hist[v] = limit
        }
      }
      const add = Math.floor(excess / 256),
        rem = excess % 256
      for (let v = 0; v < 256; v++) hist[v] += add + (v < rem ? 1 : 0)
      const base = (ty * gx + tx) * 256
      let cdf = 0
      for (let v = 0; v < 256; v++) {
        cdf += hist[v]
        luts[base + v] = clamp(Math.round((cdf * 255) / count), 0, 255)
      }
    }
  }
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < height; y++) {
    const fy = clamp(((y + 0.5) * gy) / height - 0.5, 0, gy - 1),
      y0 = Math.floor(fy),
      y1 = Math.min(gy - 1, y0 + 1),
      wy = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = clamp(((x + 0.5) * gx) / width - 0.5, 0, gx - 1),
        x0 = Math.floor(fx),
        x1 = Math.min(gx - 1, x0 + 1),
        wx = fx - x0
      const v = gray[y * width + x]
      const l00 = luts[(y0 * gx + x0) * 256 + v],
        l10 = luts[(y0 * gx + x1) * 256 + v],
        l01 = luts[(y1 * gx + x0) * 256 + v],
        l11 = luts[(y1 * gx + x1) * 256 + v]
      const top = l00 * (1 - wx) + l10 * wx,
        bottom = l01 * (1 - wx) + l11 * wx
      const o = clamp(Math.round(top * (1 - wy) + bottom * wy), 0, 255)
      const i = (y * width + x) * 4
      out[i] = out[i + 1] = out[i + 2] = o
      out[i + 3] = 255
    }
  }
  return { width, height, data: out }
}

// Apply CLAHE to a view canvas in place (luminance, chroma preserved by
// adding the luminance delta to each channel).
export function claheCanvas(canvas, { grid = 8, clip = 3 } = {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const w = canvas.width,
    h = canvas.height,
    img = ctx.getImageData(0, 0, w, h)
  const out = claheImage({ width: w, height: h, data: img.data }, { grid, clip })
  ctx.putImageData(new ImageData(out.data, w, h), 0, 0)
  return canvas
}

// ---- local mask helpers (raster pixels in the common working frame) ----

export function maskOverlap(a, b) {
  const x0 = Math.max(a.x, b.x),
    y0 = Math.max(a.y, b.y),
    x1 = Math.min(a.x + a.w, b.x + b.w),
    y1 = Math.min(a.y + a.h, b.y + b.h)
  if (x1 <= x0 || y1 <= y0) return 0
  let inter = 0
  for (let y = y0; y < y1; y++) {
    let ia = (y - a.y) * a.w + (x0 - a.x),
      ib = (y - b.y) * b.w + (x0 - b.x)
    for (let x = x0; x < x1; x++, ia++, ib++) if (a.data[ia] && b.data[ib]) inter++
  }
  return inter
}

export function maskArea(mask) {
  let area = 0
  for (let i = 0; i < mask.data.length; i++) if (mask.data[i]) area++
  return area
}

export function unionMasks(a, b) {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y),
    r = Math.max(a.x + a.w, b.x + b.w),
    bottom = Math.max(a.y + a.h, b.y + b.h)
  const w = r - x,
    h = bottom - y,
    data = new Uint8Array(w * h)
  for (const m of [a, b]) {
    for (let j = 0; j < m.h; j++)
      data.set(m.data.subarray(j * m.w, (j + 1) * m.w), (m.y - y + j) * w + (m.x - x))
  }
  return { x, y, w, h, data }
}

const bboxOfMask = (m) => ({ x: m.x, y: m.y, w: m.w, h: m.h })
const bboxOfPoints = (points) => {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export function bboxIou(a, b) {
  const x0 = Math.max(a.x, b.x),
    y0 = Math.max(a.y, b.y),
    x1 = Math.min(a.x + a.w, b.x + b.w),
    y1 = Math.min(a.y + a.h, b.y + b.h)
  if (x1 <= x0 || y1 <= y0) return 0
  const inter = (x1 - x0) * (y1 - y0)
  return inter / (a.w * a.h + b.w * b.h - inter || 1)
}

// Scanline fill of a convex quad into a local work-raster mask.
export function rasterizeQuad(quad, workW, workH) {
  const box = bboxOfPoints(quad)
  const x0 = clamp(Math.floor(box.x), 0, workW - 1),
    y0 = clamp(Math.floor(box.y), 0, workH - 1),
    x1 = clamp(Math.ceil(box.x + box.w), x0 + 1, workW),
    y1 = clamp(Math.ceil(box.y + box.h), y0 + 1, workH)
  const w = x1 - x0,
    h = y1 - y0,
    data = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const cy = y0 + y + 0.5
    const xs = []
    for (let i = 0; i < quad.length; i++) {
      const a = quad[i],
        b = quad[(i + 1) % quad.length]
      if (a.y === b.y) continue
      if ((a.y <= cy && b.y > cy) || (b.y <= cy && a.y > cy)) {
        xs.push(a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x))
      }
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = clamp(Math.ceil(xs[k] - 0.5), 0, w),
        to = clamp(Math.ceil(xs[k + 1] - 0.5), 0, w)
      for (let x = from; x < to; x++) data[y * w + x] = 1
    }
  }
  return { x: x0, y: y0, w, h, data }
}

export function maskContainment(a, b) {
  if (!a.area) return 0
  return maskOverlap(a, b) / a.area
}

// Map one decoded view mask into the shared working raster.
export function proposalFromView({
  card,
  labels,
  view,
  viewId,
  prep = 'plain',
  sourceW,
  sourceH,
  workW,
  workH,
  config = SCAN,
}) {
  const [bx, by, bw, bh] = card.bbox
  const sbox = { x: view.x + bx, y: view.y + by, w: bw, h: bh }
  const longSide = Math.max(sbox.w, sbox.h),
    shortSide = Math.max(1, Math.min(sbox.w, sbox.h))
  if (!(longSide > 0) || longSide < config.minCardFraction * Math.max(sourceW, sourceH)) return null
  if (longSide / shortSide > config.maxAspect) return null
  const sx = workW / sourceW,
    sy = workH / sourceH
  const x0 = clamp(Math.floor(sbox.x * sx), 0, workW - 1),
    y0 = clamp(Math.floor(sbox.y * sy), 0, workH - 1),
    x1 = clamp(Math.ceil((sbox.x + sbox.w) * sx), x0 + 1, workW),
    y1 = clamp(Math.ceil((sbox.y + sbox.h) * sy), y0 + 1, workH)
  const w = x1 - x0,
    h = y1 - y0,
    data = new Uint8Array(w * h)
  const rxPerSource = view.mw / view.w,
    ryPerSource = view.mh / view.h
  let area = 0
  for (let wy = 0; wy < h; wy++) {
    const sy1 = (y0 + wy + 0.5) / sy
    const ry = clamp(Math.floor((sy1 - view.y) * ryPerSource), 0, view.mh - 1)
    const srcRow = ry * view.mw
    const outRow = wy * w
    for (let wx = 0; wx < w; wx++) {
      const sx1 = (x0 + wx + 0.5) / sx
      const rx = clamp(Math.floor((sx1 - view.x) * rxPerSource), 0, view.mw - 1)
      if (labels[srcRow + rx] === card.id) {
        data[outRow + wx] = 1
        area++
      }
    }
  }
  if (!area) return null
  return {
    edge: false,
    score: card.score,
    detail: longSide * view.scale,
    mask: { x: x0, y: y0, w, h, data },
    area,
    prep,
    viewId,
  }
}

// Edge proposal: quad in the edge raster coordinates, mapped into the work raster.
export function proposalFromQuad(quad, { edgeW, edgeH, sourceW, sourceH, workW, workH, config = SCAN }) {
  const box = bboxOfPoints(quad)
  const srcLong = Math.max(sourceW, sourceH)
  const scaleToSource = srcLong / Math.max(edgeW, edgeH)
  const longSide = Math.max(box.w, box.h) * scaleToSource
  if (longSide < config.minCardFraction * srcLong) return null
  if (longSide / Math.max(1, Math.min(box.w, box.h) * scaleToSource) > config.maxAspect * 1.08) return null
  const sx = workW / edgeW,
    sy = workH / edgeH
  const mapped = quad.map((p) => ({ x: clamp(p.x * sx, 0, workW), y: clamp(p.y * sy, 0, workH) }))
  const mask = rasterizeQuad(mapped, workW, workH)
  const area = maskArea(mask)
  if (!area) return null
  return {
    edge: true,
    score: config.edge.score,
    detail: longSide * (workW / sourceW),
    mask,
    area,
    prep: 'edge',
    viewId: 'edge',
  }
}

function newCluster(p) {
  const seg = p.edge ? null : p.mask
  const edge = p.edge ? p.mask : null
  const mask = seg || edge
  return {
    members: [p],
    seg,
    edge,
    edgeOnly: !!edge,
    bbox: bboxOfMask(mask),
    area: p.area,
    score: p.score,
    detail: p.detail,
    mask,
  }
}

function addToCluster(cluster, p) {
  cluster.members.push(p)
  // A much coarser whole-frame view can merge several neighbours into one box.
  // Keep the detailed mask and ignore that coarse proposal when it is bigger.
  const coarse = cluster.seg && p.detail < cluster.detail * 0.7 && p.area > cluster.area * 1.3
  if (p.edge) cluster.edge = unionMasks(cluster.edge, p.mask)
  else if (!coarse) {
    cluster.seg = unionMasks(cluster.seg, p.mask)
    cluster.edgeOnly = false
  }
  const mask = cluster.seg || cluster.edge
  cluster.mask = mask
  cluster.bbox = bboxOfMask(mask)
  cluster.area = maskArea(mask)
  cluster.score = Math.max(cluster.score, p.score)
  cluster.detail = Math.max(cluster.detail, p.detail)
}

export function summarizeProposals(proposals, config = SCAN) {
  const list = proposals.filter(Boolean).sort((a, b) => b.score - a.score || b.detail - a.detail)
  const clusters = []
  for (const p of list) {
    if (!p.area) continue
    let best = null,
      bestScore = 0
    const box = bboxOfMask(p.mask)
    for (const c of clusters) {
      const bi = bboxIou(c.bbox, box)
      const overlap = maskOverlap(c.mask, p.mask)
      const mi = overlap / (c.area + p.area - overlap || 1)
      // Edge rectangles match by box only: their full-rectangle mask must not
      // swallow a different overlapping card seen with its own mask.
      const same =
        p.edge || c.edgeOnly
          ? bi >= config.cluster.edge
          : (bi >= config.cluster.bbox && mi >= 0.2) || mi >= config.cluster.mask
      if (!same) continue
      const rank = bi + mi
      if (rank > bestScore) {
        bestScore = rank
        best = c
      }
    }
    if (best) addToCluster(best, p)
    else clusters.push(newCluster(p))
  }

  // Drop fragments that sit inside a larger, stronger detection. This removes
  // duplicate sub-boxes on dense piles and text/logo fragments on a big card.
  const keep = []
  for (const c of clusters) {
    let parent = null
    for (const d of clusters) {
      if (d === c || d.area < c.area * config.suppress.areaRatio) continue
      const contained = maskContainment(c, d) >= config.suppress.containment
      if (!contained) continue
      if (d.edgeOnly && !c.edgeOnly) {
        parent = d
        break
      }
      if (
        !c.edgeOnly &&
        !d.edgeOnly &&
        (c.score <= d.score - config.suppress.scoreGap || c.area <= d.area * config.suppress.smallRatio)
      ) {
        parent = d
        break
      }
    }
    if (!parent) keep.push(c)
  }
  return keep
}

// Smallest enclosing rectangle of the mask pixels, at 1 degree steps. The angle
// is in the same convention as cardBounds so the crop and outline agree.
export function maskQuad(mask, grow = 0) {
  const { x: ox, y: oy, w, h, data } = mask
  const edge = []
  for (let y = 0; y < h; y++) {
    let l = -1,
      r = -1
    for (let x = 0; x < w; x++) {
      if (data[y * w + x]) {
        if (l < 0) l = x
        r = x
      }
    }
    if (l >= 0) edge.push(l, y, r + 1, y, r + 1, y + 1, l, y + 1)
  }
  if (!edge.length) return []
  let best
  for (let deg = -45; deg < 45; deg++) {
    const angle = (deg * Math.PI) / 180,
      c = Math.cos(angle),
      s = Math.sin(angle)
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity
    for (let i = 0; i < edge.length; i += 2) {
      const u = edge[i] * c + edge[i + 1] * s,
        v = edge[i + 1] * c - edge[i] * s
      if (u < left) left = u
      if (u > right) right = u
      if (v < top) top = v
      if (v > bottom) bottom = v
    }
    const bw = right - left,
      bh = bottom - top
    if (!best || bw * bh < best.area) best = { angle, left, top, w: bw, h: bh, area: bw * bh }
  }
  const { angle, left, top, w: bw, h: bh } = best
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const l = left - grow,
    t = top - grow,
    r = left + bw + grow,
    b = top + bh + grow
  const at = (u, v) => ({
    x: ox + 0.5 + (u * c - v * s),
    y: oy + 0.5 + (u * s + v * c),
  })
  return [at(l, t), at(r, t), at(r, b), at(l, b)]
}

// Row extents follow the visible shape, so a covered corner stays out of the
// outline instead of being replaced by the convex hull.
export function maskPolygon(mask, maxPoints = 48) {
  const { x: ox, y: oy, w, h, data } = mask
  const left = [],
    right = []
  for (let y = 0; y < h; y++) {
    let l = -1,
      r = -1
    for (let x = 0; x < w; x++) {
      if (data[y * w + x]) {
        if (l < 0) l = x
        r = x
      }
    }
    if (l >= 0) {
      left.push({ x: ox + l, y: oy + y })
      right.push({ x: ox + r + 1, y: oy + y + 1 })
    }
  }
  if (!left.length) return []
  const points = left.concat(right.reverse())
  if (points.length <= maxPoints) return points
  const step = Math.ceil(points.length / maxPoints)
  const out = []
  for (let i = 0; i < points.length; i += step) out.push(points[i])
  return out
}

// Keep the largest connected visible region. Tiny stray pixels from a merged
// neighbour would otherwise skew the card's crop rectangle.
export function largestComponent(mask) {
  const { x, y, w, h, data } = mask
  const seen = new Uint8Array(w * h),
    stack = new Int32Array(w * h)
  let best = null
  for (let i = 0; i < data.length; i++) {
    if (!data[i] || seen[i]) continue
    let top = 0,
      size = 0
    seen[i] = 1
    stack[top++] = i
    const pixels = []
    while (top) {
      const p = stack[--top]
      pixels.push(p)
      size++
      const px = p % w,
        py = (p / w) | 0
      if (px > 0 && data[p - 1] && !seen[p - 1]) {
        seen[p - 1] = 1
        stack[top++] = p - 1
      }
      if (px + 1 < w && data[p + 1] && !seen[p + 1]) {
        seen[p + 1] = 1
        stack[top++] = p + 1
      }
      if (py > 0 && data[p - w] && !seen[p - w]) {
        seen[p - w] = 1
        stack[top++] = p - w
      }
      if (py + 1 < h && data[p + w] && !seen[p + w]) {
        seen[p + w] = 1
        stack[top++] = p + w
      }
    }
    if (!best || size > best.size) best = { size, pixels }
  }
  if (!best) return { x, y, w, h, data: new Uint8Array(w * h), removed: [], size: 0 }
  const keep = new Uint8Array(w * h),
    removed = []
  for (const p of best.pixels) keep[p] = 1
  for (let i = 0; i < data.length; i++) if (data[i] && !keep[i]) removed.push(i)
  return { x, y, w, h, data: keep, removed, size: best.size }
}

export function erodeMask(mask, radius) {
  const { w, h, data } = mask,
    tmp = new Uint8Array(w * h),
    out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let keep = 1
      for (let k = -radius; k <= radius; k++) {
        const xx = x + k
        if (xx < 0 || xx >= w || !data[y * w + xx]) {
          keep = 0
          break
        }
      }
      tmp[y * w + x] = keep
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let keep = tmp[y * w + x]
      if (keep) {
        for (let k = -radius; k <= radius; k++) {
          const yy = y + k
          if (yy < 0 || yy >= h || !tmp[yy * w + x]) {
            keep = 0
            break
          }
        }
      }
      out[y * w + x] = keep
    }
  }
  return { x: mask.x, y: mask.y, w, h, data: out }
}

export function dilateMask(mask, radius) {
  const { w, h, data } = mask,
    tmp = new Uint8Array(w * h),
    out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let keep = 0
      for (let k = -radius; k <= radius && !keep; k++) {
        const xx = x + k
        if (xx >= 0 && xx < w && data[y * w + xx]) keep = 1
      }
      tmp[y * w + x] = keep
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let keep = 0
      for (let k = -radius; k <= radius && !keep; k++) {
        const yy = y + k
        if (yy >= 0 && yy < h && tmp[yy * w + x]) keep = 1
      }
      out[y * w + x] = keep
    }
  }
  return { x: mask.x, y: mask.y, w, h, data: out }
}

export function fillHoles(mask) {
  const { x, y, w, h, data } = mask,
    outside = new Uint8Array(w * h),
    stack = new Int32Array(w * h)
  let top = 0
  const push = (i) => {
    if (i >= 0 && i < w * h && !data[i] && !outside[i]) {
      outside[i] = 1
      stack[top++] = i
    }
  }
  for (let px = 0; px < w; px++) {
    push(px)
    push((h - 1) * w + px)
  }
  for (let py = 0; py < h; py++) {
    push(py * w)
    push(py * w + w - 1)
  }
  while (top) {
    const p = stack[--top],
      px = p % w,
      py = (p / w) | 0
    if (px > 0) push(p - 1)
    if (px + 1 < w) push(p + 1)
    if (py > 0) push(p - w)
    if (py + 1 < h) push(p + w)
  }
  const out = new Uint8Array(w * h)
  let size = 0
  for (let i = 0; i < w * h; i++) {
    if (data[i] || !outside[i]) {
      out[i] = 1
      size++
    }
  }
  return { x, y, w, h, data: out, size }
}

// Keep every connected piece that is substantial (an overlapped card can be
// split into a top band and a lower part by the card lying on it), dropping
// tiny specks, then fill enclosed holes such as white logos and text.
export function keepComponents(mask, minShare = 0.04, minPixels = 24) {
  const { w, h, data } = mask
  const seen = new Uint8Array(w * h),
    stack = new Int32Array(w * h),
    comps = []
  let largest = 0
  for (let i = 0; i < data.length; i++) {
    if (!data[i] || seen[i]) continue
    let top = 0,
      size = 0
    seen[i] = 1
    stack[top++] = i
    const pixels = []
    while (top) {
      const p = stack[--top]
      pixels.push(p)
      size++
      const px = p % w,
        py = (p / w) | 0
      if (px > 0 && data[p - 1] && !seen[p - 1]) {
        seen[p - 1] = 1
        stack[top++] = p - 1
      }
      if (px + 1 < w && data[p + 1] && !seen[p + 1]) {
        seen[p + 1] = 1
        stack[top++] = p + 1
      }
      if (py > 0 && data[p - w] && !seen[p - w]) {
        seen[p - w] = 1
        stack[top++] = p - w
      }
      if (py + 1 < h && data[p + w] && !seen[p + w]) {
        seen[p + w] = 1
        stack[top++] = p + w
      }
    }
    comps.push({ size, pixels })
    if (size > largest) largest = size
  }
  const keep = new Uint8Array(w * h)
  let kept = 0
  const threshold = Math.max(minPixels, largest * minShare)
  for (const c of comps) {
    if (c.size < threshold) continue
    for (const p of c.pixels) keep[p] = 1
    kept += c.size
  }
  return { x: mask.x, y: mask.y, w, h, data: keep, size: kept, removed: [] }
}

export function cleanMask(mask, radius = 2) {
  if (!maskArea(mask)) return { mask, area: 0 }
  const eroded = erodeMask(mask, radius)
  const kept = keepComponents(eroded, 0.04, 24)
  if (!kept.size) {
    const whole = keepComponents(mask, 0.04, 24)
    return { mask: whole, area: whole.size }
  }
  const opened = dilateMask(kept, radius)
  const filled = fillHoles(opened)
  return { mask: filled, area: filled.size }
}

// Fill only enclosed pixels that no other card owns, so an occluding card's
// area stays open while a white logo inside the card is restored.
function fillOwnedHoles(mask, labels, workW, workH, id) {
  const { x, y, w, h, data } = mask
  const outside = new Uint8Array(w * h),
    stack = new Int32Array(w * h)
  let top = 0
  const free = (px, py) => {
    const gx = x + px,
      gy = y + py
    if (gx < 0 || gy < 0 || gx >= workW || gy >= workH) return false
    return labels[gy * workW + gx] === 0
  }
  const push = (px, py) => {
    if (px < 0 || py < 0 || px >= w || py >= h) return
    const i = py * w + px
    if (data[i] || outside[i] || !free(px, py)) return
    outside[i] = 1
    stack[top++] = i
  }
  for (let px = 0; px < w; px++) {
    push(px, 0)
    push(px, h - 1)
  }
  for (let py = 0; py < h; py++) {
    push(0, py)
    push(w - 1, py)
  }
  while (top) {
    const p = stack[--top],
      px = p % w,
      py = (p / w) | 0
    push(px - 1, py)
    push(px + 1, py)
    push(px, py - 1)
    push(px, py + 1)
  }
  let filled = 0
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const i = py * w + px
      if (data[i] || outside[i] || !free(px, py)) continue
      data[i] = 1
      labels[(y + py) * workW + x + px] = id
      filled++
    }
  }
  return filled
}

// Shared pixels with other cards inside this card's rect mean it is overlapped:
// use the visible mask instead of a full rectangular crop.
export function quadOverlap(quad, labels, workW, workH, id) {
  const xs = quad.map((p) => p.x),
    ys = quad.map((p) => p.y)
  const x0 = Math.max(0, Math.floor(Math.min(...xs))),
    x1 = Math.min(workW, Math.ceil(Math.max(...xs))),
    y0 = Math.max(0, Math.floor(Math.min(...ys))),
    y1 = Math.min(workH, Math.ceil(Math.max(...ys)))
  let inside = 0,
    other = 0
  const cross = (a, b, px, py) => (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)
  for (let y = y0; y < y1; y++) {
    const py = y + 0.5
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5
      let sign = 0,
        ok = true
      for (let i = 0; i < quad.length; i++) {
        const c = cross(quad[i], quad[(i + 1) % quad.length], px, py)
        if (!sign) sign = c >= 0 ? 1 : -1
        else if ((c >= 0 ? 1 : -1) !== sign) {
          ok = false
          break
        }
      }
      if (!ok) continue
      inside++
      const label = labels[y * workW + x]
      if (label && label !== id) other++
    }
  }
  return { inside, other, fraction: other / Math.max(1, inside) }
}

const CARD_EDGE = { open: 2, grow: 3, overlap: 0.06 }

function coreMask(mask) {
  const eroded = erodeMask(mask, CARD_EDGE.grow)
  const core = largestComponent(eroded)
  if (core.size >= Math.max(32, maskArea(mask) * 0.12))
    return { x: core.x, y: core.y, w: core.w, h: core.h, data: core.data }
  const whole = largestComponent(mask)
  return { x: whole.x, y: whole.y, w: whole.w, h: whole.h, data: whole.data }
}

const clampQuad = (quad, workW, workH) =>
  quad.map((p) => ({
    x: Math.max(0, Math.min(workW - 0.5, p.x)),
    y: Math.max(0, Math.min(workH - 0.5, p.y)),
  }))


const clampWorkQuad = (quad, workW, workH) =>
  quad.map((p) => ({
    x: Math.max(0, Math.min(workW - 0.5, p.x)),
    y: Math.max(0, Math.min(workH - 0.5, p.y)),
  }))

// Fast outline cards for the live camera: quads only, no mask cleanup or
// overlapped-card analysis. Capture runs the full scan once for clean masks.
export function liveCards(clusters, { workW, workH, maxCards = SCAN.liveMaxCards } = {}) {
  let list = [...clusters].sort((a, b) => b.score - a.score || b.detail - a.detail)
  if (maxCards && list.length > maxCards) list = list.slice(0, maxCards)
  const geom = []
  for (const cluster of list) {
    const quad = clampWorkQuad(maskQuad(cluster.mask, 2), workW, workH)
    if (quad.length !== 4) continue
    const xs = quad.map((p) => p.x),
      ys = quad.map((p) => p.y)
    const bbox = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }
    geom.push({ cluster, quad, bbox })
  }
  const ordered = [...geom].sort((a, b) => {
    const rowA = Math.floor(a.bbox.y / (workH * 0.12)),
      rowB = Math.floor(b.bbox.y / (workH * 0.12))
    return rowA - rowB || a.bbox.x - b.bbox.x
  })
  return ordered.map((g, i) => ({
    id: i + 1,
    score: Math.round(g.cluster.score * 1000) / 1000,
    quad: g.quad,
    bbox: [g.bbox.x, g.bbox.y, g.bbox.w, g.bbox.h],
    masked: false,
    edge: !!g.cluster.edgeOnly,
  }))
}

export function cardsFromClusters(clusters, { workW, workH, maxCards = SCAN.maxCards, masks = true, debug = false } = {}) {
  let list = [...clusters].sort((a, b) => b.score - a.score || b.detail - a.detail)
  if (maxCards && list.length > maxCards) list = list.slice(0, maxCards)

  // Clean every cluster first: drop thin leaks and neighbour fragments, keep
  // the substantial visible pieces (an overlapped card may be split in two) and
  // fill internal holes such as white logos and text.
  const cleaned = list
    .map((cluster) => {
      const { mask, area } = cleanMask(cluster.mask, CARD_EDGE.open)
      const frame = maskQuad(mask, 0)
      let quadArea = 1
      if (frame.length === 4) {
        let s = 0
        for (let i = 0; i < 4; i++) s += frame[i].x * frame[(i + 1) % 4].y - frame[(i + 1) % 4].x * frame[i].y
        quadArea = Math.max(1, Math.abs(s) / 2)
      }
      return { cluster, clean: mask, cleanArea: area, completeness: area / quadArea }
    })
    .filter((item) => item.cleanArea > 24)

  // Pixel ownership order:
  // 1. a tight detection inside a larger merged region owns the shared pixels;
  // 2. the more complete card owns an overlap (the card on top keeps its full
  //    face, the covered card keeps its visible parts);
  // 3. then confidence.
  const contained = new Set()
  for (const c of cleaned) {
    for (const d of cleaned) {
      if (d === c || d.cleanArea < c.cleanArea * 1.8) continue
      if (maskOverlap(c.clean, d.clean) / c.cleanArea >= 0.85) {
        contained.add(c)
        break
      }
    }
  }
  const order = [...cleaned].sort(
    (a, b) =>
      (contained.has(b) ? 1 : 0) - (contained.has(a) ? 1 : 0) ||
      b.completeness - a.completeness ||
      b.cluster.score - a.cluster.score ||
      b.cluster.detail - a.cluster.detail,
  )
  const labels = new Uint8Array(workW * workH)
  const owned = []
  for (const [k, item] of order.entries()) {
    const m = item.clean,
      data = new Uint8Array(m.w * m.h)
    let area = 0
    for (let y = 0; y < m.h; y++) {
      const wy = m.y + y
      if (wy < 0 || wy >= workH) continue
      for (let x = 0; x < m.w; x++) {
        const wx = m.x + x
        if (wx < 0 || wx >= workW || !m.data[y * m.w + x]) continue
        const p = wy * workW + wx
        if (labels[p]) continue
        labels[p] = k + 1
        data[y * m.w + x] = 1
        area++
      }
    }
    if (area) owned.push({ cluster: item.cluster, mask: { x: m.x, y: m.y, w: m.w, h: m.h, data }, area, temp: k + 1 })
  }

  // Keep substantial pieces of the card's own pixels and fill enclosed gaps
  // that no other card owns; an occluding card keeps its pixels.
  for (const item of owned) {
    const kept = keepComponents(item.mask, 0.04, 24)
    const before = item.mask
    for (let p = 0; p < before.data.length; p++) {
      if (before.data[p] && !kept.data[p]) {
        const px = p % before.w,
          py = (p / before.w) | 0
        const gx = before.x + px,
          gy = before.y + py
        if (gx >= 0 && gy >= 0 && gx < workW && gy < workH && labels[gy * workW + gx] === item.temp)
          labels[gy * workW + gx] = 0
      }
    }
    item.mask = { x: kept.x, y: kept.y, w: kept.w, h: kept.h, data: kept.data }
    item.area = kept.size + fillOwnedHoles(item.mask, labels, workW, workH, item.temp)
  }

  const geom = []
  for (const item of owned) {
    if (!item.area) continue
    // The frame is the card's full rectangle: the visible extents for a covered
    // card, or a de-spurred core for a card with no neighbour on top of it.
    const frameMask = item.mask
    const frameQuad = clampQuad(maskQuad(frameMask, 0), workW, workH)
    if (frameQuad.length !== 4) continue
    const overlap = quadOverlap(frameQuad, labels, workW, workH, item.temp)
    const masked = overlap.fraction >= CARD_EDGE.overlap
    let quad
    if (masked) {
      quad = clampQuad(maskQuad(frameMask, 2), workW, workH)
    } else {
      const core = coreMask(frameMask)
      quad = clampQuad(maskQuad(core, CARD_EDGE.grow), workW, workH)
    }
    if (quad.length !== 4) continue
    // A thin sliver between cards is not a card; reject it by its true rect.
    const qw = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y),
      qh = Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y)
    if (Math.max(qw, qh) / Math.max(1, Math.min(qw, qh)) > 2.6) continue
    geom.push({
      cluster: item.cluster,
      temp: item.temp,
      mask: item.mask,
      area: item.area,
      quad,
      masked,
      polygon: maskPolygon(item.mask),
      bbox: bboxOfMask(item.mask),
      overlap: overlap.fraction,
    })
  }
  // Reading order: top rows first, then left to right.
  const ordered = [...geom].sort((a, b) => {
    const rowA = Math.floor(a.bbox.y / (workH * 0.1)),
      rowB = Math.floor(b.bbox.y / (workH * 0.1))
    return rowA - rowB || a.bbox.x - b.bbox.x
  })
  const idOf = new Map(ordered.map((g, i) => [g.temp, i + 1]))
  for (let p = 0; p < labels.length; p++) if (labels[p]) labels[p] = idOf.get(labels[p]) || 0
  const cards = ordered.map((g, i) => ({
    id: i + 1,
    score: Math.round(g.cluster.score * 1000) / 1000,
    bbox: [g.bbox.x, g.bbox.y, g.bbox.w, g.bbox.h],
    quad: g.quad,
    polygon: g.polygon,
    area: g.area,
    masked: g.masked,
    edge: !!g.cluster.edgeOnly,
    ...(debug ? { dbg: { overlap: Math.round(g.overlap * 1000) / 1000, area: g.area } } : {}),
  }))
  return { cards, labels: masks ? labels : null }
}

export function rejectedRegion(card, view, { sourceW, sourceH, workW, workH, config = SCAN }) {
  if (view.id !== 'full') return null
  const [bx, by, bw, bh] = card.bbox
  const long = Math.max(bw, bh),
    short = Math.max(1, Math.min(bw, bh))
  if (long < config.reject.fraction * Math.max(sourceW, sourceH)) return null
  if (long / short <= config.maxAspect) return null
  const sx = workW / sourceW,
    sy = workH / sourceH
  const x = bx * sx,
    y = by * sy,
    w = bw * sx,
    h = bh * sy
  return { x, y, w, h, area: w * h, score: card.score }
}

export function dropRejectedRegions(clusters, rejects, config = SCAN) {
  if (!rejects?.length) return clusters
  return clusters.filter((c) => {
    if (c.members.some((m) => m.viewId === 'full' && !m.edge)) return true
    const cx = c.bbox.x + c.bbox.w / 2,
      cy = c.bbox.y + c.bbox.h / 2
    for (const r of rejects) {
      if (c.area > r.area * config.reject.area) continue
      const pad = config.reject.overlap
      if (
        cx > r.x + r.w * pad &&
        cx < r.x + r.w * (1 - pad) &&
        cy > r.y + r.h * pad &&
        cy < r.y + r.h * (1 - pad)
      )
        return false
    }
    return true
  })
}

export { bboxOfMask, bboxOfPoints }
