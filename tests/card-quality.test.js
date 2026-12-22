// Pure tests for the cluster false-positive screen: feature extraction,
// conservative drop rules, optional verifier gating and debug output. All
// scenes here are synthetic; no real photos or card data are used.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  QUALITY,
  clusterFeatures,
  debugDecision,
  dropReason,
  featureMaps,
  filterClusters,
  qualityScore,
} from '../src/card-quality.js'
import model from '../models/card-quality.json' with { type: 'json' }

function image(w, h, pixel) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y)
      const i = (y * w + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = 255
    }
  return { width: w, height: h, data }
}

function mask(x, y, w, h) {
  return { x, y, w, h, data: new Uint8Array(w * h).fill(1) }
}

function cluster(overrides = {}) {
  const score = overrides.score ?? 0.8
  return {
    score,
    edgeOnly: false,
    members: [{ score, viewId: 'full', prep: 'plain', edge: false }],
    ...overrides,
  }
}

const dark = () => [18, 18, 20]
const bright = () => [238, 236, 230]
const paper = (x, y) => ((x * 7 + y * 13) % 11 < 3 ? [30, 30, 30] : [232, 230, 224])
const mapsFor = (img) => featureMaps(img)

test('features describe size, shape, border contact and appearance', () => {
  const img = image(120, 100, (x, y) => (x < 50 && y < 40 ? dark() : bright()))
  const m = mask(0, 0, 50, 40)
  const f = clusterFeatures(mapsFor(img), img, m, cluster({ score: 0.62 }), QUALITY)
  assert.equal(f.area_frac, (50 * 40) / (120 * 100))
  assert.equal(f.fill, 1)
  assert.ok(Math.abs(f.aspect - 1.25) < 1e-6)
  assert.ok(f.solidity > 0.99)
  assert.equal(f.border, 2)
  assert.equal(f.edge_margin, 0)
  assert.equal(f.dark60, 1)
  assert.ok(f.luma_mean < 30)
  assert.ok(f.edge25 < 0.1, 'interior is flat; only the mask border carries gradient')
  assert.ok(f.ring_luma > 200, 'ring around the dark patch is the bright desk')
  assert.ok(f.luma_diff > 150)
  assert.equal(f.score, 0.62)
  assert.equal(f.n_members, 1)
})

test('textured bright card has edges and keeps its score; hole lowers solidity', () => {
  const img = image(160, 120, paper)
  const m = mask(20, 20, 100, 60)
  const f = clusterFeatures(mapsFor(img), img, m, cluster({ score: 0.91 }), QUALITY)
  assert.ok(f.edge25 > 0.05, 'printed card edges are detected')
  assert.equal(f.border, 0)
  assert.ok(f.fill > 0.9)
  // A mask with an interior hole has lower fill and solidity.
  const holed = { x: 20, y: 20, w: 100, h: 60, data: new Uint8Array(100 * 60).fill(1) }
  for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++) holed.data[y * 100 + x] = 0
  const g = clusterFeatures(mapsFor(img), img, holed, cluster({ score: 0.8 }), QUALITY)
  assert.ok(g.fill < 0.94)
  assert.ok(g.solidity < f.solidity)
})

test('empty masks produce no features', () => {
  const img = image(40, 40, bright)
  const empty = { x: 5, y: 5, w: 10, h: 10, data: new Uint8Array(100) }
  assert.equal(clusterFeatures(mapsFor(img), img, empty, cluster(), QUALITY), null)
})

test('clothing rule drops dark uniform low-edge clusters and keeps dark cards', () => {
  const cloth = { dark60: 0.94, edge25: 0.15, score: 0.79, fill: 0.87, area_frac: 0.08, aspect: 1.2, solidity: 0.99, border: 1, ring_luma: 90 }
  assert.equal(dropReason({ ...cloth, edgeOnly: false }), 'clothing')
  // A dark card scores high, or carries visible print edges, or is less dark.
  assert.equal(dropReason({ ...cloth, edgeOnly: false, score: 0.93 }), null)
  assert.equal(dropReason({ ...cloth, edgeOnly: false, edge25: 0.3 }), null)
  assert.equal(dropReason({ ...cloth, edgeOnly: false, dark60: 0.7 }), null)
  // Edge fallback rectangles are never screened by appearance rules.
  assert.equal(dropReason({ ...cloth, edgeOnly: true }), null)
})

