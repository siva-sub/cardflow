// Crop-level visual identity for duplicate captures (moving piles, backs, and
// cards without contact fields). Pure JS, no DOM or dependencies: callers pass
// RGBA pixels from a canvas; the same code runs in Node for evaluation.
//
// Pipeline (all small, browser-feasible):
//   1. grayscale -> normalized longest side (default 224 px) -> contrast stretch
//      -> light blur for keypoints, normalized gray kept for verification.
//   2. FAST-9 corners (top ~260 by corner score, NMS).
//   3. ORB orientation (intensity centroid) + steered 256-bit BRIEF descriptors.
//   4. Hamming matching with a ratio test.
//   5. RANSAC similarity transform (rotation + scale + translation), refined by
//      least squares on the inliers.
//   6. Precision gates: inlier count/ratio, spatial spread of inliers, and a
//      normalized cross-correlation check of the aligned overlap. The NCC and
//      spread gates are what keep shared address blocks / same-template cards
//      from matching as the same physical side.
//
// A "match" means: same physical card side, seen from a compatible view. The
// result is conservative: no match when the evidence is weak, because callers
// use it to mark duplicates, never to drop a first capture.
//
// Important limitation (measured on synthetic same-template colleagues and
// real replay crops): two different people on the same card template (same
// layout, logo, colours and company; different name/email/phone) still score
// HIGH on whole-card correlation and ORB inliers, because the shared template
// dominates. The matcher is therefore suitable for MARK-ONLY duplicate tags
// and review, not for automatic folding, field copying or skipping OCR. The
// application policy must keep originals and let the user choose "Keep as
// separate scan". Whole-card NCC stays useful for ranking, and the reported
// tile-wise stats (tileGood/tileMean/tileMin) expose the shared-template risk.

export const CROP_MATCH = {
  maxSide: 320,
  levels: [1, 0.72],
  orientations: 1,
  fastThreshold: 8,
  fastMargin: 12,
  maxKeypoints: 280,
  nmsRadius: 4,
  orientRadius: 9,
  patternSigma: 8,
  patternRadius: 20,
  maxHamming: 112,
  ratio: 0.88,
  ransacIters: 320,
  ransacPx: 5.0,
  inlierPx: 4.0,
  hypotheses: 3,
  minScale: 0.45,
  maxScale: 2.2,
  minInliers: 8,
  minInlierRatio: 0.08,
  minSpread: 0.02,
  minSpreadSide: 0.06,
  nccStep: 2,
  minOverlap: 0.3,
  minOverlapPixels: 120,
  minMinStd: 5,
  minNcc: 0.55,
  minTileSamples: 18,
  tileNcc: 0.5,
}

// Precision-first tiers. A HIGH match is the same card side seen again: strong
// aligned correlation, enough inliers that spread across the card, large
// overlap, and a clear margin over the next distinct candidate (checked in
// findCropMatch). MEDIUM is "possible duplicate" evidence for a mark-only tag;
// it is never enough to skip OCR.
export const MATCH_TIERS = {
  high: {
    minNcc: 0.65,
    minInliers: 12,
    minInlierRatio: 0.1,
    minOverlap: 0.35,
    minSpread: 0.02,
    minSpreadSide: 0.08,
    minMargin: 0.05,
  },
  medium: {
    minNcc: 0.55,
    minInliers: 8,
    minInlierRatio: 0.08,
    minOverlap: 0.3,
    minSpread: 0.02,
    minSpreadSide: 0.06,
  },
}

// ---- pixel helpers ----

