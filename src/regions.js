// The public detectDocument keeps just one result. Use the pinned detector’s
// edge proposals here, before its single-page winner selection.
import {
  edgeQuads,
  gradients,
  refineQuad,
  sideSupport,
} from '../node_modules/@quannqit/doc-scanner/dist/edges.js'
import {
  polygonArea,
  quadSize,
  scaleQuad,
  convexHull,
  enclosingQuad,
  orderQuad,
  quadAngles,
} from '../node_modules/@quannqit/doc-scanner/dist/geometry.js'
import { downscale } from '../node_modules/@quannqit/doc-scanner/dist/image.js'
import { detectDocument, warpPerspective } from '@quannqit/doc-scanner'

// Separating axis test on true quadrilaterals, not bounding rectangles. Two
// tilted neighbours can have intersecting bounding boxes but disjoint crops.
export function overlaps(a, b) {
  for (const shape of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const p = shape[i],
        q = shape[(i + 1) % 4]
      const dot = (v) => (p.y - q.y) * v.x + (q.x - p.x) * v.y
      const x = a.map(dot),
        y = b.map(dot)
      if (Math.max(...x) <= Math.min(...y) || Math.max(...y) <= Math.min(...x)) return false
    }
  }
  return true
}

export function gridQuads({ width, height }, { rows, cols }) {
  const dx = width / cols,
    dy = height / rows
  return Array.from({ length: rows * cols }, (_, i) => {
    const x = (i % cols) * dx,
      y = Math.floor(i / cols) * dy
    return [
      { x, y },
      { x: x + dx, y },
      { x: x + dx, y: y + dy },
      { x, y: y + dy },
    ]
  })
}

function plausible(q, w, h) {
  const { width, height } = quadSize(q)
  const aspect = Math.max(width, height) / Math.min(width, height)
  return (
    aspect >= 1.2 &&
    aspect < 2.35 &&
    q.every((p) => p.x > 1 && p.y > 1 && p.x < w - 1 && p.y < h - 1)
  )
}

// Find uninterrupted areas of card stock even when a page underneath has
// stronger exterior edges than the cards. The convex hull spans printed ink.
function paperQuads({ width: w, height: h, data }) {
  const size = w * h,
    flat = new Uint8Array(size),
    luma = new Uint8Array(size)
  for (let i = 0; i < size; i++)
    luma[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) >> 2
  const stack = new Int32Array(size),
    result = []
  for (const threshold of [7, 17]) {
    for (let i = w + 1; i < size - w - 1; i++) {
      flat[i] =
        Math.abs(luma[i - 1] - luma[i + 1]) + Math.abs(luma[i - w] - luma[i + w]) < threshold
          ? 1
          : 0
    }
    let n = 0
    function visit(i) {
      if (flat[i]) {
        flat[i] = 0
        stack[n++] = i
      }
    }
    for (let start = w; start < size - w; start++) {
      if (!flat[start]) continue
      visit(start)
      let head = 0
      while (head < n) {
        const p = stack[head++]
        visit(p - w)
        visit(p + w)
        if (p % w) visit(p - 1)
        if (p % w < w - 1) visit(p + 1)
      }
      const count = n
      n = 0
      if (count < size * 0.019) continue
      const right = new Int32Array(h).fill(-1),
        left = new Int32Array(h).fill(w)
      for (let i = 0; i < count; i++) {
        const x = stack[i] % w,
          y = Math.floor(stack[i] / w)
        left[y] = Math.min(left[y], x)
        right[y] = Math.max(right[y], x)
      }
      const points = []
      for (let y = 0; y < h; y++)
        if (right[y] >= 0) points.push({ x: left[y], y }, { x: right[y], y })
      const hull = enclosingQuad(convexHull(points))
      if (!hull) continue
      const q = orderQuad(hull),
        area = Math.abs(polygonArea(q))
      if (
        !plausible(q, w, h) ||
        area < size * 0.036 ||
        count < area * 0.48 ||
        quadAngles(q).some((a) => a < 55 || a > 125)
      )
        continue
      result.push(q)
    }
  }
  return result
}

