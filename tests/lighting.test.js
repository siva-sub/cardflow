import test from 'node:test'
import assert from 'node:assert/strict'
import { levelLighting, readingLight } from '../src/lighting.js'

// The dimensions deliberately leave incomplete tiles on two edges.
function sample(background, ink, shadow = 1) {
  const width = 363,
    height = 201
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const level = (x % 10 === 2 ? ink : background) * (x > width / 2 ? shadow : 1)
      const i = 4 * (y * width + x)
      data.fill(level, i, i + 3)
      data[i + 3] = 255
    }
  return { width, height, data }
}

test('even light and a small dark logo leave the OCR pixels untouched', () => {
  for (const card of [sample(232, 26), sample(46, 220)]) {
    card.data.fill(0, 0, 24 * card.width)
    const copy = card.data.slice()
    assert.equal(levelLighting(card), undefined)
    assert.deepEqual(card.data, copy)
  }
})

test('leveling preserves paper polarity and restores faint strokes on both types of stock', () => {
  for (const reversed of [false, true]) {
    const card = reversed ? sample(42, 210, 0.35) : sample(240, 40, 0.35)
    const at = (x) => card.data[(card.width * 94 + x) * 4]
    const before = Math.abs(at(302) - at(303))
    assert.deepEqual(levelLighting(card), { reversed })
    assert.equal(at(302) > at(303), reversed)
    assert.ok(Math.abs(at(302) - at(303)) > 2 * before)
    assert.ok(Math.abs(at(303) - at(63)) <= 2)
    assert.equal(card.data.at(-1), 255)
    assert.ok(card.data.at(-2) > 0)
  }
})

test('skip extra pixel allocation for very small and high-resolution pages', () => {
  for (const [width, height] of [
    [80, 201],
    [2300, 2700],
    [3400, 1600],
  ]) {
    const original = { width, height }
    const { page, detector } = readingLight(original)
    assert.equal(page, original)
    assert.equal(detector, original)
  }
})