// Accepts {data, width, height} (RGBA) or {gray, width, height}.
function grayOf(image) {
  const { width, height } = image
  if (!width || !height) throw new Error('crop image needs width and height')
  const gray = new Float32Array(width * height)
  if (image.gray && image.gray.length === width * height) {
    for (let i = 0; i < gray.length; i++) gray[i] = image.gray[i]
  } else if (image.data && image.data.length >= width * height * 4) {
    const d = image.data
    for (let i = 0, j = 0; j < gray.length; j++, i += 4) {
      gray[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    }
  } else {
    throw new Error('crop image needs RGBA data or gray pixels')
  }
  return { gray, width, height }
}

function bilinear(gray, w, h, x, y) {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return 0
  const x0 = x | 0,
    y0 = y | 0,
    x1 = Math.min(w - 1, x0 + 1),
    y1 = Math.min(h - 1, y0 + 1)
  const fx = x - x0,
    fy = y - y0
  const a = gray[y0 * w + x0],
    b = gray[y0 * w + x1],
    c = gray[y1 * w + x0],
    d = gray[y1 * w + x1]
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}

function resizeGray({ gray, width, height }, maxSide) {
  const long = Math.max(width, height)
  const scale = maxSide / long
  const w = Math.max(8, Math.round(width * scale))
  const h = Math.max(8, Math.round(height * scale))
  const out = new Float32Array(w * h)
  const sx = width / w,
    sy = height / h
  for (let y = 0; y < h; y++) {
    const fy = (y + 0.5) * sy - 0.5
    for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) * sx - 0.5
      out[y * w + x] = bilinear(gray, width, height, Math.max(0, Math.min(width - 1, fx)), Math.max(0, Math.min(height - 1, fy)))
    }
  }
  return { gray: out, width: w, height: h }
}

// Robust contrast stretch (1% / 99% percentiles) so pale cards and low-contrast
// JPEG thumbs still produce stable corners.
function stretch(gray) {
  const hist = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) hist[Math.max(0, Math.min(255, gray[i] | 0))]++
  const n = gray.length
  const loTarget = n * 0.01,
    hiTarget = n * 0.99
  let lo = 0,
    hi = 255,
    acc = 0
  for (; lo < 255; lo++) {
    acc += hist[lo]
    if (acc >= loTarget) break
  }
  acc = 0
  for (; hi > 0; hi--) {
    acc += hist[hi]
    if (acc >= n - hiTarget) break
  }
  const span = Math.max(1, hi - lo)
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(((gray[i] - lo) * 255) / span)))
  }
  return out
}

// 3x3 binomial blur (separable), edges clamped.
function blur(gray, w, h) {
  const tmp = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      const l = gray[row + Math.max(0, x - 1)],
        c = gray[row + x],
        r = gray[row + Math.min(w - 1, x + 1)]
      tmp[row + x] = (l + 2 * c + r) * 0.25
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w,
      up = Math.max(0, y - 1) * w,
      dn = Math.min(h - 1, y + 1) * w
    for (let x = 0; x < w; x++) {
      out[row + x] = (tmp[up + x] + 2 * tmp[row + x] + tmp[dn + x]) * 0.25
    }
  }
  return out
}

// ---- FAST-9 corners ----

const CIRCLE = [
  [0, -3],
  [1, -3],
  [2, -2],
  [3, -1],
  [3, 0],
  [3, 1],
  [2, 2],
  [1, 3],
  [0, 3],
  [-1, 3],
  [-2, 2],
  [-3, 1],
  [-3, 0],
  [-3, -1],
  [-2, -2],
  [-1, -3],
]

function fastCorners(img, cfg) {
  const { gray, width: w, height: h } = img
  const vals = new Int16Array(16)
  const out = []
  const m = Math.max(cfg.fastMargin, 9)
  for (let y = m; y < h - m; y++) {
    for (let x = m; x < w - m; x++) {
      const c = gray[y * w + x]
      let score = 0
      for (let k = 0; k < 16; k++) {
        const v = gray[(y + CIRCLE[k][1]) * w + x + CIRCLE[k][0]]
        vals[k] = v
        score += Math.abs(v - c)
      }
      if (score < cfg.fastThreshold * 12) continue
      const t = cfg.fastThreshold
      let runB = 0,
        runD = 0,
        bestB = 0,
        bestD = 0
      for (let k = 0; k < 32; k++) {
        const v = vals[k & 15]
        if (v > c + t) {
          runB++
          if (runB > bestB) bestB = runB
        } else runB = 0
        if (v < c - t) {
          runD++
          if (runD > bestD) bestD = runD
        } else runD = 0
        if (bestB >= 9 || bestD >= 9) break
      }
      if (bestB >= 9 || bestD >= 9) out.push({ x, y, score })
    }
  }
  out.sort((a, b) => b.score - a.score)
  const kept = []
  const r2 = cfg.nmsRadius * cfg.nmsRadius
  for (const p of out) {
    let ok = true
    for (const q of kept) {
      const dx = p.x - q.x,
        dy = p.y - q.y
      if (dx * dx + dy * dy < r2) {
        ok = false
        break
      }
    }
    if (!ok) continue
    kept.push(p)
    if (kept.length >= cfg.maxKeypoints) break
  }
  return kept
}

