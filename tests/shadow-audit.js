// Run with node tests/shadow-audit.js. Each desk has one control and four paired casts.
import sharp from 'sharp'
import { locate } from '../src/regions.js'
import { deskScenes } from './desk-audit.js'
import { scoreFrame } from './seg-metrics.js'

// --alternate checks a second set of cast positions on the same desks.
let seed = process.argv.includes('--alternate') ? 0x571b9323 : 0x39be7c15
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 2 ** 32
}

const center = (q, axis) => q.reduce((sum, p) => sum + p[axis], 0) / q.length

// Label single-card stock from a small patch of the control, never the shadowed image.
function group({ truth, width }, rgb) {
  if (!truth.length) return 'empty'
  if (truth.length > 1) return 'multiple'
  const x = Math.round(center(truth[0], 'x')),
    y = Math.round(center(truth[0], 'y'))
  let green = 0
  for (let dy = -12; dy <= 12; dy++)
    for (let dx = -12; dx <= 12; dx++) green += rgb[3 * ((y + dy) * width + x + dx) + 1]
  return green < 128 * 25 * 25 ? 'dark' : 'light'
}

// Keep geometry and tint fixed when changing the penumbra. A long edge crosses
// one card near its center; on empty desks place the phone silhouette in view.
function casts({ width, height, truth }, rgb, phone) {
  const q = truth[Math.floor(random() * truth.length)]
  const cx = q ? center(q, 'x') : width / 2,
    cy = q ? center(q, 'y') : height / 2
  const angle = phone ? random() - 0.5 : (0.4 + random() * 0.75) * (random() < 0.5 ? -1 : 1)
  const side = random() < 0.5 ? -1 : 1,
    c = (side * Math.cos(angle)) / width,
    s = (side * Math.sin(angle)) / width
  const offset = (random() - 0.5) * 0.1,
    along = (random() - 0.5) * (q ? 0.54 : 0.2),
    half = 0.14 + random() * 0.07,
    radius = 0.025
  const depth = 0.62 + random() * 0.14,
    tint = (0.025 + random() * 0.045) * (random() < 0.5 ? -1 : 1)
  const soft = Buffer.allocUnsafe(rgb.length),
    hard = Buffer.allocUnsafe(rgb.length),
    wide = 0.085 + random() * 0.08,
    narrow = 0.003 + random() * 0.004

  function shade(out, i, distance) {
    const t = Math.min(1, Math.max(0, 0.5 + distance))
    const coverage = t * t * (3 - 2 * t)
    for (let k = 0; k < 3; k++) {
      const gain = 1 - coverage * (depth + (1 - k) * tint)
      out[i + k] = Math.round(rgb[i + k] * gain)
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x - cx) * c + (y - cy) * s + offset
      let d = u
      if (phone) {
        // Signed distance inside a rotated rounded rectangle, in frame widths.
        const v = (y - cy) * c - (x - cx) * s + along
        const dx = Math.abs(u - (q ? half : 0)) - half + radius,
          dy = Math.abs(v) - 2 * half + radius
        d = radius - Math.hypot(Math.max(0, dx), Math.max(0, dy)) - Math.min(0, Math.max(dx, dy))
      }
      const i = 3 * (y * width + x)
      shade(soft, i, d / wide)
      shade(hard, i, d / narrow)
    }
  }
  return phone
    ? { 'soft phone': soft, 'hard phone': hard }
    : { 'soft diagonal': soft, 'hard diagonal': hard }
}

async function exact(frame, rgb, live) {
  const { width, height } = frame
  const input = sharp(rgb, { raw: { width, height, channels: 3 } })
  if (live) input.resize({ width: 550, height: 550, fit: 'inside', withoutEnlargement: true })
  const { info, data } = await input.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const quads = locate({ ...info, data }, null, live).map((q) =>
    q.map((p) => ({ x: (p.x * width) / info.width, y: (p.y * height) / info.height })),
  )
  return scoreFrame(frame, quads).edges.exact
}

const rows = {}
for (const frame of await deskScenes()) {
  // Decode once so both sides of a pair have the same noise, JPEG artifacts and resizing.
  const rgb = await sharp(frame.bytes).removeAlpha().raw().toBuffer()
  const stock = group(frame, rgb)
  const variants = { ...casts(frame, rgb, false), ...casts(frame, rgb, true) }
  for (const live of [false, true]) {
    const mode = live ? 'camera' : 'photo'
    const clean = await exact(frame, rgb, live)
    for (const [name, pixels] of Object.entries(variants)) {
      const shadow = await exact(frame, pixels, live)
      for (const key of [name, stock, 'all']) {
        const row = (rows[`${mode} ${key}`] ??= {
          pairs: 0,
          clean: 0,
          shadow: 0,
          lost: 0,
          gained: 0,
        })
        row.pairs++
        row.clean += +clean
        row.shadow += +shadow
        row.lost += +(clean && !shadow)
        row.gained += +(!clean && shadow)
      }
    }
  }
}
console.log('Exact frames per pair. Stock, multiple, empty and all pool four casts per control.')
console.table(Object.fromEntries(Object.entries(rows).sort()))