test('stack rule drops a wide filled edge-on strip and keeps clipped cards', () => {
  const stack = { dark60: 0.04, edge25: 0.3, score: 0.7, fill: 0.98, area_frac: 0.055, aspect: 2.21, solidity: 0.99, border: 1, ring_luma: 190 }
  assert.equal(dropReason({ ...stack, edgeOnly: false }), 'stack')
  // Small clipped cards (area below 3%) are kept even with the same aspect.
  assert.equal(dropReason({ ...stack, edgeOnly: false, area_frac: 0.015, score: 0.45, aspect: 2.35, edge25: 0.36, fill: 0.82 }), null)
  // A high-score wide card is kept.
  assert.equal(dropReason({ ...stack, edgeOnly: false, score: 0.93 }), null)
  // Not solid or not filled: shape evidence is missing.
  assert.equal(dropReason({ ...stack, edgeOnly: false, fill: 0.7, solidity: 1, area_frac: 0.05 }), null)
  assert.equal(dropReason({ ...stack, edgeOnly: false, fill: 1, solidity: 0.9, area_frac: 0.05 }), null)
  // Not touching the frame edge.
  assert.equal(dropReason({ ...stack, edgeOnly: false, border: 0 }), null)
})

test('fragment, tiny-border and patterned rules are specific', () => {
  const fragment = { dark60: 0, edge25: 0.18, score: 0.39, fill: 0.26, area_frac: 0.01, aspect: 1.45, solidity: 0.31, border: 0, ring_luma: 200 }
  assert.equal(dropReason({ ...fragment, edgeOnly: false }), 'fragment')
  // A solid small clipped card with the same area is not a fragment.
  assert.equal(dropReason({ ...fragment, edgeOnly: false, fill: 0.82, score: 0.45, solidity: 0.95 }), null)

  const tiny = { dark60: 0.19, edge25: 0.43, score: 0.66, fill: 0.64, area_frac: 0.013, aspect: 1.35, solidity: 0.74, border: 1, ring_luma: 190 }
  assert.equal(dropReason({ ...tiny, edgeOnly: false }), 'tiny-border')
  // A small low-fill real card with a strong score or away from the border stays.
  assert.equal(dropReason({ ...tiny, edgeOnly: false, score: 0.89 }), null)
  assert.equal(dropReason({ ...tiny, edgeOnly: false, border: 0 }), null)
  assert.equal(dropReason({ ...tiny, edgeOnly: false, solidity: 0.97 }), null)

  const patterned = { dark60: 0.18, edge25: 0.55, score: 0.48, fill: 0.57, area_frac: 0.031, aspect: 1.8, solidity: 0.58, border: 1, ring_luma: 34 }
  assert.equal(dropReason({ ...patterned, edgeOnly: false }), 'patterned')
  // Same patch surrounded by a bright desk (no dark ring) is kept.
  assert.equal(dropReason({ ...patterned, edgeOnly: false, ring_luma: 150 }), null)
  assert.equal(dropReason({ ...patterned, edgeOnly: false, fill: 0.8 }), null)
})

test('unconfirmed single-view fragments are gated on multi-view busy scans', () => {
  const weak = { dark60: 0, edge25: 0.25, score: 0.4, fill: 0.8, area_frac: 0.011, aspect: 1.36, solidity: 0.9, border: 0, ring_luma: 200, n_members: 1 }
  assert.equal(dropReason({ ...weak, edgeOnly: false }, { views: 2, clusters: 5 }), 'unconfirmed')
  // Live runs one view: a single-view weak cluster is not evidence of a fragment.
  assert.equal(dropReason({ ...weak, edgeOnly: false }, { views: 1, clusters: 5 }), null)
  // Low-count scenes (a low-contrast fallback card) are never dropped by it.
  assert.equal(dropReason({ ...weak, edgeOnly: false }, { views: 2, clusters: 2 }), null)
  // A cluster confirmed by two views is kept even at weak score.
  assert.equal(dropReason({ ...weak, edgeOnly: false, n_members: 2 }, { views: 2, clusters: 5 }), null)
  assert.equal(dropReason({ ...weak, edgeOnly: false, score: 0.6 }, { views: 2, clusters: 5 }), null)
})

