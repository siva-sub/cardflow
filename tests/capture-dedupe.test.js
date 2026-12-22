// Capture history, gate-size and within-batch claim helpers (src/capture.js).
// Pure functions, so the moving-pile suppression rules and the large close-up
// gate can be checked without a camera. Run: node tests/capture-dedupe.test.js
import assert from 'node:assert/strict'
import {
  CaptureGate,
  HISTORY,
  claimCard,
  historyMatch,
  positionGrace,
  pruneSaved,
  pruneScanOnly,
} from '../src/capture.js'

const N = 24 * 14
// A signature whose L1 difference from `atDiff(0)` is exactly `diff`.
const atDiff = (diff) => {
  const s = new Array(N).fill(0)
  s[0] = 1 - diff / 2
  s[1] = diff / 2
  return s
}
const base = () => atDiff(0)
const entry = (over = {}) => ({
  signature: base(),
  x: 200,
  y: 200,
  diag: 200,
  seen: 1000,
  ...over,
})
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

// ---- position grace is size-aware ----
near(positionGrace(100, 100), 55)
assert.equal(positionGrace(50, 50), 36, 'small cards keep the 36 px floor')
near(positionGrace(400, 400), 220)
near(positionGrace(400, 100), 55, 'grace follows the smaller card')
near(positionGrace(100, 400), 55)

// ---- strict same-position memory only ----
{
  const saved = [entry({ signature: atDiff(0.25), x: 200, y: 200, diag: 200 })]
  assert.equal(historyMatch(saved, base(), 260, 260, 200), saved[0], 'diff<0.3 inside the grace matches')
  assert.equal(historyMatch(saved, base(), 350, 200, 200), null, '150 px is outside the 110 px grace')
  assert.equal(historyMatch(saved, base(), 310, 200, 200), saved[0], '110 px is the grace boundary')
  assert.equal(historyMatch(saved, base(), 200, 200, 200), saved[0], 'age alone does not stop a same-place match')
}

// ---- a different card at the same position is not suppressed ----
{
  assert.equal(historyMatch([entry({ signature: atDiff(0.35) })], base(), 200, 200, 200), null)
  assert.equal(historyMatch([entry({ signature: atDiff(0.4), scanOnly: true })], base(), 200, 200, 200), null)
  assert.equal(historyMatch([entry({ signature: null })], base(), 200, 200, 200), null)
  assert.equal(historyMatch([], base(), 200, 200, 200), null)
  assert.equal(historyMatch([entry()], null, 200, 200, 200), null)
}

// ---- the removed signature-only moved rule must not come back silently ----
{
  // Same card moved far: this signature is near-identical (0.1), yet the
  // measured same-card diff across a real move is ~1.0-1.5 and a positional
  // rule suppressed real e2/153156 cards. Only the same-place rule may match.
  const moved = entry({ signature: atDiff(0.1) })
  assert.equal(historyMatch([moved], base(), 700, 700, 200), null, 'no signature-only match across a move')
  assert.ok(!('movedMs' in HISTORY) && !('movedDiff' in HISTORY), 'moved-window memory stays off')
  assert.equal(HISTORY.savedMs, 1400, 'saved memory stays at the release-safe window')
}

// ---- pruneSaved: non-scanOnly expires at savedMs, scanOnly is scan-pruned ----
{
  const now = 100000
  const saved = [
    entry({ seen: now - HISTORY.savedMs + 1 }),
    entry({ seen: now - HISTORY.savedMs }),
    entry({ seen: now - 60000, scanOnly: true }),
  ]
  assert.deepEqual(pruneSaved(saved, now), [saved[0], saved[2]])
}

