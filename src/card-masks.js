// YOLO11-seg: each column has [cx, cy, w, h, card probability, ...mask weights].
function selectBoxes({ data, dims: [, , n] }, w, h, dx, dy, confidence, iou, maxCards = 12) {
  const candidates = []
  for (let i = 0; i < n; i++) {
    const score = data[4 * n + i]
    if (!(score >= confidence && score <= 1)) continue
    const cx = data[i] - dx,
      cy = data[n + i] - dy,
      rx = data[2 * n + i] / 2,
      ry = data[3 * n + i] / 2
    const x = Math.max(0, cx - rx),
      y = Math.max(0, cy - ry),
      r = Math.min(w, cx + rx),
      b = Math.min(h, cy + ry)
    if (r > x && b > y) candidates.push({ i, score, x, y, r, b, area: (r - x) * (b - y) })
  }

  const keep = []
  for (const a of candidates.sort((a, b) => b.score - a.score)) {
    const duplicate = keep.some((b) => {
      const intersection =
        Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) *
        Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y))
      return intersection > iou * (a.area + b.area - intersection)
    })
    if (!duplicate) keep.push(a)
    if (keep.length >= maxCards) break
  }
  return keep
}

// Sample every unpadded pixel center in the prototype grid (align_corners=false).
function samples(length, pad, size, cells) {
  const positions = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const p = ((i + pad + 0.5) * cells) / size - 0.5
    positions[i] = Math.max(0, Math.min(cells - 1, p))
  }
  return positions
}

// width/height and returned boxes use source pixels. Labels use the smaller,
// unpadded model raster; zero means background and ID n indexes cards[n - 1].
export function decodeCardMasks(
  outputs,
  { width, height, scale, dx, dy },
  { confidence = 0.4, iou = 0.55, maxCards = 12 } = {},
) {
  const det = outputs.find((t) => t.dims.length === 3)
  const proto = outputs.find((t) => t.dims.length === 4)
  if (!det || !proto) throw Error('Expected card detections and mask prototypes')
  const [, channels, rows, cols] = proto.dims,
    prototypes = proto.data,
    weights = det.data,
    plane = rows * cols,
    n = det.dims[2]
  if (
    det.dims[0] !== 1 ||
    proto.dims[0] !== 1 ||
    det.dims[1] !== channels + 5 ||
    weights.length !== (channels + 5) * n ||
    prototypes.length !== channels * plane ||
    !(channels > 0 && rows > 0 && cols > 0)
  )
    throw Error('Expected a single-class YOLO segmentation export')

  const w = Math.max(1, Math.round(width * scale)),
    h = Math.max(1, Math.round(height * scale)),
    size = Math.max(w + 2 * dx, h + 2 * dy)
  const labels = new Uint8Array(w * h),
    cards = []
  const boxes = selectBoxes(det, w, h, dx, dy, confidence, iou, maxCards)
  if (!boxes.length) return { width: w, height: h, labels, cards }

  const xs = samples(w, dx, size, cols),
    ys = samples(h, dy, size, rows),
    mask = new Float32Array(plane),
    best = new Float32Array(w * h)
  for (const [index, box] of boxes.entries()) {
    const x0 = Math.ceil(box.x - 0.5),
      x1 = Math.ceil(box.r - 0.5),
      y0 = Math.ceil(box.y - 0.5),
      y1 = Math.ceil(box.b - 0.5)
    if (x0 === x1 || y0 === y1) continue

    // Mix only the necessary prototype rows and columns, including the interpolation halo.
    const left = Math.floor(xs[x0]),
      right = Math.min(cols, Math.floor(xs[x1 - 1]) + 2),
      top = Math.floor(ys[y0]),
      bottom = Math.min(rows, Math.floor(ys[y1 - 1]) + 2)
    mask.fill(0)
    for (let c = 0; c < channels; c++) {
      const weight = weights[(5 + c) * n + box.i]
      if (!weight) continue
      const base = c * plane
      for (let y = top; y < bottom; y++) {
        const end = y * cols + right
        for (let p = y * cols + left; p < end; p++) mask[p] += weight * prototypes[base + p]
      }
    }

    // A positive logit means probability > 0.5. Ties retain the higher-scoring box.
    for (let y = y0; y < y1; y++) {
      const v = Math.floor(ys[y]),
        fy = ys[y] - v,
        a = v * cols,
        b = Math.min(rows - 1, v + 1) * cols
      for (let x = x0, p = y * w + x0; x < x1; x++, p++) {
        const u = Math.floor(xs[x]),
          fx = xs[x] - u,
          next = Math.min(cols - 1, u + 1)
        const upper = mask[a + u] * (1 - fx) + mask[a + next] * fx,
          lower = mask[b + u] * (1 - fx) + mask[b + next] * fx
        const logit = Math.fround(upper + (lower - upper) * fy)
        if (logit > best[p]) {
          best[p] = logit
          labels[p] = index + 1
        }
      }
    }
  }

  // Fully occluded or empty masks must not leave orphan cards or gaps in the IDs.
  const ids = new Uint8Array(boxes.length + 1)
  for (let p = 0; p < labels.length; p++) ids[labels[p]] = 1
  ids[0] = 0
  for (const [index, box] of boxes.entries()) {
    if (!ids[index + 1]) continue
    const id = cards.length + 1,
      x = box.x / scale,
      y = box.y / scale
    ids[index + 1] = id
    cards.push({
      id,
      score: box.score,
      bbox: [x, y, Math.min(width, box.r / scale) - x, Math.min(height, box.b / scale) - y],
    })
  }
  if (cards.length !== boxes.length)
    for (let p = 0; p < labels.length; p++) labels[p] = ids[labels[p]]
  return { width: w, height: h, labels, cards }
}