test('filterClusters screens an image end to end and reports decisions', () => {
  // Bright desk with a dark clothing-like corner, a wide edge-on strip and a
  // clean card region; masks are aligned to those regions.
  const W = 200,
    H = 160
  const img = image(W, H, (x, y) => {
    if (x < 55 && y < 45) return dark() // clothing corner
    if (x < 70 && y >= 100 && y < 120) return [150, 150, 150] // plain stack strip
    if (x >= 90 && x < 170 && y >= 30 && y < 90) return paper(x, y) // card
    return bright()
  })
  const clusters = [
    cluster({ score: 0.72, mask: mask(0, 0, 55, 45) }),
    cluster({ score: 0.7, mask: mask(0, 100, 70, 20) }),
    cluster({ score: 0.92, mask: mask(90, 30, 80, 60) }),
  ]
  const out = filterClusters(img, clusters, { views: 2, clusters: 3 })
  assert.equal(out.clusters.length, 1)
  assert.equal(out.clusters[0].score, 0.92)
  assert.deepEqual(
    out.dropped.map((d) => d.reason),
    ['clothing', 'stack'],
  )
  assert.equal(out.decisions.length, 3)
  assert.equal(out.decisions[2].keep, true)
  const dbg = debugDecision(out.decisions[0], 0)
  assert.equal(dbg.keep, false)
  assert.equal(dbg.reason, 'clothing')
  assert.ok(dbg.area > 0 && dbg.edge25 >= 0)
  // Disabling keeps everything and reports no decisions.
  const off = filterClusters(img, clusters, { views: 2, clusters: 3 }, { ...QUALITY, enabled: false })
  assert.equal(off.clusters.length, 3)
  assert.equal(off.decisions.length, 0)
})

test('learned verifier is off by default, scored for debug, and optional at high precision', () => {
  assert.equal(QUALITY.model.threshold, 1)
  assert.equal(model.default_enabled, false)
  const img = image(120, 100, paper)
  const clusters = [cluster({ score: 0.9, mask: mask(20, 20, 80, 50) })]
  const base = filterClusters(img, clusters, { views: 2, clusters: 1 })
  assert.equal(base.decisions[0].p >= 0 && base.decisions[0].p <= 1, true)
  assert.equal(base.dropped.length, 0, 'rules only by default')
  // A feature vector far along the verifier weights scores ~1; enabling the
  // optional threshold then drops it with reason "model".
  const extreme = {}
  for (let i = 0; i < model.feats.length; i++) extreme[model.feats[i]] = model.mu[i] + 4 * model.sd[i] * Math.sign(model.w[i] || 1)
  assert.ok(qualityScore(extreme, model) > 0.99)
  const opts = { ...QUALITY, model: { threshold: 0.99 } }
  const out = filterClusters(img, clusters, { views: 2, clusters: 1 }, opts)
  // The synthetic paper card may not reach p >= 0.99, so assert the gating
  // contract instead: model only drops at/above the configured threshold.
  for (const d of out.decisions) assert.equal(d.reason === 'model', d.p >= 0.99)
  if (out.dropped.some((d) => d.reason === 'model')) assert.equal(out.clusters.length, 0)
})

test('features are deterministic and bounded for a uniform image', () => {
  const img = image(80, 60, bright)
  const maps = mapsFor(img)
  const m = mask(10, 10, 40, 30)
  const a = clusterFeatures(maps, img, m, cluster(), QUALITY)
  const b = clusterFeatures(maps, img, m, cluster(), QUALITY)
  assert.deepEqual(a, b)
  assert.equal(a.dark60, 0)
  assert.equal(a.edge25, 0)
  assert.ok(a.luma_std < 1)
  assert.equal(a.ring_luma, a.luma_mean)
  assert.equal(a.luma_diff, 0)
})