// A large standalone QR can produce false rectangles within its own modules.
// Replace them only when a dominant code overlaps all the smaller candidates.
export function preferCode(image, papers, codes) {
  if (!papers.length) return codes
  if (codes.length !== 1 || Math.abs(polygonArea(codes[0])) < image.width * image.height * 0.28)
    return papers
  const code = codes[0]
  return papers.every(
    (q) => Math.abs(polygonArea(q)) < Math.abs(polygonArea(code)) && overlaps(q, code),
  )
    ? codes
    : papers
}

// Long, evenly filled text rows are characteristic of a sheet, not a name card.
export function densePage(image, q) {
  const w = 240,
    h = 168
  const { data } = warpPerspective(image, q, { width: w, height: h })
  let broad = 0,
    bands = 0,
    active = false
  for (let y = 3; y < h - 3; y++) {
    let bins = 0
    for (let x = 0; x < 12; x++) {
      let changes = 0
      for (let j = 1; j < 20; j++) {
        const i = (y * w + x * 20 + j) * 4 + 1
        if (Math.abs(data[i] - data[i - 4]) > 15) changes++
      }
      if (changes >= 3) bins++
    }
    if (bins >= 7) {
      broad++
      if (!active) bands++
    }
    active = bins >= 7
  }
  return bands >= 10 || broad > 56
}

export function locate(image, layout, live = false) {
  if (layout) return gridQuads(image, layout)
  const { image: small, scale } = downscale(image, live ? 390 : 680)
  const g = gradients(small),
    scored = []
  for (const q of paperQuads(small)) {
    const { sides } = sideSupport(g, q, { full: 22, coarse: true })
    if (Math.min(...sides) > 0.18 && sides.reduce((a, b) => a + b, 0) > 2.2) {
      scored.push({ q, score: 0.86, area: Math.abs(polygonArea(q)) / (g.w * g.h) })
    }
  }
  for (const q of edgeQuads(g, 0.034, 96)) {
    if (!plausible(q, g.w, g.h)) continue
    const { sides, ends, beyond } = sideSupport(g, q)
    const mean = sides.reduce((a, b) => a + b, 0) / 4
    const min = Math.min(...sides)
    if (mean < 0.55 || min < 0.23) continue
    // Penalize edges that continue through corners: these tend to join two cards.
    const stops = ends.reduce((a, e, i) => a + e * (1 - 0.68 * beyond[i]), 0) / 8
    if (stops < 0.35) continue
    const area = Math.abs(polygonArea(q)) / (g.w * g.h)
    const aspect = quadSize(q).width / quadSize(q).height
    const score = (mean * min * stops) / (1 + Math.abs(Math.max(aspect, 1 / aspect) - 1.72))
    scored.push({ q, score, area })
  }
  const selected = []
  for (const { q, score, area } of scored.sort((a, b) => b.score - a.score)) {
    if (score < 0.1 || selected.some((p) => overlaps(p, q))) continue
    if (scored.some((c) => c.area < area * 0.55 && c.score >= 0.35 && overlaps(q, c.q))) continue
    if (densePage(small, q)) continue
    const refined = refineQuad(g, q, 3)
    if (plausible(refined, g.w, g.h) && !selected.some((p) => overlaps(p, refined)))
      selected.push(refined)
    if (selected.length === 12) break
  }
  if (selected.length >= 2) return selected.map((q) => scaleQuad(q, 1 / scale))
  if (selected.length === 1 && Math.abs(polygonArea(selected[0])) > g.w * g.h * 0.065) {
    return [scaleQuad(selected[0], 1 / scale)]
  }
  const fallback = detectDocument(small, { workSize: 360, minArea: live ? 0.115 : 0.23 })
  return fallback &&
    fallback.confidence >= (live ? 0.55 : 0.7) &&
    plausible(fallback.corners, g.w, g.h) &&
    !densePage(small, fallback.corners)
    ? [scaleQuad(fallback.corners, 1 / scale)]
    : []
}
