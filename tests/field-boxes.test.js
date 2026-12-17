import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boxesFor } from '../src/field-boxes.js'
import { coverage, needsLayout, refine } from '../src/visual-fields.js'
import { extract } from '../src/contacts.js'

test('YOLO11 resolves overlapping outputs per class and reverses letterboxing', () => {
  const data = new Float32Array(11 * 3)
  data.set([130, 131, 130, 144, 144, 144, 60, 60, 60, 28, 28, 28])
  data[6 * 3] = 0.9
  data[6 * 3 + 1] = 0.7
  data[4 * 3 + 2] = 0.6
  const boxes = boxesFor({ dims: [1, 11, 3], data }, 0.5, 0, 80)
  assert.deepEqual(
    boxes.map((b) => b.category_id),
    [3, 1],
  )
  assert.deepEqual(boxes[0].bbox, [200, 100, 120, 56])
})

test('YOLO26 uses corner format, not a YOLO11 feature map', () => {
  const data = new Float32Array([100, 130, 160, 158, 0.93, 2, 0, 0, 3, 3, 0.01, 1])
  const boxes = boxesFor({ dims: [1, 2, 6], data }, 0.5, 0, 80)
  assert.equal(boxes.length, 1)
  assert.equal(boxes[0].category_id, 3)
  assert.deepEqual(boxes[0].bbox, [200, 100, 120, 56])
  const line = { x: 200, y: 100, w: 120, h: 56 }
  assert.equal(coverage(line, boxes[0].bbox), 1)
  assert.equal(coverage({ ...line, x: 260 }, boxes[0].bbox), 0.5)
})

test('visual predictions never override an explicit printed name, ID protections or a contact QR', () => {
  const lines = [{ text: 'Name: Jordan King' }, { text: 'New Office' }]
  const scores = [
    [0, 1, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 0, 0, 0, 0],
  ]
  assert.equal(extract(lines, [], undefined, scores).name, 'Jordan King')
  assert.equal(extract(lines, ['MECARD:N:Hart,Amelia;;'], undefined, scores).name, 'Amelia Hart')
  const id = extract(
    [...lines, { text: 'IDENTITY CARD' }, { text: '12-12-1998' }],
    [],
    undefined,
    scores,
  )
  assert.equal(id.name, 'Jordan King')
  assert.equal(id.phone, '')
})

test('visual inference is limited to incomplete, unlabelled business cards', () => {
  const lines = [{ text: 'Silver Branch' }, { text: 'Amelia Hart' }]
  assert.ok(needsLayout(lines, [], {}))
  assert.equal(
    needsLayout(lines, [], {
      name: 'Amelia Hart',
      title: 'Consultant',
      company: 'Silver Branch',
      email: 'amelia@example.com',
    }),
    false,
  )
  assert.equal(needsLayout(lines, ['MECARD:N:Hart,Amelia;;'], {}), false)
  for (const text of ['Name: Amelia Hart', 'IDENTITY CARD', '서울', '上海'])
    assert.equal(needsLayout([...lines, { text }], [], {}), false)
})

test('field predictions do not invent numbers or discard an existing email', () => {
  const lines = [
    { x: 10, y: 10, w: 200, h: 25, text: 'Alex Lee' },
    { x: 10, y: 90, w: 90, h: 25, text: 'Silver Branch' },
  ]
  const boxes = [
    { bbox: [10, 10, 200, 25], score: 0.95, category_id: 3 },
    { bbox: [10, 90, 90, 25], score: 0.93, category_id: 1 },
  ]
  const base = { phone: '+14155550126', email: 'a@example.com', notes: 'keep' }
  const prior = lines.map(() => [1, 0, 0, 0, 0, 0, 0, 0])
  const { fields } = refine(lines, [], base, prior, boxes)
  assert.equal(fields.name, 'Alex Lee')
  assert.equal(fields.company, 'Silver Branch')
  for (const key of Object.keys(base)) assert.equal(fields[key], base[key])
})