// ---- BRIEF pattern (deterministic) ----

function makePattern(count, seed = 0x5eed1234, sigma = 8, radius = 20) {
  let s = seed >>> 0
  const rnd = () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 4294967296
  }
  // Box-Muller for a Gaussian-ish sampling pattern (sigma ~5.2 px on a 224 px
  // normalized crop, clamped to a 27x27 patch around the keypoint).
  const gauss = () => {
    const u = Math.max(1e-6, rnd()),
      v = rnd()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }
  const clamp = (v) => Math.max(-radius, Math.min(radius, v))
  const p = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    p[i * 4] = clamp(gauss() * sigma)
    p[i * 4 + 1] = clamp(gauss() * sigma)
    p[i * 4 + 2] = clamp(gauss() * sigma)
    p[i * 4 + 3] = clamp(gauss() * sigma)
  }
  return p
}

const WORDS = 8
const patternCache = new Map()
function patternFor(cfg) {
  const key = `${cfg.patternSigma}:${cfg.patternRadius}`
  let p = patternCache.get(key)
  if (!p) {
    p = makePattern(256, 0x5eed1234, cfg.patternSigma, cfg.patternRadius)
    patternCache.set(key, p)
  }
  return p
}

// ---- signature extraction ----

// Build a compact signature for one crop. `image` is RGBA pixels + size (e.g.
// a canvas ImageData) or {gray, width, height}. Returns null when the crop has
// too little detail for reliable matching.
export function cropSignature(image, options = {}) {
  const cfg = { ...CROP_MATCH, ...options }
  const { gray, width, height } = grayOf(image)
  const norm = resizeGray({ gray, width, height }, cfg.maxSide)
  const bright = stretch(norm.gray)
  const w = norm.width,
    h = norm.height
  const pattern = patternFor(cfg)
  const or = cfg.orientRadius
  const levels = cfg.levels && cfg.levels.length ? cfg.levels : [1]
  const orientations = Math.max(1, cfg.orientations || 1)
  const xs = [],
    ys = [],
    angles = [],
    words = []
  let total = 0
  for (const scale of levels) {
    const lw = Math.max(8, Math.round(w * scale)),
      lh = Math.max(8, Math.round(h * scale))
    let levelGray
    if (scale === 1) levelGray = bright
    else {
      levelGray = new Float32Array(lw * lh)
      const sx = w / lw,
        sy = h / lh
      for (let y = 0; y < lh; y++) {
        for (let x = 0; x < lw; x++) {
          levelGray[y * lw + x] = bilinear(bright, w, h, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5)
        }
      }
    }
    const blur1 = blur(levelGray, lw, lh)
    const blur2 = blur(blur1, lw, lh)
    const kps = fastCorners({ gray: blur1, width: lw, height: lh }, cfg)
    for (let i = 0; i < kps.length; i++) {
      const { x, y } = kps[i]
      // ORB intensity centroid orientation on a (2*orientRadius+1)^2 patch.
      let m10 = 0,
        m01 = 0
      for (let dy = -or; dy <= or; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= lh) continue
        for (let dx = -or; dx <= or; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= lw) continue
          const v = blur1[yy * lw + xx]
          m10 += dx * v
          m01 += dy * v
        }
      }
      const a = Math.atan2(m01, m10)
      const bx = x / scale,
        by = y / scale
      for (let oi = 0; oi < orientations; oi++) {
        // A second descriptor at angle + pi covers the 180-degree ambiguity of
        // text-card corners (a bright background can flip the centroid).
        const ang = a + oi * Math.PI
        const ca = Math.cos(ang),
          sa = Math.sin(ang)
        const d = new Uint32Array(WORDS)
        for (let k = 0; k < 256; k++) {
          const p = k * 4
          const dx1 = pattern[p],
            dy1 = pattern[p + 1],
            dx2 = pattern[p + 2],
            dy2 = pattern[p + 3]
          const x1 = x + ca * dx1 - sa * dy1,
            y1 = y + sa * dx1 + ca * dy1
          const x2 = x + ca * dx2 - sa * dy2,
            y2 = y + sa * dx2 + ca * dy2
          if (bilinear(blur2, lw, lh, x1, y1) < bilinear(blur2, lw, lh, x2, y2)) {
            d[k >> 5] |= 1 << (k & 31)
          }
        }
        xs.push(bx)
        ys.push(by)
        angles.push(ang)
        words.push(d)
        total++
      }
    }
  }
  if (total < 8) return null
  const desc = new Uint32Array(total * WORDS)
  for (let i = 0; i < total; i++) desc.set(words[i], i * WORDS)
  return {
    width: w,
    height: h,
    gray: bright,
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    angle: Float32Array.from(angles),
    desc,
    n: total,
  }
}

