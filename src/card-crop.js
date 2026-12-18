// Project all mask boundary pixels onto each possible pair of card axes. The smallest
// enclosing rectangle makes an occluded corner less likely to tilt the text than PCA.
export function cardBounds({ width, height, labels }, id) {
  const edge = []
  for (let y = 0; y < height; y++) {
    let l = -1,
      r = -1
    for (let x = 0; x < width; x++)
      if (labels[y * width + x] === id) {
        if (l < 0) l = x
        r = x
      }
    if (l >= 0) edge.push(l, y, r + 1, y, r + 1, y + 1, l, y + 1)
  }
  if (!edge.length) return null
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
      left = Math.min(left, u)
      right = Math.max(right, u)
      top = Math.min(top, v)
      bottom = Math.max(bottom, v)
    }
    const w = right - left,
      h = bottom - top
    if (!best || w * h < best.area) best = { angle, left, top, w, h, area: w * h }
  }
  return best
}

// The source stays local. Only pixels owned by this card can enter its OCR image.
export function cropCard(source, mask, id, limit = 2100) {
  const { width, height, labels } = mask
  const box = cardBounds(mask, id)
  const scale = Math.min(
    source.width / width,
    source.height / height,
    limit / Math.max(box.w, box.h),
  )
  const target = document.createElement('canvas')
  target.width = Math.ceil(box.w * scale) + 4
  target.height = Math.ceil(box.h * scale) + 4
  const ctx = target.getContext('2d')
  ctx.save()
  ctx.translate(2 - box.left * scale, 2 - box.top * scale)
  ctx.scale(scale, scale)
  ctx.rotate(-box.angle)
  ctx.drawImage(source, 0, 0, width, height)
  const matte = document.createElement('canvas')
  matte.width = width
  matte.height = height
  const pixels = new ImageData(width, height)
  for (let i = 0; i < labels.length; i++) if (labels[i] === id) pixels.data[4 * i + 3] = 255
  matte.getContext('2d').putImageData(pixels, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(matte, 0, 0)
  ctx.restore()
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, target.width, target.height)
  return target
}
