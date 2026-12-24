import { warpPerspective } from '@quannqit/doc-scanner'
import { quadAspect, quadSize } from '../node_modules/@quannqit/doc-scanner/dist/geometry.js'
import { locate, densePage, gridQuads, preferCode } from './regions.js'
import { cropDetectedCard } from './card-crop-multi.js'
import { SCAN, fitCanvas } from './card-detect.js'

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  return c
}

export function fit(image, max = 2350) {
  return fitCanvas(image, max)
}

// ---- original source retention ---------------------------------------------
// A card crop is always derived from a fitted full source image. The source is
// kept once per source canvas (uploaded photo, camera frame or pair side), so
// several cards from the same photo share one JPEG and one id. The metadata on
// the card side is `{ id, quad, width, height, turns }`; quad is TL,TR,BR,BL
// normalized 0..1 in source pixels and turns counts clockwise quarter turns
// applied on top of the rectified source region.
const sourceIds = new WeakMap()
const sourceBlobs = new WeakMap()
const clamp01 = (n) => Math.max(0, Math.min(1, n))

export function sourceRef(source, quad) {
  if (!source || !(source.width > 0) || !(source.height > 0)) return null
  let id = sourceIds.get(source)
  if (!id) {
    id = crypto.randomUUID()
    sourceIds.set(source, id)
  }
  const points =
    Array.isArray(quad) && quad.length === 4
      ? quad.map((p) => {
          const x = Array.isArray(p) ? p[0] : p.x
          const y = Array.isArray(p) ? p[1] : p.y
          return [clamp01(x / source.width), clamp01(y / source.height)]
        })
      : [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]
  return { id, quad: points, width: source.width, height: source.height, turns: 0 }
}

// JPEG for one source, encoded at most once per canvas. ~0.65-1.4 MB for a
// 3400 px upload and ~0.4-0.9 MB for a 2800 px camera frame.
export function sourcePhoto(source) {
  if (!source) return Promise.resolve(null)
  let blob = sourceBlobs.get(source)
  if (!blob) {
    blob = new Promise((resolve) => {
      try {
        source.toBlob((out) => resolve(out || null), 'image/jpeg', 0.9)
      } catch {
        resolve(null)
      }
    })
    sourceBlobs.set(source, blob)
  }
  return blob
}

export const fullFrameQuad = (source) => [
  { x: 0, y: 0 },
  { x: source.width, y: 0 },
  { x: source.width, y: source.height },
  { x: 0, y: source.height },
]

const pixels = (c) =>
  c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height)

export function rectify(image, corners, automatic = false) {
  const options = { maxSide: 2100 }
  // Sample tiny print directly from the source before JPEG encoding. Enlarging
  // the saved JPEG later cannot restore punctuation lost in the first warp.
  if (automatic) {
    const { width, height } = quadSize(corners)
    const aspect = quadAspect(corners, image.width, image.height) || width / height
    if (Math.max(width, height) < 512 && aspect > 0.35 && aspect < 2.8) {
      options.width = Math.round(width * 1.5)
      options.height = Math.round(options.width / aspect)
    }
  }
  const { data, width, height } = warpPerspective(image, corners, options)
  const flat = canvas(width, height)
  flat.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0)
  return flat
}

// ---- segmentation scan worker ----
// One shared worker owns the ONNX card model. Uploads release it once idle so
// the WASM heap is free before OCR; the camera keeps it alive while live.
let scanner = null,
  queue = Promise.resolve()

function scannerWorker() {
  if (scanner?.worker) return scanner.worker
  const worker = new Worker('./card-scan.js', { type: 'module' })
  scanner = { worker, pending: null, idle: 0 }
  worker.onmessage = ({ data }) => {
    const pending = scanner?.pending
    if (!pending) return
    scanner.pending = null
    clearTimeout(pending.timer)
    if (data?.ok) pending.resolve(data)
    else pending.reject(new Error('Card scan unavailable'))
  }
  worker.onerror = () => {
    const pending = scanner?.pending
    terminateScanner()
    pending?.reject(new Error('Card scan unavailable'))
  }
  return worker
}