// ---- matching ----

function popcount32(v) {
  v = v - ((v >>> 1) & 0x55555555)
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333)
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

function hamming(a, aOff, b, bOff) {
  let d = 0
  for (let k = 0; k < WORDS; k++) d += popcount32(a[aOff + k] ^ b[bOff + k])
  return d
}

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s ^= s << 13
    s >>>= 0
    s ^= s >>> 17
    s ^= s << 5
    s >>>= 0
    return s / 4294967296
  }
}

function refineSimilarity(matches, inliers) {
  // Procrustes: least-squares similarity mapping A points to B points.
  let ax = 0,
    ay = 0,
    bx = 0,
    by = 0
  for (const m of inliers) {
    ax += m.ax
    ay += m.ay
    bx += m.bx
    by += m.by
  }
  const k = inliers.length
  ax /= k
  ay /= k
  bx /= k
  by /= k
  let dot = 0,
    cross = 0,
    na = 0,
    nb = 0
  for (const m of inliers) {
    const pax = m.ax - ax,
      pay = m.ay - ay,
      pbx = m.bx - bx,
      pby = m.by - by
    dot += pax * pbx + pay * pby
    cross += pax * pby - pay * pbx
    na += pax * pax + pay * pay
    nb += pbx * pbx + pby * pby
  }
  if (na < 1e-6 || nb < 1e-6) return null
  const scale = Math.sqrt(nb / na)
  const rot = Math.atan2(cross, dot)
  const c = Math.cos(rot),
    s = Math.sin(rot)
  const tx = bx - scale * (c * ax - s * ay)
  const ty = by - scale * (s * ax + c * ay)
  return { scale, cos: c, sin: s, tx, ty, rot }
}

function applySimilarity(t, x, y) {
  return { x: t.scale * (t.cos * x - t.sin * y) + t.tx, y: t.scale * (t.sin * x + t.cos * y) + t.ty }
}

function inlierSet(matches, t, inlierPx) {
  const px2 = inlierPx * inlierPx
  const out = []
  for (const m of matches) {
    const q = applySimilarity(t, m.ax, m.ay)
    const dx = q.x - m.bx,
      dy = q.y - m.by
    if (dx * dx + dy * dy <= px2) out.push(m)
  }
  return out
}

