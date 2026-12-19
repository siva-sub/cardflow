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
import { cropScore } from './crop-score.js'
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

function plausible(q, w, h, margin = 1) {
  const { width, height } = quadSize(q)
  const aspect = Math.max(width, height) / Math.min(width, height)
  return (
    aspect >= 1.2 &&
    aspect < 2.35 &&
    q.every((p) => p.x > margin && p.y > margin && p.x < w - margin && p.y < h - margin)
  )
}

// A sharp shadow can cut a sheet into two connected regions. Only propose
// a union when both regions are nearby and jointly fill a card-shaped hull.
// The normal border and print checks still run against the original pixels.
function joinStock(pieces, hull, count, w, h, joined) {
  // Limit work on patterned surfaces with many small regions.
  if (hull.length < 3 || count > w * h * 0.23 || pieces.length >= 96 || joined.length >= 96) return
  const xs = hull.map((p) => p.x),
    ys = hull.map((p) => p.y)
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys)
  if (left <= 1 || right >= w - 2 || top <= 1 || bottom >= h - 2) return
  const gap = Math.max(6, 0.016 * Math.max(w, h))
  for (const b of pieces) {
    if (
      left > b.right + gap ||
      b.left > right + gap ||
      top > b.bottom + gap ||
      b.top > bottom + gap
    )
      continue
    const boundary = enclosingQuad(convexHull([...hull, ...b.hull]))
    if (!boundary) continue
    const q = orderQuad(boundary),
      area = Math.abs(polygonArea(q))
    if (area < w * h * 0.024 || area > w * h * 0.25 || count + b.count < area * 0.46) continue
    if (plausible(q, w, h) && quadAngles(q).every((a) => a >= 66 && a <= 114)) joined.push(q)
  }
  pieces.push({ left, right, top, bottom, count, hull })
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
    stock = [],
    joined = []
  // Flat stock can stop at a printed stripe. Also trace connected outline
  // pixels, including chromatic edges between colors with similar luminance.
  for (const threshold of [7, 17, 26, 62]) {
    const edge = threshold > 17
    for (let i = w + 1; i < size - w - 1; i++) {
      // The first and last columns have no two-sided horizontal sample.
      if (i % w === 0 || i % w === w - 1) continue
      const change = Math.abs(luma[i - 1] - luma[i + 1]) + Math.abs(luma[i - w] - luma[i + w])
      if (!edge) flat[i] = +(change < threshold)
      else {
        const j = i * 4
        const d = (n) =>
          Math.abs(data[j + n - 4] - data[j + n + 4]) +
          Math.abs(data[j + n - 4 * w] - data[j + n + 4 * w])
        flat[i] = +(Math.max(change, d(0), d(2)) >= threshold)
      }
    }
    const pieces = []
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
        if (edge) {
          visit(p + w + 1)
          visit(p - w - 1)
          visit(p + w - 1)
          visit(p - w + 1)
        }
        visit(p - 1)
        visit(p + 1)
      }
      const count = n
      n = 0
      if (count < (edge ? Math.sqrt(size) * 0.55 : size * 0.003)) continue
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
      const outline = convexHull(points)
      if (!edge) joinStock(pieces, outline, count, w, h, joined)
      if (!edge && count < size * 0.01) continue
      const hull = enclosingQuad(outline)
      if (!hull) continue
      const q = orderQuad(hull),
        area = Math.abs(polygonArea(q))
      if (
        !plausible(q, w, h, -2) ||
        area < size * 0.021 ||
        (!edge && count < area * 0.44) ||
        quadAngles(q).some((a) => a < 55 || a > 125)
      )
        continue
      stock.push(q)
    }
  }
  return { stock, joined }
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