function terminateScanner() {
  if (!scanner) return
  clearTimeout(scanner.idle)
  scanner.worker.terminate()
  const pending = scanner.pending
  scanner = null
  if (pending) {
    clearTimeout(pending.timer)
    pending.reject(new Error('Card scan stopped'))
  }
}

export function releaseScanner() {
  terminateScanner()
}

function scheduleIdle(ms) {
  if (!scanner) return
  clearTimeout(scanner.idle)
  if (ms > 0) scanner.idle = setTimeout(terminateScanner, ms)
}

// Run the multi-card detector on a fitted source canvas. `idle` > 0 releases
// the worker after that many quiet milliseconds; 0 keeps it for the camera.
export function scanImage(source, options = {}, { idle = 1200, timeout = 60000 } = {}) {
  const run = async () => {
    if (!source || !source.width || !source.height) throw new Error('Empty image')
    const worker = scannerWorker()
    clearTimeout(scanner.idle)
    const bitmap = await createImageBitmap(source)
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        terminateScanner()
        reject(new Error('Card scan timed out'))
      }, timeout)
      scanner.pending = { resolve, reject, timer }
      try {
        worker.postMessage({ source: bitmap, options }, [bitmap])
      } catch (error) {
        clearTimeout(timer)
        scanner.pending = null
        bitmap.close?.()
        reject(error)
      }
    })
  }
  const task = queue.then(run, run)
  queue = task.catch(() => {})
  return task.finally(() => scheduleIdle(idle))
}

// Review mode: same detector and edge fallback, no whole-image or QR fallback.
// Reviews are serialized and the worker is released after each scan so a
// missing model is reported and its WASM heap is free before OCR starts.
let reviewChain = Promise.resolve()
export function scanForReview(source, { timeout = 30000 } = {}) {
  const run = async () => {
    try {
      return await scanImage(source, { mode: 'auto', working: 1024, maxCards: 32 }, { idle: 0, timeout })
    } finally {
      releaseScanner()
    }
  }
  const task = reviewChain.then(run, run)
  reviewChain = task.catch(() => {})
  return task
}

// Reuse the detector worker for a QR-only check before discarding a dense upload.
async function contactCodes(canvas) {
  const small = fit(canvas, 1350)
  const image = pixels(small)
  const probe = new Worker('./detector.js', { type: 'module' })
  try {
    const quads = await new Promise((resolve, reject) => {
      probe.onmessage = (e) => resolve(e.data)
      probe.onerror = reject
      probe.postMessage({ image, codesOnly: true }, [image.data.buffer])
    })
    return quads.map((q) =>
      q.map(({ x, y }) => ({
        x: (x * canvas.width) / small.width,
        y: (y * canvas.height) / small.height,
      })),
    )
  } finally {
    probe.terminate()
  }
}

// A contact-QR-only upload (a saved contact QR, a QR on a phone, or a QR-only
// back side) is nearly square and the QR fills most of the frame. The
// segmentation model may return one tight spurious crop for it, and rectifying
// the QR quad trims the quiet zone; either makes ZXing fail and the row falls
// back to noisy OCR. Keep these uploads as the whole image. A real square card
// with a smaller QR keeps its card crop.
async function qrOnlyUpload(c, result) {
  let codes = []
  try {
    codes = await contactCodes(c)
  } catch {
    return false
  }
  if (!codes.length) return false
  let qrArea = 0
  for (const q of codes) {
    const { width, height } = quadSize(q)
    qrArea += width * height
  }
  const qrShare = qrArea / (c.width * c.height)
  if (qrShare < 0.28) return false
  const cards = result?.cards || []
  if (!cards.length) return true
  const cardShare = cards.reduce(
    (sum, card) => sum + ((card.bbox?.[2] || 0) * (card.bbox?.[3] || 0)) / (result.width * result.height),
    0,
  )
  return cardShare <= 1.6 * qrShare
}

