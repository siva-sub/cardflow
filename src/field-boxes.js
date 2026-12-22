// Decoder for the static 384px, seven-class ONNX exports. YOLO26 already selects boxes.
// tensorFor letterboxes any square input size; the field model stays at 384.
function iou(a, b) {
  const [x, y, w, h] = a,
    [u, v, r, s] = b
  const inter =
    Math.max(0, Math.min(x + w, u + r) - Math.max(x, u)) *
    Math.max(0, Math.min(y + h, v + s) - Math.max(y, v))
  return inter / (w * h + r * s - inter || 1)
}

export function boxesFor(output, scale, dx, dy) {
  const boxes = []
  const {
    data,
    dims: [, rows, cols],
  } = output
  const add = (x, y, w, h, score, index) => {
    if (score < 0.1 || w <= 0 || h <= 0) return
    boxes.push({
      bbox: [(x - dx) / scale, (y - dy) / scale, w / scale, h / scale],
      category_id: index + 1,
      score,
    })
  }
  if (cols === 6) {
    for (let i = 0; i < data.length; i += 6) {
      const [x, y, right, bottom, score, index] = data.subarray(i, i + 6)
      add(x, y, right - x, bottom - y, score, index)
    }
    return boxes
  }
  if (rows !== 11) throw Error('Expected seven field classes')
  for (let i = 0; i < cols; i++) {
    let best = 0
    for (let k = 1; k < 7; k++) if (data[(4 + k) * cols + i] > data[(4 + best) * cols + i]) best = k
    const w = data[2 * cols + i],
      h = data[3 * cols + i]
    add(data[i] - w / 2, data[cols + i] - h / 2, w, h, data[(4 + best) * cols + i], best)
  }
  const keep = []
  for (const b of boxes.sort((a, b) => b.score - a.score)) {
    if (!keep.some((a) => a.category_id === b.category_id && iou(a.bbox, b.bbox) > 0.5))
      keep.push(b)
  }
  return keep
}

export function tensorFor(image, ort, size = 384) {
  const n = size * size
  const scale = size / Math.max(image.width, image.height)
  const width = Math.round(image.width * scale),
    height = Math.round(image.height * scale)
  const dx = Math.floor((size - width) / 2),
    dy = Math.floor((size - height) / 2)
  const ctx = new OffscreenCanvas(size, size).getContext('2d')
  ctx.fillStyle = '#727272'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(image, dx, dy, width, height)
  const rgba = ctx.getImageData(0, 0, size, size).data
  const data = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) data[c * n + i] = rgba[4 * i + c] / 255
  return { input: new ort.Tensor('float32', data, [1, 3, size, size]), scale, dx, dy }
}
