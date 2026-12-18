import assert from 'node:assert/strict'
import test from 'node:test'
import { cardBounds } from '../src/card-crop.js'
import { scoreFrame } from './seg-metrics.js'

const width = 1600,
  height = 1080
const rect = (x, y, w, h) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
]
function fixture() {
  const labels = new Uint8Array(80 * 54)
  for (let y = 5; y < 31; y++) labels.fill(1, y * 80 + 5, y * 80 + 45)
  for (let y = 19; y < 45; y++) labels.fill(2, y * 80 + 30, y * 80 + 70)
  const truth = [rect(100, 100, 800, 520), rect(600, 380, 800, 520)]
  return {
    frame: { width, height, truth },
    mask: { width: 80, height: 54, labels, cards: [{ id: 1 }, { id: 2 }] },
  }
}
test('Occlusion: masks get full credit only for visible pixels', () => {
  const { frame, mask } = fixture()
  const report = scoreFrame(frame, frame.truth, {
    ...mask,
    labels: Buffer.from(mask.labels).toString('base64'),
  })
  assert.deepEqual(report.edges.ok, [false, true])
  assert.equal(report.edges.clean, 1)
  assert.deepEqual(report.model.best, [1, 1])
  assert.equal(report.model.exact, true)
})
test('Extra and duplicate crops cannot count as a complete scene', () => {
  const { frame, mask } = fixture()
  const report = scoreFrame(frame, [frame.truth[1], frame.truth[1]], {
    ...mask,
    cards: [...mask.cards, { id: 2 }],
    labels: Buffer.from(mask.labels).toString('base64'),
  })
  assert.equal(report.edges.clean, 1)
  assert.equal(report.model.clean, 2)
  assert.equal(report.model.exact, false)
})
test('A covered corner does not tilt an upright card', () => {
  const { mask } = fixture()
  assert.deepEqual(cardBounds(mask, 1), { angle: 0, left: 5, top: 5, w: 40, h: 26, area: 1040 })
  assert.equal(cardBounds(mask, 3), null)
})
test('Deskew measures tilted axes to within one degree', () => {
  const width = 320,
    height = 240,
    labels = new Uint8Array(width * height)
  for (const deg of [-33, 14, 28]) {
    const c = Math.cos((deg * Math.PI) / 180),
      s = Math.sin((deg * Math.PI) / 180)
    for (let i = 0; i < labels.length; i++) {
      const x = (i % width) - 160,
        y = Math.floor(i / width) - 120
      labels[i] = +(Math.abs(x * c + y * s) < 95 && Math.abs(y * c - x * s) < 58)
    }
    const b = cardBounds({ width, height, labels }, 1)
    assert.ok(Math.abs((b.angle * 180) / Math.PI - deg) <= 1)
  }
})