// A short side of a nearby object can line up with a card corner. Check
// the four refined edges against the image, not just their extrapolated lines.
function choose(small, g, scored) {
  const candidates = []
  for (const { q, score, area, clipped, joined } of scored.sort((a, b) => b.score - a.score)) {
    if (score < 0.1) break
    // Hough proposals for the same border often differ by only a pixel.
    if (candidates.some((v) => q.every((p, i) => Math.hypot(p.x - v.q[i].x, p.y - v.q[i].y) < 4)))
      continue
    const corners = clipped ? q : refineQuad(g, q, 3)
    if (!clipped && !plausible(corners, g.w, g.h)) continue
    const { width, height } = quadSize(corners)
    const ratio = Math.max(width, height) / Math.min(width, height)
    const { sides, ends, beyond } = sideSupport(g, corners, { full: 24 })
    const min = Math.min(...sides)
    const mean = sides.reduce((a, b) => a + b) / 4
    const worstEnd = Math.min(...ends)
    const extension = Math.max(...beyond)
    // A rectangle bridging two objects usually has a pair of interrupted
    // sides or a T junction instead of an actual corner.
    if (sides.filter((s) => s < 0.52).length >= 2 && worstEnd < 0.24 && extension > 0.45) continue
    if (joined && (min < 0.27 || mean < 0.67 || ratio < 1.47 || ratio > 2.07)) continue
    // A long shadow may itself describe a convincing rectangle on the desk.
    // When corners are incomplete or the shape is unusual, require print.
    if (area < 0.42 && min < 0.38 && worstEnd < 0.1 && ratio > 1.95) continue
    const likelihood = cropScore(small, corners)
    if (
      area < 0.42 &&
      ((ratio > 1.96 && likelihood < 0.6) || (extension > 0.9 && likelihood < 0.34))
    )
      continue
    if (clipped && (likelihood < 0.35 || mean < 0.6)) continue
    if (area < 0.25) {
      if (ratio < 1.44 || ratio > 2.17 || likelihood < 0.1) continue
      if (area < 0.028 && (likelihood < 0.92 || ratio < 1.51 || ratio > 1.95)) continue
      if (min < 0.09 || mean < 0.4 || (extension > 0.83 && worstEnd < 0.3)) continue
      if (mean < 0.6 && likelihood < 0.65) continue
    }
    const landscape = width >= height ? corners : [...corners.slice(1), corners[0]]
    if (densePage(small, landscape) && !(area < 0.19 && min > 0.72 && likelihood > 0.45)) continue
    const rank =
      ((0.2 + score * 0.3 + mean * 0.3 + min * 0.2) * (0.8 + 0.2 * likelihood)) /
      (1 + Math.abs(ratio - 1.75) * 2)
    candidates.push({ q: corners, rank, area })
  }
  const keep = []
  for (const { q, area } of candidates.sort((a, b) => b.rank - a.rank)) {
    if (keep.some((p) => overlaps(p, q))) continue
    // Prefer two separate cards to the outline of the page below them.
    if (candidates.some((c) => c.area < area * 0.55 && c.rank > 0.52 && overlaps(q, c.q))) continue
    keep.push(q)
    if (keep.length === 12) break
  }
  return keep
}

export function locate(image, layout, live = false) {
  if (layout) return gridQuads(image, layout)
  const { image: small, scale } = downscale(image, live ? 390 : 680)
  const g = gradients(small),
    scored = []
  const { stock, joined } = paperQuads(small)
  for (const q of joined) {
    const { sides } = sideSupport(g, q, { full: 22, coarse: true })
    if (Math.min(...sides) > 0.2 && sides.reduce((x, y) => x + y, 0) > 2.5)
      scored.push({ q, area: Math.abs(polygonArea(q)) / (g.w * g.h), score: 0.62, joined: true })
  }
  for (const q of stock) {
    // A tightly framed card can end exactly at the image edge. Do not
    // extend tiny border fragments or use the entire background as stock.
    const clipped = !plausible(q, g.w, g.h)
    if (clipped) {
      const fraction = Math.abs(polygonArea(q)) / (g.w * g.h)
      if (fraction < 0.16 || fraction > 0.68) continue
      for (const p of q) {
        p.x = Math.max(0, Math.min(g.w - 1, p.x))
        p.y = Math.max(0, Math.min(g.h - 1, p.y))
      }
    }
    const { sides } = sideSupport(g, q, { full: 22, coarse: true })
    if (Math.min(...sides) > 0.1 && sides.reduce((a, b) => a + b, 0) > 1.62) {
      scored.push({ q, clipped, score: 0.86, area: Math.abs(polygonArea(q)) / (g.w * g.h) })
    }
  }
  for (const q of edgeQuads(g, 0.028, 96)) {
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
  let selected = choose(small, g, scored)
  if (!selected.length) {
    const fallback = detectDocument(small, { workSize: 360, minArea: live ? 0.115 : 0.23 })
    if (
      fallback &&
      fallback.confidence >= (live ? 0.55 : 0.7) &&
      plausible(fallback.corners, g.w, g.h)
    ) {
      const q = fallback.corners
      const area = Math.abs(polygonArea(q)) / (g.w * g.h)
      selected = choose(small, g, [{ q, area, score: fallback.confidence }])
    }
  }
  return selected.map((q) => scaleQuad(q, 1 / scale))
}
