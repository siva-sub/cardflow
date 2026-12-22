import { warpPerspective } from '@quannqit/doc-scanner'
import { quadAspect, quadSize } from '../node_modules/@quannqit/doc-scanner/dist/geometry.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

const pixelCache = new WeakMap()

function pixelsOf(source) {
  if (source?.data) return source
  let pixels = pixelCache.get(source)
  if (!pixels) {
    pixels = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, source.width, source.height)
    pixelCache.set(source, pixels)
  }
  return pixels
}

function toCanvas({ data, width, height }) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  c.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0)
  return c
}

// Rectangular crop for a card that is not overlapped: the clean quad keeps
// white logos, graphics and fine print that a raw mask can punch out.
function cropQuad(source, corners, { limit = 2100, minSide = 512, upscale = 1.5 } = {}) {
  const { width, height } = quadSize(corners)
  if (!(width > 4 && height > 4)) return null
  const image = pixelsOf(source)
  const aspect = quadAspect(corners, image.width, image.height) || width / height
  const options = { maxSide: limit }
  if (minSide && Math.max(width, height) < minSide && aspect > 0.35 && aspect < 2.8) {
    options.width = Math.round(width * upscale)
    options.height = Math.round(options.width / aspect)
  }
  const flat = warpPerspective(image, corners, options)
  return toCanvas(flat)
}

// Overlapped card crop: the cleaned quad defines the frame and the card's
// visible mask removes the occluding neighbour, leaving white where covered.
function cropMasked(source, mask, card, { limit = 2100, minSide = 512, upscale = 1.5 } = {}) {
  const [q0, q1, , q3] = card.quad
  const e1x = q1.x - q0.x,
    e1y = q1.y - q0.y,
    e3x = q3.x - q0.x,
    e3y = q3.y - q0.y
  const bw = Math.hypot(e1x, e1y),
    bh = Math.hypot(e3x, e3y)
  if (bw < 4 || bh < 4) return null
  const c = e1x / bw,
    s = e1y / bw
  const angle = Math.atan2(s, c)
  const left = c * q0.x + s * q0.y,
    top = -s * q0.x + c * q0.y
  const base = Math.min(source.width / mask.width, source.height / mask.height)
  const ceiling = Math.max(1, limit / Math.max(bw, bh))
  let scale = Math.min(base, ceiling)
  if (minSide && Math.max(bw, bh) * scale > 0 && Math.max(bw, bh) * scale < minSide) {
    scale = Math.min(scale * upscale, ceiling, base * 2.5)
  }
  const target = document.createElement('canvas')
  target.width = Math.ceil(bw * scale) + 4
  target.height = Math.ceil(bh * scale) + 4
  const ctx = target.getContext('2d')
  ctx.save()
  ctx.translate(2 - left * scale, 2 - top * scale)
  ctx.scale(scale, scale)
  ctx.rotate(-angle)
  ctx.drawImage(source, 0, 0, mask.width, mask.height)
  // Matte only over the quad's work-raster bounding box.
  const xs = card.quad.map((p) => p.x),
    ys = card.quad.map((p) => p.y)
  const x0 = clamp(Math.floor(Math.min(...xs)) - 1, 0, mask.width - 1),
    x1 = clamp(Math.ceil(Math.max(...xs)) + 1, x0 + 1, mask.width),
    y0 = clamp(Math.floor(Math.min(...ys)) - 1, 0, mask.height - 1),
    y1 = clamp(Math.ceil(Math.max(...ys)) + 1, y0 + 1, mask.height)
  const mw = x1 - x0,
    mh = y1 - y0
  const matte = document.createElement('canvas')
  matte.width = mw
  matte.height = mh
  const mp = new ImageData(mw, mh)
  for (let y = 0; y < mh; y++) {
    const row = (y0 + y) * mask.width + x0
    for (let x = 0; x < mw; x++)
      if (mask.labels[row + x] === card.id) mp.data[4 * (y * mw + x) + 3] = 255
  }
  matte.getContext('2d').putImageData(mp, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(matte, x0, y0, mw, mh)
  ctx.restore()
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, target.width, target.height)
  return target
}

// Model masks sit a little outside the printed card (shadow, rounded corners,
// a sliver of the neighbour), so a plain quad crop carries a dark border strip.
// Pulling the quad in by a small amount trims that strip; the reader otherwise
// spends seconds trying extra scripts on the border lines.
function insetQuad(quad, distance) {
  const e1 = { x: quad[1].x - quad[0].x, y: quad[1].y - quad[0].y },
    e2 = { x: quad[3].x - quad[0].x, y: quad[3].y - quad[0].y }
  const w = Math.hypot(e1.x, e1.y),
    h = Math.hypot(e2.x, e2.y)
  if (!(w > 8 && h > 8)) return quad
  const u = { x: e1.x / w, y: e1.y / w },
    v = { x: e2.x / h, y: e2.y / h }
  const d = Math.min(distance, w * 0.08, h * 0.08)
  return [
    { x: quad[0].x + d * (u.x + v.x), y: quad[0].y + d * (u.y + v.y) },
    { x: quad[1].x + d * (-u.x + v.x), y: quad[1].y + d * (-u.y + v.y) },
    { x: quad[2].x + d * (-u.x - v.x), y: quad[2].y + d * (-u.y - v.y) },
    { x: quad[3].x + d * (u.x - v.x), y: quad[3].y + d * (u.y - v.y) },
  ]
}

// Crop one detected card from the full-resolution fitted source. Cards with no
// significant overlap become complete rectangular cards; covered cards keep
// only their visible pixels. Small cards are enlarged for tiny print.
export function cropDetectedCard(source, mask, card, options = {}) {
  if (!source || !mask?.labels || !card?.quad || card.quad.length !== 4) return null
  if (!card.masked) {
    // Work-raster inset trims the model's outer border before mapping to source.
    const e1 = { x: card.quad[1].x - card.quad[0].x, y: card.quad[1].y - card.quad[0].y },
      e2 = { x: card.quad[3].x - card.quad[0].x, y: card.quad[3].y - card.quad[0].y }
    const short = Math.min(Math.hypot(e1.x, e1.y), Math.hypot(e2.x, e2.y))
    const inset = card.edge ? 0 : clamp(short * 0.02, 2, 5)
    const quad = insetQuad(card.quad, inset)
    const sx = source.width / mask.width,
      sy = source.height / mask.height
    const corners = quad.map((p) => ({
      x: clamp(p.x * sx, 0, source.width - 0.5),
      y: clamp(p.y * sy, 0, source.height - 0.5),
    }))
    return cropQuad(source, corners, options)
  }
  return cropMasked(source, mask, card, options)
}