// Verify the dominant transform by aligning A onto B and correlating pixel
// intensities over the overlap. This is the main guard against shared template
// blocks (address/company lines) on different cards.
function overlapNcc(a, b, t, cfg) {
  const step = cfg.nccStep
  const w = a.width,
    h = a.height,
    bw = b.width,
    bh = b.height
  const tilesX = 4,
    tilesY = 3,
    tilesN = tilesX * tilesY
  const tn = new Int32Array(tilesN),
    tsa = new Float64Array(tilesN),
    tsb = new Float64Array(tilesN),
    tsaa = new Float64Array(tilesN),
    tsbb = new Float64Array(tilesN),
    tsab = new Float64Array(tilesN)
  let n = 0,
    sa = 0,
    sb = 0,
    saa = 0,
    sbb = 0,
    sab = 0
  const bg = b.gray,
    ag = a.gray
  for (let y = 2; y < h - 2; y += step) {
    for (let x = 2; x < w - 2; x += step) {
      const qx = t.scale * (t.cos * x - t.sin * y) + t.tx
      const qy = t.scale * (t.sin * x + t.cos * y) + t.ty
      if (qx < 2 || qy < 2 || qx > bw - 3 || qy > bh - 3) continue
      const av = ag[y * w + x]
      const bv = bilinear(bg, bw, bh, qx, qy)
      const ti = Math.min(tilesY - 1, Math.floor((y * tilesY) / h)) * tilesX + Math.min(tilesX - 1, Math.floor((x * tilesX) / w))
      n++
      sa += av
      sb += bv
      saa += av * av
      sbb += bv * bv
      sab += av * bv
      tn[ti]++
      tsa[ti] += av
      tsb[ti] += bv
      tsaa[ti] += av * av
      tsbb[ti] += bv * bv
      tsab[ti] += av * bv
    }
  }
  if (!n) return { n: 0, ncc: 0, overlap: 0, stdA: 0, stdB: 0, tileGood: 0, tileMean: 0, tileMin: 0, tiles: 0 }
  const ma = sa / n,
    mb = sb / n
  const va = saa / n - ma * ma,
    vb = sbb / n - mb * mb
  const cov = sab / n - ma * mb
  const stdA = Math.sqrt(Math.max(0, va)),
    stdB = Math.sqrt(Math.max(0, vb))
  const ncc = stdA > 0 && stdB > 0 ? cov / (stdA * stdB) : 0
  // Tile-wise NCC: same-template different-person cards correlate on the
  // shared layout/logo/address blocks but not on the name/contact lines, so
  // the fraction of well-correlated tiles separates them from a true re-capture.
  let tiles = 0,
    good = 0,
    sum = 0,
    min = 1
  for (let k = 0; k < tilesN; k++) {
    if (tn[k] < cfg.minTileSamples) continue
    tiles++
    const a0 = tsa[k] / tn[k],
      b0 = tsb[k] / tn[k]
    const a1 = tsaa[k] / tn[k] - a0 * a0,
      b1 = tsbb[k] / tn[k] - b0 * b0
    let corr = 0
    if (a1 > 0.25 && b1 > 0.25) corr = (tsab[k] / tn[k] - a0 * b0) / Math.sqrt(a1 * b1)
    sum += corr
    if (corr < min) min = corr
    if (corr >= cfg.tileNcc) good++
  }
  // Sampling is every `step` px in each direction, so each sample stands for
  // step^2 pixels of A (and step^2 * scale^2 pixels of B).
  const areaA = w * h,
    areaB = bw * bh
  const cover = n * step * step
  const overlap = Math.max(cover / areaA, (cover * t.scale * t.scale) / areaB)
  return {
    n,
    ncc,
    overlap,
    stdA,
    stdB,
    tiles,
    tileGood: tiles ? good / tiles : 0,
    tileMean: tiles ? sum / tiles : 0,
    tileMin: tiles ? min : 0,
  }
}

