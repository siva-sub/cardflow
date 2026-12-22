// False-positive screen for card-scan clusters.
//
// The segmentation model proposes card clusters; a few non-card regions keep
// slipping through the score and containment filters: dark clothing, bright
// desk/background patches, edge-on card stacks, tiny border clutter and
// fragments of a card that was already detected. This module extracts a small,
// deterministic feature set from the work image and the cluster mask, then
// applies conservative, explainable drop rules. A tiny logistic verifier
// (models/card-quality.json, trained on train-only sources) is scored alongside
// the rules for diagnostics; it is disabled by default (threshold 1).
//
// Pure module: no DOM or worker dependencies, so it is unit-testable in Node.
// Inference cost is one pass of luma/Sobel/local-std maps per scan plus one pass
// over each cluster's bbox, sized for a few milliseconds in the worker.
import model from '../models/card-quality.json' with { type: 'json' }

export const QUALITY = {
  enabled: true,
  // Context ring around the mask bounding box used for contrast features.
  ring: 10,
  rules: {
    // Dark, near-uniform, low-edge region with only a weak score: clothing or
    // shadow, not a dark business card (those score high or carry print edges).
    cloth: { dark: 0.85, edge: 0.22, score: 0.85 },
    // Wide, fully filled, solid region touching the frame edge at moderate
    // score: an edge-on stack or strip rather than a clipped card.
    stack: { aspect: 2.15, minArea: 0.03, maxArea: 0.12, fill: 0.9, solidity: 0.95, score: 0.8, border: 1 },
    // Tiny low-fill sliver: fragment/duplicate piece of another detection.
    fragment: { fill: 0.35, area: 0.015, score: 0.6 },
    // Small, low-fill, non-solid patch on the frame edge at weak score: clutter.
    tinyBorder: { area: 0.025, fill: 0.75, solidity: 0.85, score: 0.75 },
    // Small low-fill patch touching the edge, surrounded by a dark ring, with a
    // weak score: patterned garment/zipper next to dark clothing.
    patterned: { area: 0.05, fill: 0.65, score: 0.6, ringLuma: 80 },
    // Single-view weak cluster in a busy multi-view scan: an unconfirmed
    // fragment. Disabled when only one view ran (live), so a low-contrast
    // fallback card is never dropped for being single-view.
    unconfirmed: { members: 1, clusters: 3, score: 0.45, views: 2 },
  },
  // Secondary learned verifier: drop when p >= threshold. 1 keeps rules only.
  model: { threshold: 1 },
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

function lumaAt(data, i) {
  return data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
}

// Per-scan feature maps: luma, Sobel magnitude and 3x3 local standard deviation.
export function featureMaps(image) {
  const { width: w, height: h, data } = image
  const n = w * h
  const luma = new Float32Array(n)
  for (let i = 0, p = 0; i < n; i++, p += 4) luma[i] = lumaAt(data, p)

  const mag = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) {
    const row = y * w
    for (let x = 1; x < w - 1; x++) {
      const i = row + x
      const gx = luma[i - w + 1] + 2 * luma[i + 1] + luma[i + w + 1] - luma[i - w - 1] - 2 * luma[i - 1] - luma[i + w - 1]
      const gy = luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1] - luma[i - w - 1] - 2 * luma[i - w] - luma[i - w + 1]
      mag[i] = Math.sqrt(gx * gx + gy * gy)
    }
  }

  // Separable 3x3 box sums of luma and luma^2 give the local mean and variance.
  const hs = new Float32Array(n)
  const h2 = new Float32Array(n)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      const l = luma[row + (x > 0 ? x - 1 : 0)]
      const c = luma[row + x]
      const r = luma[row + (x < w - 1 ? x + 1 : w - 1)]
      hs[row + x] = l + c + r
      h2[row + x] = l * l + c * c + r * r
    }
  }
  const tex = new Float32Array(n)
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : 0) * w
    const row = y * w
    const dn = (y < h - 1 ? y + 1 : h - 1) * w
    for (let x = 0; x < w; x++) {
      const m = (hs[up + x] + hs[row + x] + hs[dn + x]) / 9
      const m2 = (h2[up + x] + h2[row + x] + h2[dn + x]) / 9
      tex[row + x] = Math.sqrt(Math.max(0, m2 - m * m))
    }
  }
  return { width: w, height: h, luma, mag, tex }
}