export async function fromFile(file, layout) {
  const bitmap = await createImageBitmap(file)
  // Bound full RGBA copies on memory-constrained phones.
  const c = fit(bitmap, matchMedia('(max-width: 850px)').matches ? 2560 : 3400)
  bitmap.close()
  // Every returned crop carries the fitted full photo as its source and the
  // quad it was cut from, so Crop & rotate can later extend the region.
  const item = (canvas, quad) => (canvas ? { canvas, source: c, quad: quad || fullFrameQuad(c) } : null)
  // Explicit grids keep using fixed cell boxes.
  if (layout) {
    const image = pixels(c)
    return locate(image, layout)
      .map((corners) => item(rectify(image, corners, false), corners))
      .filter(Boolean)
  }
  let result = null
  try {
    result = await scanImage(c, { mode: 'auto', working: 1024, maxCards: 32 }, { idle: 1200 })
  } catch {
    result = null
  }
  const nearSquare = Math.abs(1 - c.width / c.height) < 0.15
  // Contact-QR-only uploads are kept whole before card crops and dense-page
  // handling, so the quiet zone survives both a spurious model crop and a
  // tight QR-quad rectification.
  if (nearSquare && (await qrOnlyUpload(c, result))) return [item(fit(c), fullFrameQuad(c))].filter(Boolean)
  if (result?.cards?.length) {
    const mask = { width: result.width, height: result.height, labels: result.labels }
    return result.cards
      .map((card) => {
        const crop = cropDetectedCard(c, mask, card)
        if (!crop) return null
        const sx = c.width / result.width,
          sy = c.height / result.height
        const quad = (card.quad || []).map((p) => ({ x: p.x * sx, y: p.y * sy }))
        return item(crop, quad.length === 4 ? quad : fullFrameQuad(c))
      })
      .filter(Boolean)
  }
  const image = pixels(c)
  const whole = gridQuads(image, { rows: 1, cols: 1 })[0]
  // A dense page is never saved as a card, unless a contact QR marks the crop.
  if (result?.dense || (nearSquare && densePage(image, whole))) {
    const picked = preferCode(image, [], await contactCodes(c))
    if (picked.length)
      return picked.map((corners) => item(rectify(image, corners, true), corners)).filter(Boolean)
    return []
  }
  if (!result) {
    // The model could not load: keep the previous edge detector working offline.
    let regions = locate(image, null)
    if ((nearSquare || !regions.length) && densePage(image, whole)) {
      regions = preferCode(image, regions, await contactCodes(c))
      if (!regions.length) return []
    }
    if (regions.length)
      return regions.map((corners) => item(rectify(image, corners, true), corners)).filter(Boolean)
  }
  // If no border is visible, assume an already cropped card.
  return [item(fit(c), fullFrameQuad(c))].filter(Boolean)
}

export function photo(c) {
  const thumb = fit(c, 190).toDataURL('image/jpeg', 0.78)
  return new Promise((resolve, reject) =>
    c.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Image could not be encoded'))
        else resolve({ blob, thumb })
      },
      'image/jpeg',
      0.95,
    ),
  )
}

// Capture the same center crop as the object-fit: cover viewfinder.
export function frame(video, max, target) {
  const vw = video.videoWidth,
    vh = video.videoHeight
  const ratio = video.clientWidth / video.clientHeight
  const w = Math.min(vw, vh * ratio),
    h = Math.min(vh, vw / ratio)
  const scale = Math.min(1, max / Math.max(w, h))
  const width = Math.round(w * scale),
    height = Math.round(h * scale)
  const c = target || canvas(width, height)
  if (c.width !== width || c.height !== height) {
    c.width = width
    c.height = height
  }
  c.getContext('2d', { willReadFrequently: true }).drawImage(
    video,
    (vw - w) / 2,
    (vh - h) / 2,
    w,
    h,
    0,
    0,
    width,
    height,
  )
  return c
}