// Compare two crop signatures. Returns metrics and a conservative `match`.
export function matchSignatures(a, b, options = {}) {
  const cfg = { ...CROP_MATCH, ...options }
  const fail = (extra = {}) => ({
    match: false,
    inliers: 0,
    matches: 0,
    inlierRatio: 0,
    spread: 0,
    ncc: 0,
    overlap: 0,
    scale: 0,
    rotation: 0,
    ...extra,
  })
  if (!a || !b || a.n < 8 || b.n < 8) return fail()
  // 1) Hamming matching with ratio test.
  const ax = [],
    ay = [],
    bx = [],
    by = []
  for (let i = 0; i < a.n; i++) {
    let best = 1e9,
      second = 1e9,
      bj = -1
    const off = i * WORDS
    for (let j = 0; j < b.n; j++) {
      const d = hamming(a.desc, off, b.desc, j * WORDS)
      if (d < best) {
        second = best
        best = d
        bj = j
      } else if (d < second) second = d
    }
    if (bj < 0) continue
    if (best > cfg.maxHamming || best >= cfg.ratio * second) continue
    ax.push(a.x[i])
    ay.push(a.y[i])
    bx.push(b.x[bj])
    by.push(b.y[bj])
  }
  const m = ax.length
  if (m < 4) return fail({ matches: m })
  const matches = []
  for (let i = 0; i < m; i++) matches.push({ ax: ax[i], ay: ay[i], bx: bx[i], by: by[i] })

  // 2) RANSAC similarity (2-point hypotheses). Keep several strong
  // hypotheses, because a repeated block can give a high-inlier but wrong
  // transform; photometric verification (NCC) picks the one that aligns the
  // whole visible card.
  const rand = rng(0x1a2b3c4d)
  const ransacPx2 = cfg.ransacPx * cfg.ransacPx
  const near = (a, b) =>
    Math.abs(a.scale - b.scale) < 0.08 &&
    Math.abs(a.rot - b.rot) < 0.12 &&
    Math.hypot(a.tx - b.tx, a.ty - b.ty) < 8
  const hyps = []
  for (let it = 0; it < cfg.ransacIters; it++) {
    const i = Math.floor(rand() * m)
    let j = Math.floor(rand() * m)
    if (j === i) j = (j + 1) % m
    const m1 = matches[i],
      m2 = matches[j]
    const adx = m2.ax - m1.ax,
      ady = m2.ay - m1.ay
    const bdx = m2.bx - m1.bx,
      bdy = m2.by - m1.by
    const na = Math.hypot(adx, ady)
    const nb = Math.hypot(bdx, bdy)
    if (na < 4 || nb < 4) continue
    const scale = nb / na
    if (scale < cfg.minScale || scale > cfg.maxScale) continue
    const rot = Math.atan2(bdy, bdx) - Math.atan2(ady, adx)
    const cos = Math.cos(rot),
      sin = Math.sin(rot)
    const tx = m1.bx - scale * (cos * m1.ax - sin * m1.ay)
    const ty = m1.by - scale * (sin * m1.ax + cos * m1.ay)
    let count = 0
    for (let k = 0; k < m; k++) {
      const q = matches[k]
      const qx = scale * (cos * q.ax - sin * q.ay) + tx
      const qy = scale * (sin * q.ax + cos * q.ay) + ty
      const dx = qx - q.bx,
        dy = qy - q.by
      if (dx * dx + dy * dy <= ransacPx2) count++
    }
    if (count < 3) continue
    const t = { scale, cos, sin, tx, ty, rot }
    const existing = hyps.findIndex((h) => near(h.t, t))
    if (existing >= 0) {
      if (count > hyps[existing].count) hyps[existing] = { t, count }
    } else if (hyps.length < cfg.hypotheses) {
      hyps.push({ t, count })
    } else {
      let worst = 0
      for (let k = 1; k < hyps.length; k++) if (hyps[k].count < hyps[worst].count) worst = k
      if (count > hyps[worst].count) hyps[worst] = { t, count }
    }
  }
  if (!hyps.length) return fail({ matches: m })
  // 3) Refine each hypothesis on its inliers and verify by aligned NCC.
  let best = null
  for (const h of hyps) {
    let t = h.t
    let inl = inlierSet(matches, t, cfg.inlierPx)
    for (let round = 0; round < 2; round++) {
      if (inl.length < 4) break
      const refined = refineSimilarity(matches, inl)
      if (!refined) break
      if (refined.scale < cfg.minScale || refined.scale > cfg.maxScale) break
      const next = inlierSet(matches, refined, cfg.inlierPx)
      if (next.length >= inl.length) {
        t = refined
        inl = next
      }
    }
    if (inl.length < 3) continue
    const v = overlapNcc(a, b, t, cfg)
    // Weight by correlation, with a penalty when the aligned overlap is tiny
    // (a shared address block or logo only covers a small part of a card).
    const score = v.ncc * Math.min(1, v.overlap / Math.max(0.01, cfg.minOverlap))
    if (!best || score > best.score || (Math.abs(score - best.score) < 1e-9 && inl.length > best.inl.length)) {
      best = { t, inl, v, score }
    }
  }
  if (!best) return fail({ matches: m })
  const t = best.t
  const inl = best.inl
  const inliers = inl.length
  const inlierRatio = inliers / m
  // 4) Spatial spread of inliers in A and B: a repeated small block (an
  // address or logo shared by a template) stays local and is rejected.
  let minAx = 1e9,
    maxAx = -1e9,
    minAy = 1e9,
    maxAy = -1e9,
    minBx = 1e9,
    maxBx = -1e9,
    minBy = 1e9,
    maxBy = -1e9
  for (const q of inl) {
    if (q.ax < minAx) minAx = q.ax
    if (q.ax > maxAx) maxAx = q.ax
    if (q.ay < minAy) minAy = q.ay
    if (q.ay > maxAy) maxAy = q.ay
    if (q.bx < minBx) minBx = q.bx
    if (q.bx > maxBx) maxBx = q.bx
    if (q.by < minBy) minBy = q.by
    if (q.by > maxBy) maxBy = q.by
  }
  const spreadA = ((maxAx - minAx) * (maxAy - minAy)) / (a.width * a.height)
  const spreadB = ((maxBx - minBx) * (maxBy - minBy)) / (b.width * b.height)
  const spread = Math.min(spreadA, spreadB)
  const spreadSide = Math.min(
    (maxAx - minAx) / a.width,
    (maxAy - minAy) / a.height,
    (maxBx - minBx) / b.width,
    (maxBy - minBy) / b.height,
  )
  // 5) Precision gates: aligned correlation, overlap area and inlier support.
  const v = best.v
  const match =
    inliers >= cfg.minInliers &&
    inlierRatio >= cfg.minInlierRatio &&
    spread >= cfg.minSpread &&
    spreadSide >= cfg.minSpreadSide &&
    v.n >= cfg.minOverlapPixels &&
    v.overlap >= cfg.minOverlap &&
    v.stdA >= cfg.minMinStd &&
    v.stdB >= cfg.minMinStd &&
    v.ncc >= cfg.minNcc
  return {
    match,
    inliers,
    matches: m,
    inlierRatio,
    spread,
    spreadSide,
    ncc: v.ncc,
    overlap: v.overlap,
    overlapPixels: v.n,
    stdA: v.stdA,
    stdB: v.stdB,
    tiles: v.tiles,
    tileGood: v.tileGood,
    tileMean: v.tileMean,
    tileMin: v.tileMin,
    scale: t.scale,
    rotation: t.rot,
  }
}

