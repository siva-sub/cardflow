// Crop-level visual duplicate matching (src/crop-match.js).
// Synthetic fictional cards only; no real card images or contact data.
// Run: node --test tests/crop-match.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {
  CROP_MATCH,
  MATCH_TIERS,
  classifyMatch,
  cropSignature,
  findCropMatch,
  matchSignatures,
} from '../src/crop-match.js'

const W = 900,
  H = 520
function cardSvg({ name, role, company, email, phone, band, accent, layout = 'band' }) {
  const initials = name.split(' ').map((s) => s[0]).join('')
  const header = layout === 'band' ? `<rect width="100%" height="170" fill="${band}"/>` : ''
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="#fbfaf6"/>
  ${header}
  <rect x="48" y="48" width="86" height="86" rx="14" fill="${accent}"/>
  <text x="91" y="106" text-anchor="middle" fill="#fff" font-family="DejaVu Sans,sans-serif" font-size="46" font-weight="bold">${initials}</text>
  <g fill="${layout === 'band' ? '#ffffff' : '#182238'}" font-family="DejaVu Sans,sans-serif"><text x="164" y="116" font-size="54" font-weight="bold">${name}</text><text x="164" y="156" font-size="30">${role}</text></g>
  <g fill="#182238" font-family="DejaVu Sans,sans-serif">
    <text x="64" y="270" font-size="40" font-weight="bold">${company}</text>
    <text x="64" y="340" font-size="30">${email}</text>
    <text x="64" y="395" font-size="30">${phone}</text>
    <text x="64" y="455" font-size="24">${company} · ${email}</text>
  </g>
  <rect x="${W - 150}" y="${H - 148}" width="86" height="86" rx="10" fill="${band}" opacity="0.85"/>
</svg>`
}
// Two colleagues on the same shared template: same layout, logo, colours and
// company; different name, role, email and phone. This is the false-match risk.
const CARDS = {
  maya: { name: 'Maya Chen', role: 'Creative Director', company: 'Northline Studio', email: 'maya@northline.example', phone: '+1 415 555 0126', band: '#b3261e', accent: '#8e1c16' },
  alex: { name: 'Alex Lee', role: 'Software Engineer', company: 'Northline Studio', email: 'alex@northline.example', phone: '+44 20 7946 0123', band: '#b3261e', accent: '#8e1c16' },
  sam: { name: 'Sam Rivera', role: 'Operations Lead', company: 'Harbor Works', email: 'sam@harbor.example', phone: '+61 2 5550 0144', band: '#2e7d32', accent: '#1b5e20', layout: 'plain' },
}
async function render(key, { angle = 0, width = 640, x = 150, y = 130, canvas = [1000, 720] } = {}) {
  const png = await sharp(Buffer.from(cardSvg(CARDS[key]))).png().toBuffer()
  let img = sharp(png).resize(width)
  if (angle) img = img.rotate(angle, { background: { r: 250, g: 249, b: 245, alpha: 1 } })
  const buf = await (await img).png().toBuffer()
  const out = await sharp({ create: { width: canvas[0], height: canvas[1], channels: 3, background: '#c9c2b6' } })
    .composite([{ input: buf, left: x, top: y }])
    .png()
    .toBuffer()
  const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}
const clean = async (key, view) => {
  const v = view || {}
  return render(key, { ...v })
}
const sigOf = async (key, view) => cropSignature(await clean(key, view))

test('signature is deterministic and survives an IndexedDB-style structured clone', async () => {
  const view = { angle: 12, width: 600 }
  const a = await sigOf('maya', view)
  const b = await sigOf('maya', view)
  assert.ok(a && b && a.n > 8 && a.desc.length === a.n * 8)
  assert.deepEqual([...a.desc], [...b.desc], 'same pixels give the same descriptors')
  const clone = structuredClone(a) // IndexedDB stores structured clones, not JSON
  assert.ok(clone.desc instanceof Uint32Array && clone.gray instanceof Uint8Array)
  const live = await sigOf('maya', { angle: 16, width: 590 })
  assert.equal(matchSignatures(a, live).match, matchSignatures(clone, live).match, 'reloaded signature matches the same way')
  assert.ok(matchSignatures(clone, live).ncc > 0.6)
})

test('the same card at a different angle, scale and crop matches HIGH', async () => {
  const full = await sigOf('maya')
  const rot = await sigOf('maya', { angle: 16, width: 600, x: 160, y: 110 })
  const rot2 = await sigOf('maya', { angle: -22, width: 660, x: 120, y: 160 })
  for (const [a, b] of [[full, rot], [full, rot2], [rot, rot2]]) {
    const r = matchSignatures(a, b)
    assert.equal(r.match, true, 'same card should match')
    assert.equal(classifyMatch(r), 'high', `same card should reach HIGH (ncc=${r.ncc.toFixed(2)} inl=${r.inliers})`)
    assert.ok(r.ncc >= MATCH_TIERS.high.minNcc && r.inliers >= MATCH_TIERS.high.minInliers)
    assert.ok(r.overlap >= MATCH_TIERS.high.minOverlap)
  }
})

test('a different card with a different layout does not match', async () => {
  const maya = await sigOf('maya')
  const sam = await sigOf('sam')
  const r = matchSignatures(maya, sam)
  assert.equal(r.match, false)
  assert.equal(classifyMatch(r), 'none')
})

test('same-template colleagues are similar: visual matching alone must not auto-fold them', async () => {
  // Known limitation, documented on purpose: two different people on the same
  // template score high on whole-card correlation and ORB inliers because the
  // layout, logo and company lines dominate. That is why the application
  // policy is mark-only (no fold, no field copy, no OCR skip); a wrong mark is
  // recoverable with "Keep as separate scan". If this assertion ever starts
  // failing in the other direction, revisit the policy, not just the test.
  const maya = await sigOf('maya')
  const alex = await sigOf('alex')
  const r = matchSignatures(maya, alex)
  assert.equal(r.match, true, 'template cards remain visually similar')
  assert.notEqual(r.inliers, 0)
  assert.equal(classifyMatch(r), 'high', 'template pair can reach HIGH, so HIGH must stay mark-only')
  // The two cards differ in name, email, phone and role; the tile-wise NCC is
  // reported so callers can show a lower confidence if they want.
  assert.ok(r.tileMean > 0.5 && r.tileGood >= 0.5)
})

test('findCropMatch returns best, second and margin across distinct candidates', async () => {
  const existing = [
    await sigOf('maya', { angle: 8, width: 620 }), // index 0: same card
    await sigOf('alex', { angle: 4, width: 660 }), // index 1: same template, different person
    await sigOf('sam', { angle: -6, width: 640 }), // index 2: different layout
  ]
  const candidate = await sigOf('maya', { angle: 16, width: 600, x: 160, y: 110 })
  const hit = findCropMatch(existing, candidate)
  assert.ok(hit, 'expected a match')
  assert.equal(hit.index, 0, 'best candidate is the same card')
  assert.equal(hit.tier, 'high')
  assert.ok(hit.second && hit.second.index === 1, 'same-template colleague is second best')
  assert.equal(hit.margin, hit.score - hit.second.score)
  assert.ok(hit.margin > 0 && hit.margin < 1)
  // With only a clearly different candidate, there is no match at all.
  assert.equal(findCropMatch([existing[2]], candidate), null)
  // A single candidate reports an infinite margin (no runner-up to confuse it).
  const single = findCropMatch([existing[0]], candidate)
  assert.equal(single.margin, Infinity)
})

test('blank and featureless crops are rejected instead of matching', async () => {
  const blank = await sharp({ create: { width: 320, height: 200, channels: 4, background: '#ffffff' } }).raw().toBuffer()
  assert.equal(cropSignature({ data: blank, width: 320, height: 200 }), null, 'a blank card has no signature')
  const maya = await sigOf('maya')
  assert.equal(matchSignatures(null, maya).match, false)
  assert.equal(findCropMatch([null, undefined], maya), null)
})

test('tier gates are ordered: HIGH is stricter than MEDIUM', () => {
  const medium = { match: true, ncc: 0.58, inliers: 9, inlierRatio: 0.1, overlap: 0.4, spread: 0.03, spreadSide: 0.1, tileMean: 0.5, tileGood: 0.5 }
  assert.equal(classifyMatch(medium), 'medium')
  const high = { ...medium, ncc: 0.7, inliers: 20, inlierRatio: 0.3, spread: 0.1, spreadSide: 0.2 }
  assert.equal(classifyMatch(high), 'high')
  assert.equal(classifyMatch({ ...high, margin: 0.01 }), 'medium', 'a small margin over a runner-up drops HIGH to MEDIUM')
  assert.equal(classifyMatch({ ...high, margin: 0.1 }), 'high')
  assert.equal(classifyMatch({ ...medium, match: false }), 'none')
  assert.ok(CROP_MATCH.minNcc < MATCH_TIERS.high.minNcc)
})