// Compare rectified ink density, not the background or the absolute location.
// This allows a swap in place without requiring a blank frame between cards.
function fingerprint(image, corners) {
  const { data } = warpPerspective(image, corners, { width: 192, height: 112 })
  const signature = new Float32Array(24 * 14)
  let total = 0,
    high = 0
  for (let y = 4; y < 108; y++) {
    for (let x = 4; x < 188; x++) {
      const i = 4 * (y * 192 + x)
      const edge = Math.abs(data[i + 1] - data[i + 5]) + Math.abs(data[i + 1] - data[i + 769])
      if (edge > 40) high++
      signature[(y >> 3) * 24 + (x >> 3)] += edge
      total += edge
    }
  }
  if (total < 32000 || high < 130) return null
  return signature.map((v) => v / total)
}
function difference(a, b) {
  let total = 0
  for (let i = 0; i < a.length; i++) total += Math.abs(a[i] - b[i])
  return total
}

export class CaptureGate {
  constructor(tolerance = 56) {
    this.tolerance = tolerance
  }
  // A large close-up card sweeps across the frame under a hand swipe: its
  // corners move further and its rectified signature shifts more between
  // ticks than a small card on a table. Small/medium cards keep the original
  // limits; only cards larger than ~350 px (longest edge in detect pixels)
  // get a size-aware corner grace, drift bar and candidate window. A held
  // large card still hits the `last` check (diff < 0.5) and does not recapture;
  // this only lets a moving close-up form a candidate.
  limits(diag = 0) {
    const big = Math.max(0, Math.min(1, (diag - 350) / 350))
    return {
      tolerance: Math.max(this.tolerance, 0.3 * diag),
      drift: 0.62 + 0.2 * big,
      window: 1100 + 700 * big,
    }
  }
  step(sample, now) {
    if (!sample) {
      // A hand-held card can drop out of one detection while the next scan is
      // slow. Keep a pending candidate across a short gap instead of restarting.
      if (this.candidate && now - this.candidate.seen <= 400) return 'steady'
      this.candidate = null
      if (now - this.seen > 520) this.last = null
      return 'search'
    }
    this.seen = now
    const { signature, corners } = sample
    if (this.last && difference(this.last, signature) < 0.5) {
      this.candidate = null
      return 'next'
    }
    const start = this.candidate
    const { tolerance, drift, window } = this.limits(sample.diag)
    // The fingerprint is rectified to the card, so the same hand-held card keeps
    // its signature while the hand drifts. Corners may move within the
    // tolerance; a different card changes the signature and restarts the gate.
    const moved =
      !start ||
      now - start.now > window ||
      difference(start.signature, signature) > drift ||
      corners.some((p, i) => Math.hypot(p.x - start.corners[i].x, p.y - start.corners[i].y) > tolerance)
    if (moved) {
      this.candidate = { signature, corners, now, seen: now, frames: 1 }
      return 'steady'
    }
    start.seen = now
    start.corners = corners
    start.signature = signature
    // Two frames and 180 ms survive normal hand motion while still debouncing
    // a single noisy frame.
    if (++start.frames < 2 || now - start.now < 180) return 'steady'
    this.last = signature
    this.candidate = null
    return 'capture'
  }
}

// Saved-capture memory for duplicate suppression. A card is only matched when
// BOTH the strict rectified-edge signature bar AND the size-aware position
// grace hold, so a genuinely different card at a similar spot is not
// suppressed. Real live-replay measurements showed the same moved/rotated card
// can differ by ~1.0-1.5 in this signature (as much as a different card), so a
// signature-only moved window is deliberately NOT used: it suppressed real
// cards in the 151307-e2 / 153156 replays without reliably matching moved
// duplicates. Longer strict memory also has to stay short because a matched
// new track suppresses the gate that would capture the next card.
export const HISTORY = {
  savedMs: 1400,
  strictDiff: 0.3,
  max: 128,
}