// Area of the convex hull of the mask's row extents (same construction as the
// offline analysis). Monotone chain over the endpoint points.
function hullArea(points) {
  if (points.length < 3) return 0
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower = []
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop()
    lower.push(q)
  }
  const upper = []
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop()
    upper.push(q)
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1))
  let a = 0
  for (let i = 0; i < hull.length; i++) {
    const [x1, y1] = hull[i]
    const [x2, y2] = hull[(i + 1) % hull.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

// Feature vector for one cluster. `image` is the work canvas RGBA ImageData-like
// object, `mask` is the cluster's cropped mask {x,y,w,h,data} in work pixels,
// `meta` is the cluster (score, edgeOnly, members). Returns null for an empty
// mask. Keep the key names in sync with models/card-quality.json.
export function clusterFeatures(maps, image, mask, meta = {}, options = {}) {
  const ring = options.ring ?? QUALITY.ring
  const { width: w, height: h, data } = image
  const { x: mx, y: my, w: mw, h: mh, data: md } = mask
  if (!mw || !mh || !md) return null

  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1,
    area = 0
  for (let yy = 0; yy < mh; yy++) {
    const row = yy * mw
    for (let xx = 0; xx < mw; xx++) {
      if (!md[row + xx]) continue
      area++
      const ax = mx + xx
      if (ax < x0) x0 = ax
      if (ax > x1) x1 = ax
    }
    if (row >= 0) {
      // Track vertical extents from the rows that actually contain pixels.
      let any = false
      for (let xx = 0; xx < mw; xx++)
        if (md[row + xx]) {
          any = true
          break
        }
      if (any) {
        const ay = my + yy
        if (ay < y0) y0 = ay
        if (ay > y1) y1 = ay
      }
    }
  }
  if (!area) return null

  const ex0 = Math.max(0, x0 - ring),
    ex1 = Math.min(w - 1, x1 + ring)
  const ey0 = Math.max(0, y0 - ring),
    ey1 = Math.min(h - 1, y1 + ring)
  let sumL = 0,
    sumL2 = 0,
    dark60 = 0,
    dark90 = 0,
    bright225 = 0,
    satSum = 0,
    edge25 = 0,
    edge50 = 0,
    texSum = 0,
    sumX = 0,
    sumY = 0
  let rgSum = 0,
    rg2Sum = 0,
    ybSum = 0,
    yb2Sum = 0
  let ringL = 0,
    ringL2 = 0,
    ringEdgeCount = 0,
    ringN = 0
  const { luma, mag, tex } = maps
  for (let y = ey0; y <= ey1; y++) {
    const inRow = y >= my && y < my + mh
    const mrow = (y - my) * mw
    for (let x = ex0; x <= ex1; x++) {
      const i = y * w + x
      const inside = inRow && x >= mx && x < mx + mw && md[mrow + (x - mx)]
      const l = luma[i]
      if (inside) {
        sumL += l
        sumL2 += l * l
        if (l < 60) dark60++
        if (l < 90) dark90++
        if (l > 225) bright225++
        const m = mag[i]
        if (m > 25) edge25++
        if (m > 50) edge50++
        texSum += tex[i]
        sumX += x
        sumY += y
        const p = i * 4
        const r = data[p],
          g = data[p + 1],
          b = data[p + 2]
        const mx3 = r > g ? (r > b ? r : b) : g > b ? g : b
        const mn3 = r < g ? (r < b ? r : b) : g < b ? g : b
        satSum += mx3 > 0 ? (mx3 - mn3) / mx3 : 0
        const rg = r - g,
          yb = (r + g) / 2 - b
        rgSum += rg
        rg2Sum += rg * rg
        ybSum += yb
        yb2Sum += yb * yb
      } else {
        ringL += l
        ringL2 += l * l
        if (mag[i] > 25) ringEdgeCount++
        ringN++
      }
    }
  }

  const mean = sumL / area
  const lumaStd = Math.sqrt(Math.max(0, sumL2 / area - mean * mean))
  const rgMean = rgSum / area,
    ybMean = ybSum / area
  const rgStd = Math.sqrt(Math.max(0, rg2Sum / area - rgMean * rgMean))
  const ybStd = Math.sqrt(Math.max(0, yb2Sum / area - ybMean * ybMean))
  const colorfulness = Math.sqrt(rgStd * rgStd + ybStd * ybStd) + 0.3 * Math.sqrt(rgMean * rgMean + ybMean * ybMean)

  const bw = x1 - x0 + 1,
    bh = y1 - y0 + 1
  const ringMean = ringN ? ringL / ringN : mean
  const ringStd = ringN ? Math.sqrt(Math.max(0, ringL2 / ringN - ringMean * ringMean)) : lumaStd
  const ringEdge = ringN ? ringEdgeCount / ringN : edge25 / area

  // Row-extent polygon for the convex hull / solidity.
  const points = []
  for (let yy = y0; yy <= y1; yy++) {
    const mrow = (yy - my) * mw
    let l = -1,
      r = -1
    for (let xx = 0; xx < mw; xx++) {
      if (!md[mrow + xx]) continue
      if (l < 0) l = mx + xx
      r = mx + xx
    }
    if (l >= 0) points.push([l, yy], [r + 1, yy], [l, yy + 1], [r + 1, yy + 1])
  }
  const hull = hullArea(points)
  const solidity = hull > 0 ? area / hull : 0

  const cx = sumX / area,
    cy = sumY / area
  const border = (x0 <= 2 ? 1 : 0) + (y0 <= 2 ? 1 : 0) + (x1 >= w - 3 ? 1 : 0) + (y1 >= h - 3 ? 1 : 0)
  const members = meta.members || []
  const score = Number(meta.score ?? 0)
  const scores = members.length ? members.map((m) => Number(m.score ?? score)) : [score]
  const viewIds = new Set(members.map((m) => m.viewId ?? m.view))
  const fullMember = members.some((m) => (m.viewId ?? m.view) === 'full' && !m.edge)

  return {
    score,
    score_min: Math.min(...scores),
    area_frac: area / (w * h),
    fill: area / (bw * bh),
    aspect: Math.max(bw, bh) / Math.min(bw, bh),
    solidity,
    border,
    edge_margin: Math.min(x0, y0, w - 1 - x1, h - 1 - y1),
    dist_center: Math.hypot((cx - w / 2) / (w / 2), (cy - h / 2) / (h / 2)),
    n_members: members.length || 1,
    n_views: viewIds.size || 1,
    full_member: fullMember ? 1 : 0,
    luma_mean: mean,
    luma_std: lumaStd,
    dark60: dark60 / area,
    dark90: dark90 / area,
    bright225: bright225 / area,
    sat_mean: satSum / area,
    colorfulness,
    edge25: edge25 / area,
    edge50: edge50 / area,
    tex: texSum / area,
    ring_luma: ringMean,
    ring_std: ringStd,
    ring_edge25: ringEdge,
    luma_diff: Math.abs(mean - ringMean),
    std_ratio: lumaStd / Math.max(1, ringStd),
    edge25_diff: edge25 / area - ringEdge,
  }
}

// Logistic verifier trained offline on train-only cluster data.
export function qualityScore(features, weights = model) {
  if (!weights?.feats?.length) return 0
  let z = weights.b
  for (let i = 0; i < weights.feats.length; i++) {
    const f = weights.feats[i]
    const v = (Number(features[f] ?? 0) - weights.mu[i]) / weights.sd[i]
    z += weights.w[i] * clamp(v, -4, 4)
  }
  return 1 / (1 + Math.exp(-z))
}

const RULES = QUALITY.rules

// First matching rule, or null to keep. `ctx` carries scan-wide facts:
// { views, clusters } (views actually run, cluster count before filtering).
export function dropReason(f, ctx = {}, rules = RULES) {
  if (!f || f.edgeOnly) return null
  // Fragment piece of a bigger detection: tiny, mostly empty, weak score.
  if (f.fill < rules.fragment.fill && f.area_frac < rules.fragment.area && f.score < rules.fragment.score) return 'fragment'
  // Dark near-uniform low-edge region: clothing, shadow or dark clutter.
  if (f.dark60 >= rules.cloth.dark && f.edge25 < rules.cloth.edge && f.score < rules.cloth.score) return 'clothing'
  // Edge-on stack / strip: wide, solid, filled, touching the frame edge.
  if (
    f.aspect >= rules.stack.aspect &&
    f.area_frac >= rules.stack.minArea &&
    f.area_frac <= rules.stack.maxArea &&
    f.fill >= rules.stack.fill &&
    f.solidity >= rules.stack.solidity &&
    f.score < rules.stack.score &&
    f.border >= rules.stack.border
  )
    return 'stack'
  // Tiny low-fill border clutter.
  if (
    f.border >= 1 &&
    f.area_frac <= rules.tinyBorder.area &&
    f.fill <= rules.tinyBorder.fill &&
    f.solidity <= rules.tinyBorder.solidity &&
    f.score <= rules.tinyBorder.score
  )
    return 'tiny-border'
  // Low-fill bright patch against a dark border region.
  if (
    f.border >= 1 &&
    f.area_frac <= rules.patterned.area &&
    f.fill <= rules.patterned.fill &&
    f.score <= rules.patterned.score &&
    f.ring_luma <= rules.patterned.ringLuma
  )
    return 'patterned'
  // Single-view weak cluster in a busy multi-view scan: unconfirmed fragment.
  if (
    ctx.views >= rules.unconfirmed.views &&
    ctx.clusters >= rules.unconfirmed.clusters &&
    f.n_members <= rules.unconfirmed.members &&
    f.score <= rules.unconfirmed.score
  )
    return 'unconfirmed'
  return null
}

// Screen clusters for one scan. Returns kept clusters plus per-cluster
// decisions for debug output. `options` can override QUALITY (tests) or pass
// `enabled:false` / `modelThreshold` from worker options.
export function filterClusters(image, clusters, ctx = {}, options = QUALITY) {
  if (!options || options.enabled === false) return { clusters, dropped: [], decisions: [], ms: 0 }
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const maps = featureMaps(image)
  const rules = options.rules || QUALITY.rules
  const threshold = ctx.modelThreshold ?? options.model?.threshold ?? QUALITY.model.threshold
  const baseline = ctx.baselineModel ?? model
  const decisions = []
  const kept = []
  const dropped = []
  for (const c of clusters) {
    let f = null
    try {
      f = clusterFeatures(maps, image, c.mask, c, options)
    } catch {
      f = null
    }
    if (!f) {
      decisions.push({ keep: true, reason: null, p: 0, score: c.score })
      kept.push(c)
      continue
    }
    if (c.edgeOnly) f.edgeOnly = true
    const p = qualityScore(f, baseline)
    const reason = dropReason(f, ctx, rules)
    const modelDrop = threshold < 1 && p >= threshold
    const why = reason || (modelDrop ? 'model' : null)
    const decision = { keep: !why, reason: why, p: Math.round(p * 1000) / 1000, features: f }
    decisions.push(decision)
    if (why) dropped.push({ cluster: c, index: decisions.length - 1, reason: why, p: decision.p, features: f })
    else kept.push(c)
  }
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return {
    clusters: kept,
    dropped,
    decisions,
    ms: Math.round((now - started) * 10) / 10,
    features: decisions.map((d) => d.features || null),
  }
}

// Compact, JSON-safe debug view (feature vector trimmed to the fields the
// classifier and rules read).
export function debugDecision(d, index) {
  if (!d) return null
  const f = d.features
  return {
    index,
    keep: d.keep,
    reason: d.reason,
    p: d.p,
    ...(f
      ? {
          score: Math.round(f.score * 1000) / 1000,
          area: Math.round(f.area_frac * 1e4) / 1e4,
          fill: Math.round(f.fill * 1000) / 1000,
          aspect: Math.round(f.aspect * 100) / 100,
          solidity: Math.round(f.solidity * 1000) / 1000,
          border: f.border,
          luma: Math.round(f.luma_mean),
          dark60: Math.round(f.dark60 * 1000) / 1000,
          edge25: Math.round(f.edge25 * 1000) / 1000,
          tex: Math.round(f.tex * 100) / 100,
          ring_luma: Math.round(f.ring_luma),
          n_members: f.n_members,
        }
      : {}),
  }
}
