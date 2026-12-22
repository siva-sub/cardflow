import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extract, groups, vCards, csv, normalize, phone } from '../src/contacts.js'
import { CaptureGate } from '../src/capture.js'
import { gridQuads, overlaps } from '../src/regions.js'

test('adjacent OCR boxes form one full name, not a fabricated company', () => {
  for (const text of [
    'Vijayalakshmi Narayanan',
    'vijayalakshmi narayanan',
    'VIJAYALAKSHMI NARAYANAN',
  ]) {
    const [first, last] = text.split(' ')
    const top = { x: 10, y: 40, w: 160, h: 23, text: first }
    const below = { x: 10, y: 70, w: 130, h: 22, text: last }
    const role = { x: 10, y: 106, w: 115, h: 16, text: 'Director' }
    for (const lines of [
      [top, below, role],
      [{ ...below, x: 187, y: 39 }, top, role],
    ]) {
      const fields = extract(lines)
      assert.equal(fields.name, text)
      assert.equal(fields.company, '')
      assert.equal(fields.title, role.text)
    }
  }
})

test('split names respect brand evidence, conflicting layouts and explicit contact fields', () => {
  const line = (text, y, x = 30, h = 28) => ({ text, x, y, h, w: 155 })
  const first = line('Samira', 80)
  const last = line('D’Souza', 117)
  const lines = [line('Orbit', 5), first, last, line('samira.dsouza@orbit.example', 210)]
  const f = extract(lines)
  assert.equal(f.name, 'Samira D’Souza')
  assert.equal(f.company, 'Orbit')
  assert.equal(extract(lines, ['MECARD:N:Lee,Alex;;']).name, 'Alex Lee')
  assert.equal(
    extract([first, line('Orbit', 116), line('www.orbit.example', 202)]).company,
    'Orbit',
  )
  for (const other of [
    line('Orbit', 220),
    line('Orbit', 116, 285),
    line('Orbit', 116, 30, 16),
    line('ORBIT', 116),
  ]) {
    assert.notEqual(extract([first, other]).name, 'Samira ' + other.text)
  }
  const labelled = extract([line('Name: Samira', 40), line('Orbit', 77)])
  assert.equal(labelled.name, 'Samira')
  const unpositioned = [
    { text: 'Samira' },
    { text: 'D’Souza' },
    { text: 'samira.dsouza@orbit.example' },
  ]
  assert.equal(extract(unpositioned).name, 'Samira D’Souza')
})

test('vCard, MECARD and unknown QR contents survive extraction', () => {
  const value =
    'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Singh;Asha;;;\r\nORG:Lane\r\n Studio\r\nTEL;TYPE=WORK:+65 6123 4567\r\nEMAIL:a@TEST.org\r\nEND:VCARD'
  const f = extract([{ text: '+65 6123-4567' }], [value, 'https://example.org/portfolio'])
  assert.equal(f.name, 'Asha Singh')
  assert.equal(f.company, 'LaneStudio')
  assert.equal(f.phone, '+6561234567')
  assert.equal(f.email, 'a@test.org')
  assert.equal(f.website, 'https://example.org/portfolio')
  const me = extract([], ['MECARD:N:Chen,Maya;TEL:12345678;EMAIL:test@example.org;;'])
  assert.equal(me.name, 'Maya Chen')
  assert.equal(me.phone, '12345678')
  assert.equal(extract([], ['javascript:alert(1)']).website, '')
})

test('region-aware numbers and exact personal contact matching, without merging shared lines', () => {
  assert.equal(phone('415 555 0126', 'US'), '+14155550126')
  assert.equal(phone('415 555 0126'), '4155550126')
  const cards = [
    ['Alex Lee', 'INFO@company.org', '415-555-0126'],
    ['Alex Lee', 'alex@company.org', '+1 (415) 555 0126'],
    ['Benedict Lee', 'info@company.org', '+14155550126'],
    ['A Lee', 'Alex@Company.org', ''],
  ].map(([name, email, phone], time) => ({ time, fields: { name, email, phone }, qr: [] }))
  const list = groups(cards, 'US')
  assert.equal(list.length, 2)
  assert.equal(list[0].members.length, 3)
  assert.equal(groups(cards).length, 3)
})

test('exports fold UTF-8 vCards, escape lines and neutralize spreadsheet formulas', () => {
  const fields = normalize({ name: 'Søl, A; Test', notes: '=SUM(1,2)\nEND:VCARD\n' + 'ü'.repeat(145) })
  const group = { fields, members: [{ time: 0 }], qr: ['=cmd()'] }
  const text = vCards([group])
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75)
  assert.equal(text.split('\r\nEND:VCARD').length, 2)
  assert.ok(csv([group], []).includes("'=cmd()"))
})

test('auto gate debounces repeat frames but accepts an in-place swap', () => {
  const gate = new CaptureGate()
  const corners = gridQuads({ width: 500, height: 300 }, { rows: 1, cols: 1 })[0]
  const first = { corners, signature: [0.1, 0.9] },
    next = { corners, signature: [0.9, 0.1] }
  assert.deepEqual(
    [0, 150, 300, 450, 600].map((t) => gate.step(first, t)),
    ['steady', 'steady', 'capture', 'next', 'next'],
  )
  assert.deepEqual(
    [750, 900, 1050].map((t) => gate.step(next, t)),
    ['steady', 'steady', 'capture'],
  )
  gate.step(null, 1700)
  assert.equal(gate.step(next, 1800), 'steady')
})

test('grid cells are mutually exclusive', () => {
  const cells = gridQuads({ width: 1000, height: 900 }, { rows: 3, cols: 2 })
  assert.equal(cells.length, 6)
  for (const a of cells) for (const b of cells) assert.equal(overlaps(a, b), a === b)
})

test('two QR-only scans consolidate, different profiles stay separate', () => {
  const cards = ['https://example.org/one', 'https://example.org/one', 'https://example.org/two'].map(
    (q, time) => ({ fields: extract([], [q]), qr: [q], time }),
  )
  assert.equal(groups(cards).length, 2)
})

test('auto gate keeps a candidate across one short detection gap', () => {
  const gate = new CaptureGate()
  const corners = gridQuads({ width: 500, height: 300 }, { rows: 1, cols: 1 })[0]
  const first = { corners, signature: [0.1, 0.9] }
  assert.deepEqual(
    [gate.step(first, 0), gate.step(null, 220), gate.step(first, 420)],
    ['steady', 'steady', 'capture'],
  )
})

test('auto gate allows a hand-held card to drift within its tolerance but not a different card', () => {
  const shift = (dx) => gridQuads({ width: 500, height: 300 }, { rows: 1, cols: 1 })[0].map((p) => ({ x: p.x + dx, y: p.y }))
  const gate = new CaptureGate(86)
  assert.equal(gate.step({ corners: shift(0), signature: [0.2, 0.8] }, 0), 'steady')
  assert.equal(gate.step({ corners: shift(70), signature: [0.25, 0.78] }, 260), 'capture')
  const other = new CaptureGate(86)
  assert.equal(other.step({ corners: shift(0), signature: [0.2, 0.8] }, 0), 'steady')
  // A different card has a very different signature and restarts the gate.
  assert.equal(other.step({ corners: shift(20), signature: [0.9, 0.1] }, 260), 'steady')
  // A large jump beyond tolerance also restarts it.
  assert.equal(other.step({ corners: shift(140), signature: [0.91, 0.1] }, 520), 'steady')
  assert.equal(other.step({ corners: shift(160), signature: [0.9, 0.11] }, 780), 'capture')
})
