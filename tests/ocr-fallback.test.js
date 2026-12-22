// Unit tests for the low-confidence fallback policy (PP-OCRv6 small rec).
// No model is loaded here: these cover the trigger and replacement rules only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { v6FallbackTargets, shouldReplaceV6, V6_MARGIN } from '../src/ocr-fallback.js'

const line = (text, confidence) => ({ text, confidence })

test('clean cards do not trigger the fallback', () => {
  const lines = [
    line('Alex Lee', 0.99),
    line('Software Engineer', 0.97),
    line('Forest Labs', 0.98),
    line('alex@forest.example', 1),
  ]
  const plan = v6FallbackTargets(lines)
  assert.equal(plan.triggered, false)
  assert.equal(plan.low, 0)
  assert.deepEqual(plan.targets, [])
})

test('a single uncertain line is tried without triggering the whole card', () => {
  // Shape of the e12 camera-replay crop: one misread name among confident lines.
  const lines = [
    line('Albxekee', 0.823),
    line('A', 0.992),
    line('Software Engineer', 0.963),
    line('Forest Labs', 0.975),
  ]
  const plan = v6FallbackTargets(lines)
  assert.equal(plan.triggered, false)
  assert.equal(plan.low, 1)
  assert.deepEqual(plan.targets, [0])
})

test('three low-confidence lines trigger the card-wide non-Hangul pass', () => {
  const lines = [
    line('Name One', 0.87),
    line('Name Two', 0.86),
    line('Name Three', 0.5),
    line('Name Four', 0.99),
    line('Clean Five', 0.97),
  ]
  const plan = v6FallbackTargets(lines)
  assert.equal(plan.triggered, true)
  assert.equal(plan.low, 3)
  assert.deepEqual(plan.targets, [0, 1, 2, 3, 4])
})

test('a low card mean confidence triggers the card-wide pass', () => {
  const lines = [line('First', 0.8), line('Second', 0.8), line('Third', 0.8), line('Fourth', 0.8)]
  const plan = v6FallbackTargets(lines)
  assert.equal(plan.triggered, true)
  assert.equal(plan.low, 4)
  assert.deepEqual(plan.targets, [0, 1, 2, 3])
})

test('Hangul lines are never sent to the fallback recognizer', () => {
  const lines = [
    line('서울특별시 강남구', 0.5),
    line('Alex Lee', 0.6),
    line('Clean Latin', 0.95),
  ]
  const plan = v6FallbackTargets(lines)
  assert.equal(plan.triggered, true)
  // Mean includes every line, but only non-Hangul lines become targets.
  assert.deepEqual(plan.targets, [1, 2])
  // Even a triggered Korean card with every line low keeps Hangul intact.
  const allLow = v6FallbackTargets([line('김민수', 0.2), line('주식회사 한빛', 0.3), line('영업팀장', 0.4)])
  assert.equal(allLow.triggered, true)
  assert.deepEqual(allLow.targets, [])
})

test('empty input and missing confidences are safe', () => {
  assert.deepEqual(v6FallbackTargets([]), { triggered: false, low: 0, mean: 0, targets: [] })
  const plan = v6FallbackTargets([line('No confidence'), line('Also none'), line('Third'), line('Fourth')])
  assert.equal(plan.triggered, true)
  assert.deepEqual(plan.targets, [0, 1, 2, 3])
  assert.deepEqual(v6FallbackTargets([line('', 0.1)]).targets, [])
})

test('replacement requires the configured confidence margin', () => {
  assert.equal(V6_MARGIN, 0.03)
  assert.equal(shouldReplaceV6(0.823, 0.853), true, 'exactly +0.03 replaces')
  assert.equal(shouldReplaceV6(0.823, 0.852), false, 'less than +0.03 keeps first pass')
  assert.equal(shouldReplaceV6(0.9, 0.9), false)
  assert.equal(shouldReplaceV6(0.9, 0.8), false)
  assert.equal(shouldReplaceV6(0.5, NaN), false)
  assert.equal(shouldReplaceV6(undefined, 0.99), false)
})