// Classify a match result into 'high' | 'medium' | 'none' using the shipped
// precision-first tiers. `margin` is the NCC gap to the next distinct candidate
// (see findCropMatch); when omitted the margin gate is not applied.
export function classifyMatch(result, options = {}) {
  if (!result || !result.match) return 'none'
  const high = { ...MATCH_TIERS.high, ...(options.high || {}) }
  const ok = (t) =>
    result.ncc >= t.minNcc &&
    result.inliers >= t.minInliers &&
    result.inlierRatio >= (t.minInlierRatio || 0) &&
    result.overlap >= t.minOverlap &&
    result.spread >= (t.minSpread || 0) &&
    result.spreadSide >= (t.minSpreadSide || 0) &&
    (t.minTileGood == null || (result.tileGood || 0) >= t.minTileGood) &&
    (t.minTileMean == null || (result.tileMean || 0) >= t.minTileMean) &&
    (t.minMargin == null || result.margin == null || result.margin >= t.minMargin)
  return ok(high) ? 'high' : 'medium'
}

// Find the best duplicate among prepared signatures and the next-best distinct
// candidate, so callers can gate HIGH on a margin. Pass one signature per
// existing card (or per duplicate root), not every row: two rows of the same
// card would otherwise become the "second best" and shrink the margin.
// Returns null or { index, tier, score, margin, match, second } where `score`
// is the aligned NCC and `margin` is best.ncc - second.ncc (Infinity when no
// other candidate reaches even the medium gate).
export function findCropMatch(signatures, candidate, options = {}) {
  if (!candidate || !Array.isArray(signatures)) return null
  const hits = []
  for (let i = 0; i < signatures.length; i++) {
    if (!signatures[i] || signatures[i] === candidate) continue
    const res = matchSignatures(candidate, signatures[i], options)
    if (!res.match) continue
    hits.push({ index: i, match: res, score: res.ncc })
  }
  if (!hits.length) return null
  hits.sort((a, b) => b.score - a.score || b.match.inliers - a.match.inliers || b.match.inlierRatio - a.match.inlierRatio)
  const best = hits[0]
  const second = hits[1] || null
  const margin = second ? best.score - second.score : Infinity
  const tier = classifyMatch({ ...best.match, margin }, options)
  return {
    index: best.index,
    tier,
    score: best.score,
    margin,
    match: best.match,
    second: second ? { index: second.index, score: second.score, match: second.match } : null,
  }
}
