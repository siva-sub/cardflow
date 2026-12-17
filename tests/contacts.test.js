import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extract, groups, vCards, csv, normalize, phone } from '../src/contacts.js'
import { CaptureGate } from '../src/capture.js'
import { gridQuads, overlaps } from '../src/regions.js'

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
