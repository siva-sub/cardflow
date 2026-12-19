import weights from '../models/crop-score.json' with { type: 'json' }

// Align the long axis, then sample a fixed-size luminance grid inside the proposed crop.
const W = 96,
  H = 56
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const gray = (p, i) => (p[i] + p[i + 1] * 2 + p[i + 2]) / 4
function sample({ width, height, data }, [a, b, c, d]) {
  if (length(a, b) + length(c, d) < length(b, c) + length(d, a)) [a, b, c, d] = [b, c, d, a]
  const luma = new Uint8Array(W * H)
  let k = 0
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H
    const left = a.x + v * (d.x - a.x),
      top = a.y + v * (d.y - a.y)
    const dx = (b.x + v * (c.x - b.x) - left) / W,
      dy = (b.y + v * (c.y - b.y) - top) / W
    for (let x = 0; x < W; x++) {
      const px = Math.max(0, Math.min(width - 1.001, left + (x + 0.5) * dx))
      const py = Math.max(0, Math.min(height - 1.001, top + (x + 0.5) * dy))
      const i = 4 * (Math.floor(px) + width * Math.floor(py)),
        j = i + 4 * width
      const u = px - Math.floor(px),
        t = py - Math.floor(py)
      luma[k++] =
        (1 - t) * ((1 - u) * gray(data, i) + u * gray(data, i + 4)) +
        t * ((1 - u) * gray(data, j) + u * gray(data, j + 4))
    }
  }
  return luma
}

// Concentration, row-to-row variation and location of printed strokes.
function profile(p) {
  let peak = 0,
    total = 0,
    middle = 0,
    ends = 0,
    variation = 0,
    squares = 0
  for (let i = 0; i < p.length; i++) {
    const distance = Math.abs((i + 0.5) / p.length - 0.5)
    if (distance < 0.18) middle += p[i]
    if (distance > 0.39) ends += p[i]
    peak = Math.max(peak, p[i])
    total += p[i]
    squares += p[i] ** 2
    if (i) variation += (p[i] - p[i - 1]) ** 2
  }
  return [
    peak,
    variation / (1 + squares),
    middle / (1 + total),
    ends / (1 + total),
    total ** 2 / (1 + squares),
  ]
}

// Count thin strokes in both orientations, relative to coarse shape edges.
const stroke = (a, b, c) => Math.max(0, Math.abs(a - b) + Math.abs(c - b) - Math.abs(a - c) - 12)
export function cropFeatures(image, q) {
  const p = sample(image, q)
  const rows = new Float32Array(H - 8),
    cols = new Float32Array(W - 8)
  const hist = new Uint16Array(18)
  // Compare activity across middle thirds, and count repeated strokes in 8x8 cells.
  const cellCols = cols.length / 8,
    cells = new Float32Array((cellCols * rows.length) / 8)
  let ink = 0,
    across = 0,
    centerX = 0,
    centerY = 0,
    center = 0
  let horizontal = 0,
    vertical = 0,
    coarse = 0,
    edges = 0,
    margin = 0,
    flat = 0
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < cols.length; x++) {
      const i = (y + 4) * W + x + 4,
        v = p[i]
      const sx = stroke(p[i - 1], v, p[i + 1]),
        sy = stroke(p[i - W], v, p[i + W])
      rows[y] += sx + sy
      cols[x] += sx + sy
      horizontal += sx
      vertical += sy
      const broad = Math.abs(p[i - 3] - p[i + 3]) + Math.abs(p[i - 3 * W] - p[i + 3 * W])
      coarse += broad
      const dx = Math.abs(p[i - 1] - p[i + 1]),
        dy = Math.abs(p[i - W] - p[i + W])
      const edge = dx + dy
      const weight = Math.max(0, edge - 22)
      ink += weight
      across += dx
      const mid = Math.abs(x + 0.5 - cols.length / 2) < cols.length / 6
      if (mid) centerX += weight
      if (Math.abs(y + 0.5 - rows.length / 2) < rows.length / 6) {
        centerY += weight
        if (mid) center += weight
      }
      cells[(y >> 3) * cellCols + (x >> 3)] += Math.min(96, sx + sy)
      if (edge < 14 && broad < 20) flat++
      edges += edge
      if (x < 4 || x >= cols.length - 4 || y < 3 || y >= rows.length - 3) margin += edge
      hist[(v >> 4) + 1]++
    }
  }
  let mode = 0
  for (let i = 1; i <= 16; i++) mode = Math.max(mode, hist[i - 1] + hist[i] + hist[i + 1])
  const detail = horizontal + vertical
  return [
    flat,
    mode,
    Math.log1p(detail),
    Math.log1p(edges),
    margin / (1 + edges),
    horizontal / (1 + detail),
    detail / (1000 + edges),
    edges / (1000 + coarse),
    across / (1 + edges),
    ink / (1 + edges),
    center / (1 + ink),
    centerX / (1 + ink),
    centerY / (1 + ink),
    Math.max(...cells),
    ...profile(rows),
    ...profile(cols),
  ]
}

export function cropProbability(features, { mean, scale, hidden, output } = weights) {
  const x = features.map((v, i) => Math.max(-4, Math.min(4, (v - mean[i]) * scale[i])))
  const dot = (w, input) => input.reduce((sum, v, i) => sum + v * w[i], w[input.length])
  const logits = dot(
    output,
    hidden.map((w) => Math.tanh(dot(w, x))),
  )
  return 1 / (1 + Math.exp(-logits))
}

// Interior evidence only. Combine with geometry and boundary support at the caller.
export function cropScore(image, q) {
  return cropProbability(cropFeatures(image, q))
}