// Position grace grows with the smaller card: a small card can move further
// than a close-up without becoming a different capture.
export function positionGrace(diag, other) {
  return Math.max(36, 0.55 * Math.min(diag, other))
}

// Find a previously captured card matching this signature and position.
export function historyMatch(saved, signature, x, y, diag) {
  if (!signature) return null
  for (const s of saved) {
    if (!s.signature) continue
    if (
      difference(s.signature, signature) < HISTORY.strictDiff &&
      Math.hypot(s.x - x, s.y - y) <= positionGrace(diag, s.diag)
    )
      return s
  }
  return null
}

// Drop remembered captures that are old enough to try again. Scan-only entries
// are pruned by the next capture scan instead (see pruneScanOnly).
export function pruneSaved(saved, now) {
  return saved.filter((s) => s.scanOnly || now - s.seen < HISTORY.savedMs)
}

// Keep scan-only evidence while the capture scan still sees the card; once the
// card is gone from a scan it can be captured again.
export function pruneScanOnly(saved, scanned) {
  if (!scanned.length) return saved
  return saved.filter(
    (s) =>
      !s.scanOnly ||
      scanned.some(
        (c) =>
          c.signature &&
          difference(s.signature, c.signature) < HISTORY.strictDiff &&
          Math.hypot(s.x - c.cx, s.y - c.cy) <= positionGrace(c.diag, s.diag),
      ),
  )
}

// Claim a clean scan card for one ready track. Two ready tracks can resolve to
// the same scan card; without this the same crop was saved twice as two rows.
// The scan card is already captured for the first track, so skipping the
// second claim removes a duplicate and never drops a distinct scan card.
export function claimCard(used, card) {
  if (!card || used.has(card)) return false
  used.add(card)
  return true
}

