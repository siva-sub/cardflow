import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeCardMasks } from '../src/card-masks.js'

// Supply individual detections as rows; ONNX stores their features in separate planes.
function tensors(boxes, planes = [[1]], side = 1) {
  const n = boxes.length,
    features = 5 + planes.length
  const data = new Float32Array(n * features)
  boxes.forEach((box, i) => box.forEach((value, j) => (data[j * n + i] = value)))
  return [
    { data, dims: [1, features, n] },
    { data: new Float32Array(planes.flat()), dims: [1, planes.length, side, side] },
  ]
}

test('384px export uses all 32 prototype channels and returns original image boxes', () => {
  const n = 3024,
    plane = 96 * 96
  const det = { data: new Float32Array(37 * n), dims: [1, 37, n] }
  const proto = { data: new Float32Array(32 * plane), dims: [1, 32, 96, 96] }
  const i = n - 1
  for (const [j, value] of [192, 192, 288, 144, 0.875].entries()) det.data[j * n + i] = value
  // Omitting even one positive term would drive the final logit below zero.
  det.data[5 * n + i] = -30.5
  for (let c = 6; c < 37; c++) det.data[c * n + i] = 1
  proto.data.fill(1)
  const result = decodeCardMasks([proto, det], {
    width: 1600,
    height: 900,
    scale: 0.24,
    dx: 0,
    dy: 84,
  })
  assert.deepEqual(result.cards, [{ id: 1, score: 0.875, bbox: [200, 150, 1200, 600] }])
  assert.equal(result.width, 384)
  assert.equal(result.height, 216)
  const expected = new Uint8Array(384 * 216)
  for (let y = 36; y < 180; y++) expected.fill(1, 384 * y + 48, 384 * y + 336)
  assert.deepEqual(result.labels, expected)
})

test('portrait padding is asymmetric; padded-only boxes vanish and edges are clipped', () => {
  const stripe = [-1, 1, -1, -1]
  const outputs = tensors(
    [
      [2, 8, 4, 16, 1, 1],
      [8, 8, 16, 16, 0.75, 1],
    ],
    [[...stripe, ...stripe, ...stripe, ...stripe]],
    4,
  )
  const result = decodeCardMasks(outputs, { width: 65, height: 160, scale: 0.1, dx: 4, dy: 0 })
  assert.deepEqual(result.cards, [{ id: 1, score: 0.75, bbox: [0, 0, 65, 160] }])
  assert.equal(result.width, 7)
  assert.equal(result.height, 16)
  assert.equal(result.labels.join(''), '1111000'.repeat(16))
})

test('fractional boxes at noninteger scale visit every covered pixel center exactly once', () => {
  const outputs = tensors([[7.75, 7.875, 11, 8.75, 0.875, 1]])
  const meta = { width: 10, height: 6, scale: 1.6, dx: 0, dy: 3 }
  const { labels } = decodeCardMasks(outputs, meta)
  assert.equal(labels.join(''), '0011111111111000'.repeat(9) + '0'.repeat(16))
})

const landscape = { width: 12, height: 4, scale: 1, dx: 0, dy: 4 }

test('NMS suppresses duplicates but overlapping cards compete by interpolated mask logit', () => {
  const outputs = tensors(
    [
      [8, 6, 8, 4, 0.75, 0, 1],
      [4.5, 6, 8, 4, 0.625, 4, 0],
      [4, 6, 8, 4, 0.875, 1, 0],
      [10, 6, 4, 4, 0.25, 5, 0],
    ],
    [
      [1, 1, 1, 1],
      [0.5, 1.5, 0.5, 1.5],
    ],
    2,
  )
  const { cards, labels } = decodeCardMasks(outputs, landscape)
  assert.deepEqual(cards, [
    { id: 1, score: 0.875, bbox: [0, 0, 8, 4] },
    { id: 2, score: 0.75, bbox: [4, 0, 8, 4] },
  ])
  assert.equal(labels.join(''), '111111222222'.repeat(4))
  for (const options of [{ iou: 0.3 }, { confidence: 0.8 }]) {
    const strict = decodeCardMasks(outputs, landscape, options)
    assert.deepEqual(strict.cards, cards.slice(0, 1))
    assert.equal(strict.labels.join(''), '111111110000'.repeat(4))
  }
})

test('logit ties keep the higher score, and nonpositive logits remain background', () => {
  const outputs = tensors(
    [
      [8, 6, 8, 4, 0.75, 1],
      [4, 6, 8, 4, 0.875, 1],
    ],
    [[-1, -1, 1, 1]],
    2,
  )
  const { labels } = decodeCardMasks(outputs, landscape)
  assert.equal(labels.join(''), '0'.repeat(24) + '111111112222'.repeat(2))
})

test('empty and fully obscured masks leave no orphan IDs or relabeled background', () => {
  const outputs = tensors([
    [2, 6, 4, 4, 1, 1],
    [6, 6, 4, 4, 0.875, 0],
    [4, 6, 8, 4, 0.75, 2],
  ])
  const { cards, labels } = decodeCardMasks(outputs, landscape)
  assert.deepEqual(cards, [{ id: 1, score: 0.75, bbox: [0, 0, 8, 4] }])
  assert.equal(labels.join(''), '111111110000'.repeat(4))
})

test('at most twelve distinct visible IDs survive, ordered by score', () => {
  const outputs = tensors(Array.from({ length: 13 }, (_, i) => [i + 0.5, 6.5, 1, 1, 1 - i / 32, 1]))
  const meta = { width: 13, height: 1, scale: 1, dx: 0, dy: 6 }
  const { cards, labels } = decodeCardMasks(outputs, meta)
  assert.equal(cards.length, 12)
  assert.deepEqual([...labels], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0])
  assert.deepEqual(cards.map((card) => card.id), [...labels.slice(0, 12)])
})

test('no detections produce an empty map; incompatible exports are rejected', () => {
  const outputs = tensors([[6, 6, 12, 4, 0.25, 1]])
  const { cards, labels } = decodeCardMasks(outputs, landscape)
  assert.deepEqual(cards, [])
  assert.deepEqual(labels, new Uint8Array(48))
  outputs[0].dims[1]++
  assert.throws(() => decodeCardMasks(outputs, landscape), /single-class/)
})