// ---- pruneScanOnly: kept only while the capture scan still sees the card ----
{
  const scanMatch = { signature: base(), cx: 100, cy: 100, diag: 200 }
  const scanOther = { signature: atDiff(1.2), cx: 900, cy: 900, diag: 200 }
  const fresh = entry({ scanOnly: true, x: 100, y: 100 })
  const absent = entry({ scanOnly: true, x: 600, y: 600 })
  const item = entry({ x: 600, y: 600 })
  const saved = [fresh, absent, item]
  assert.deepEqual(pruneScanOnly(saved, [scanOther, scanMatch]), [fresh, item])
  assert.equal(pruneScanOnly(saved, []), saved, 'no scan result means no pruning')
}

// ---- claimCard: two ready tracks resolving to one scan card save it once ----
{
  const used = new Set()
  const card = { id: 'a' }
  assert.equal(claimCard(used, card), true, 'first claim captures the scan card')
  assert.equal(claimCard(used, card), false, 'second track on the same scan card is skipped')
  assert.equal(claimCard(used, { id: 'b' }), true, 'a different scan card is still captured')
  assert.equal(claimCard(used, null), false)
  assert.equal(used.size, 2)
}

// ---- gate limits: size-aware only for large close-up cards ----
{
  const BASE = Math.max(56, 0.12 * 1024) // ~123 px
  const gate = new CaptureGate(BASE)
  const small = gate.limits(250)
  near(small.tolerance, BASE, 'a 250 px card keeps the base tolerance')
  near(small.drift, 0.62)
  assert.equal(small.window, 1100)
  const large = gate.limits(700)
  near(large.tolerance, 210, 'a 700 px close-up allows 0.3*diag corner movement')
  near(large.drift, 0.82)
  assert.equal(large.window, 1800)
  // 0.3*diag is only wider than the base tolerance once diag > 410 px.
  const mid = gate.limits(500)
  near(mid.tolerance, 150)
  assert.ok(gate.limits(400).tolerance <= BASE)
}

// ---- a moving large close-up captures; a small card with the same motion resets ----
{
  const corners = (dx) => [
    { x: 100 + dx, y: 100 },
    { x: 500 + dx, y: 100 },
    { x: 500 + dx, y: 300 },
    { x: 100 + dx, y: 300 },
  ]
  const sample = (diag, sig, dx) => ({ signature: sig, corners: corners(dx), diag })

  const large = new CaptureGate(123)
  assert.equal(large.step(sample(700, base(), 0), 1000), 'steady')
  // 150 px corner move + 0.7 signature drift between ticks: inside the large-card limits.
  assert.equal(large.step(sample(700, atDiff(0.7), 150), 1600), 'capture')
  // After capture the held card is `next`, even with a little drift (0.2 from last).
  assert.equal(large.step(sample(700, atDiff(0.9), 150), 2000), 'next')

  const small = new CaptureGate(123)
  assert.equal(small.step(sample(250, base(), 0), 1000), 'steady')
  assert.equal(small.step(sample(250, atDiff(0.7), 150), 1600), 'steady', 'small card resets on 0.7 drift / 150 px')
  assert.equal(small.step(sample(250, atDiff(0.7), 150), 1600), 'steady')
}

// ---- large-card candidate window survives a slow tick, small card does not ----
{
  const corners = (dx) => [
    { x: 100 + dx, y: 100 },
    { x: 500 + dx, y: 100 },
    { x: 500 + dx, y: 300 },
    { x: 100 + dx, y: 300 },
  ]
  const sample = (diag, sig) => ({ signature: sig, corners: corners(0), diag })
  const large = new CaptureGate(123)
  assert.equal(large.step(sample(700, base()), 1000), 'steady')
  // 1600 ms tick gap: outside the old 1100 ms window, inside the large-card 1800 ms window.
  assert.equal(large.step(sample(700, atDiff(0.3)), 2600), 'capture')
  const small = new CaptureGate(123)
  assert.equal(small.step(sample(250, base()), 1000), 'steady')
  assert.equal(small.step(sample(250, atDiff(0.3)), 2600), 'steady', 'small card keeps the 1100 ms window')
}

console.log('Passed capture dedupe tests: strict history, scanOnly pruning, claimCard, size-aware gate.')