// Live scanner. Grid modes use fixed cells; Auto and PairScan use the card
// segmentation worker to bound every visible card, including overlaps.
export function monitor(video, capture, update, layout, single = false) {
  const detect = canvas(1024, 768)
  let timer,
    latest = [],
    enabled = true,
    stopped = false,
    tracks = [],
    saved = [],
    scanFailed = false,
    capturing = false,
    emptyTicks = 0,
    legacy = null
  const grid = !!layout

  function legacyQuads(image) {
    return new Promise((resolve) => {
      try {
        legacy ??= new Worker('./detector.js', { type: 'module' })
        legacy.onmessage = (e) => resolve(Array.isArray(e.data) ? e.data : [])
        legacy.onerror = () => resolve([])
        legacy.postMessage({ image, layout: null, single })
      } catch {
        resolve([])
      }
    })
  }

  // Match a capture-time card to the card that triggered the gate.
  function matchCard(cards, corners, width, height) {
    const cx = (corners[0].x + corners[2].x) / 2,
      cy = (corners[0].y + corners[2].y) / 2
    const diag = Math.max(
      ...corners.map((p, i) => Math.hypot(corners[(i + 1) % corners.length].x - p.x, corners[(i + 1) % corners.length].y - p.y)),
    )
    let best = null,
      bestScore = 0
    for (const card of cards) {
      const quad = card.quad.map((p) => ({ x: (p.x * width) / card.width, y: (p.y * height) / card.height }))
      const qx = quad.reduce((sum, p) => sum + p.x, 0) / quad.length,
        qy = quad.reduce((sum, p) => sum + p.y, 0) / quad.length
      const distance = Math.hypot(qx - cx, qy - cy)
      const ratio = diag / Math.max(1, Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y) + Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y))
      if (distance > 0.35 * diag || ratio < 0.4 || ratio > 2.5) continue
      const score = 1 / (1 + distance / Math.max(1, diag))
      if (score > bestScore) {
        bestScore = score
        best = card
      }
    }
    return best
  }

  async function snap(items) {
    const manual = items === undefined
    if (manual) items = latest.filter((t) => !historyMatch(saved, t.signature, t.x, t.y, t.diag))
    if (single && items.length > 1) return
    if (capturing) return
    if (!video.videoWidth || !video.clientWidth) return
    const big = frame(video, 2800)
    if (!items.length) {
      // A shutter tap with nothing detected still saves the framed photo once.
      if (!layout && manual && !latest.length)
        capture({ canvas: big, source: big, quad: fullFrameQuad(big) })
      return
    }
    const W = detect.width,
      H = detect.height
    // Suppress these cards immediately so later frames do not trigger again.
    for (const item of items) {
      item.gate.last = item.signature
      if (!historyMatch(saved, item.signature, item.x, item.y, item.diag)) {
        saved.push({ signature: item.signature, x: item.x, y: item.y, diag: item.diag, seen: performance.now() })
        if (saved.length > HISTORY.max) saved.shift()
      }
    }
    // One scan at capture time provides cleaned masks, so overlapped cards are
    // cut with their own visible pixels. A dense pile means many small tracked
    // cards, and the capture scan then adds 2x2 tiles and every clean card is
    // captured. Two large cards already fill the scan, so they skip the tiles;
    // the fine-tuned model's tighter quads made the old 0.45 cut fire on
    // ordinary two-card camera frames and pay a five-view scan for nothing.
    let result = null,
      frozen = null
    if (!layout) {
      frozen = frame(video, 1024, detect)
      const long = Math.max(W, H)
      const dense = latest.some((t) => t.diag < (latest.length >= 3 ? 0.45 : 0.36) * long)
      capturing = true
      try {
        result = await scanImage(
          big,
          {
            mode: 'capture',
            working: 1024,
            maxCards: 16,
            views: dense ? 'full+2x2' : 'full',
            contrastFallback: true,
          },
          { idle: 0, timeout: 30000 },
        )
      } catch {
        result = null
      }
      // Pale or close-up cards can be missed by the 384 capture scan; retry
      // the same frame with the stronger fallback model before giving up.
      if ((!result || !result.cards?.length) && SCAN.captureFallbackModelFile) {
        try {
          const alt = await scanImage(
            big,
            {
              mode: 'capture',
              working: 1024,
              maxCards: 16,
              views: dense ? 'full+2x2' : 'full',
              contrastFallback: true,
              model: SCAN.captureFallbackModelFile,
              modelSide: SCAN.captureFallbackModelSide || 512,
            },
            { idle: 0, timeout: 30000 },
          )
          if (alt?.cards?.length) result = alt
        } catch {
          /* keep the empty or partial result */
        }
      }
      capturing = false
    }
    if (stopped) return
    const mask = result?.labels ? { width: result.width, height: result.height, labels: result.labels } : null
    const resultCards = (result?.cards || []).map((card) => ({ ...card, width: result.width, height: result.height }))
    // Fingerprints and centres of clean scan cards in the frozen work frame.
    // Drop tile fragments that sit almost entirely inside a larger, stronger card.
    const fpImage = mask && frozen ? pixels(frozen) : null
    const bboxInside = (a, b) => {
      const x0 = Math.max(a[0], b[0]),
        y0 = Math.max(a[1], b[1]),
        x1 = Math.min(a[0] + a[2], b[0] + b[2]),
        y1 = Math.min(a[1] + a[3], b[1] + b[3])
      if (x1 <= x0 || y1 <= y0) return 0
      return ((x1 - x0) * (y1 - y0)) / Math.max(1, a[2] * a[3])
    }
    const scanned = resultCards
      .filter(
        (c) =>
          !resultCards.some(
            (d) => d !== c && d.score >= c.score && d.area >= 2 * c.area && bboxInside(c.bbox, d.bbox) >= 0.85,
          ),
      )
      .map((card) => {
        const quad = card.quad || []
        const signature = fpImage && quad.length === 4 ? fingerprint(fpImage, quad) : null
        const cx = quad.length === 4 ? (quad[0].x + quad[2].x) / 2 : 0,
          cy = quad.length === 4 ? (quad[1].y + quad[3].y) / 2 : 0,
          diag =
            quad.length === 4
              ? Math.max(
                  ...quad.map((p, i) =>
                    Math.hypot(quad[(i + 1) % 4].x - p.x, quad[(i + 1) % 4].y - p.y),
                  ),
                )
              : 0
        return { card, signature, cx, cy, diag }
      })
    // Scan-only history entries stay suppressed while the capture scan still
    // sees the card; once it is gone they can be captured again.
    saved = pruneScanOnly(saved, scanned)
    let full = null
    const used = new Set()
    for (const item of items) {
      const corners = item.corners.map((p) => ({
        x: (p.x * big.width) / W,
        y: (p.y * big.height) / H,
      }))
      let crop = null,
        sourceQuad = corners
      if (mask && resultCards.length) {
        const card = matchCard(resultCards, corners, big.width, big.height)
        if (card) {
          // Two ready tracks can resolve to the same clean scan card. Saving it
          // twice wrote the same crop as two rows; one capture is enough.
          if (!claimCard(used, card)) continue
          const quad = (card.quad || []).map((p) => ({
            x: (p.x * big.width) / card.width,
            y: (p.y * big.height) / card.height,
          }))
          if (quad.length === 4) sourceQuad = quad
          try {
            crop = cropDetectedCard(big, mask, card)
          } catch {
            crop = null
          }
        }
      }
      if (!crop) {
        full ??= pixels(big)
        crop = rectify(full, corners, !layout)
      }
      capture({ canvas: crop, source: big, quad: sourceQuad })
    }
    // Save every other clean card in the capture scan once a batch is triggered,
    // so a steady pile is captured whole instead of one card at a time.
    if (mask && !single && !layout) {
      for (const c of scanned) {
        if (used.has(c.card) || !c.signature) continue
        const history = historyMatch(saved, c.signature, c.cx, c.cy, c.diag)
        if (history) {
          history.seen = performance.now()
          history.x = c.cx
          history.y = c.cy
          continue
        }
        const sourceQuad = (c.card.quad || []).map((p) => ({
          x: (p.x * big.width) / result.width,
          y: (p.y * big.height) / result.height,
        }))
        let crop = null
        try {
          crop = cropDetectedCard(big, mask, c.card)
        } catch {
          crop = null
        }
        if (!crop) {
          const corners = c.card.quad.map((p) => ({
            x: (p.x * big.width) / result.width,
            y: (p.y * big.height) / result.height,
          }))
          full ??= pixels(big)
          crop = rectify(full, corners, true)
        }
        saved.push({ signature: c.signature, x: c.cx, y: c.cy, diag: c.diag, seen: performance.now(), scanOnly: true })
        if (saved.length > HISTORY.max) saved.shift()
        capture({
          canvas: crop,
          source: big,
          quad: sourceQuad.length === 4 ? sourceQuad : fullFrameQuad(big),
        })
      }
    }
  }

  const liveFallback =
    SCAN.liveFallbackModelFile && SCAN.liveFallbackModelFile !== (SCAN.liveModelFile || SCAN.modelFile)
      ? { file: SCAN.liveFallbackModelFile, side: SCAN.liveFallbackModelSide || SCAN.modelSide || 384 }
      : null

  function process(items, image) {
    if (stopped) return
    const now = performance.now()
    const W = image.width,
      H = image.height,
      long = Math.max(W, H)
    saved = pruneSaved(saved, now)
    const free = new Set(tracks)
    latest = []
    for (const item of items) {
      const corners = item.corners
      if (!corners || corners.length < 4) continue
      const signature = fingerprint(image, corners)
      if (!signature) continue
      const cx = (corners[0].x + corners[2].x) / 2,
        cy = (corners[0].y + corners[2].y) / 2
      const diag = Math.max(
        ...corners.map((p, i) => Math.hypot(corners[(i + 1) % corners.length].x - p.x, corners[(i + 1) % corners.length].y - p.y)),
      )
      // A card that was already captured stays suppressed until it leaves the
      // scene for a while, even if its outline flickers or it shifts slightly.
      const history = historyMatch(saved, signature, cx, cy, diag)
      if (history) {
        history.seen = now
        history.x = cx
        history.y = cy
      }
      // Match positions one-to-one; detector confidence order can change every frame.
      let prev = null,
        best = Infinity
      for (const t of free) {
        const distance = Math.hypot(t.x - cx, t.y - cy)
        const limit = Math.min(0.2 * long, Math.max(48, 0.6 * Math.min(diag, t.diag || diag)))
        if (distance > limit) continue
        const drift = difference(t.signature, signature)
        const rank = distance + (drift > 0.6 ? long : 0)
        if (rank < best) {
          best = rank
          prev = t
        }
      }
      if (prev) free.delete(prev)
      let gate = prev ? prev.gate : new CaptureGate(Math.max(56, 0.12 * long))
      if (!prev && history) {
        // A new track for an already captured card: keep it suppressed.
        gate.last = signature
      }
      const sample = { gate, corners, cardId: item.cardId, signature, x: cx, y: cy, diag, time: now }
      sample.status = enabled && (!single || items.length === 1) ? gate.step(sample, now) : 'manual'
      latest.push(sample)
    }
    tracks = latest.concat([...free].filter((t) => now - t.time < 2500))
    const ready = latest.filter((t) => t.status === 'capture')
    const status = !enabled
      ? 'manual'
      : !latest.length
        ? 'search'
        : latest.some((t) => t.status === 'steady')
          ? 'steady'
          : 'next'
    update(
      status,
      latest.map((t) =>
        t.corners
          .map((p) => `${(100 * p.x) / W},${(100 * p.y) / H}`)
          .join(' '),
      ),
    )
    if (ready.length) snap(ready)
  }

  async function tick() {
    if (stopped) return
    if (video.readyState < 2 || !video.clientWidth || video.paused) {
      timer = setTimeout(tick, 150)
      return
    }
    const image = pixels(frame(video, 1024, detect))
    let items = []
    if (grid) {
      items = locate(image, layout, true).map((corners) => ({ corners }))
    } else if (!scanFailed) {
      try {
        const result = await scanImage(
          detect,
          {
            mode: 'live',
            working: 1024,
            maxCards: 16,
            // An empty live tick stays one plain view half the time so the
            // viewfinder keeps a faster cadence on handheld cards; CLAHE still
            // runs on alternate empty ticks and edges every third empty tick.
            fallbacks: emptyTicks % 2 === 0,
            edgeFallback: emptyTicks % 3 === 2,
          },
          { idle: 0, timeout: 30000 },
        )
        items = result.cards.map(({ quad, id }) => ({ corners: quad, cardId: id }))
        // A light live model can miss pale or close-up cards; before declaring
        // the tick empty, retry the frame with the stronger fallback model.
        if (!items.length && liveFallback) {
          try {
            const alt = await scanImage(
              detect,
              {
                mode: 'live',
                working: 1024,
                maxCards: 16,
                fallbacks: false,
                model: liveFallback.file,
                modelSide: liveFallback.side,
              },
              { idle: 0, timeout: 30000 },
            )
            if (alt?.cards?.length) items = alt.cards.map(({ quad, id }) => ({ corners: quad, cardId: id }))
          } catch {
            /* keep the empty tick */
          }
        }
        emptyTicks = items.length ? 0 : emptyTicks + 1
      } catch {
        if (stopped) return
        scanFailed = true
        releaseScanner()
        items = (await legacyQuads(image)).map((corners) => ({ corners }))
      }
    } else {
      items = (await legacyQuads(image)).map((corners) => ({ corners }))
    }
    if (stopped) return
    process(items, image)
    timer = setTimeout(tick, enabled ? 20 : 200)
  }

  // CameraView starts monitoring after play(). Sample the first frame now;
  // tick already retries if the video or its layout isn't ready yet.
  tick()
  return {
    snap,
    enable(value) {
      enabled = value
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      legacy?.terminate()
      legacy = null
      releaseScanner()
    },
  }
}
