import test from 'node:test'
import assert from 'node:assert/strict'
import { extract, normalize } from '../src/contacts.js'
import { contactReadings, recoveredText, retryType } from '../src/contact-lines.js'

const box = (text, x = 10, y = 10, w = 140, h = 12) => ({ text, x, y, w, h })
const card = (...rows) => extract(rows.map((s, i) => box(s, 15, 20 * i)))

test('A phone and mailbox can have different domains from the web address', () => {
  const lines = [
    box('M »65 8555 0116'),
    box('E   lyra @ mail . example.sg', 10, 25),
    box('W studio.example.sg', 10, 40),
  ]
  const before = structuredClone(lines)
  const fields = extract(lines, [], 'US')
  assert.equal(fields.phone, '+6585550116')
  assert.equal(fields.email, 'lyra@mail.example.sg')
  assert.equal(fields.website, 'https://studio.example.sg')
  assert.deepEqual(lines, before)
})

test('Calling codes require evidence, not a blanket plus sign', () => {
  for (const [s, phone] of [
    ['M -65 8555 0116', '+6585550116'],
    ['Tel: + 44 20 7946 0123', '+442079460123'],
    ['M *1 202 555 0139', '+12025550139'],
    ['Phone: 0044 20 7946 0123', '+442079460123'],
    ['Tel 65 8555 0116', '+6585550116'],
  ]) {
    assert.equal(card(s, 'hello@unit.example.sg').phone, phone, s)
  }
  assert.equal(card('415 555 0126', 'studio.example.sg').phone, '4155550126')
  assert.equal(card('65 8555 0116').phone, '6585550116')
  assert.equal(card('Ref. 2026-01-28', 'Tax ID 20265550125', 'Studio @ West Quay').phone, '')
  assert.equal(card('Tax Consultant', 'M 8555 0116').title, 'Tax Consultant')
  assert.equal(normalize({ phone: '415 555 0126' }, 'US').phone, '+14155550126')
})

test('Join only aligned contact fragments and keep the raw line text', () => {
  const input = [
    box('north.example', 74, 42),
    box('M +44', 10, 11, 40),
    box('20 7946 0123', 56, 10),
    box('lyra@', 23, 40, 45),
  ]
  const f = extract(input)
  assert.equal(f.phone, '+442079460123')
  assert.equal(f.email, 'lyra@north.example')
  assert.equal(f.website, '')
  assert.equal(input[3].text, 'lyra@')
  assert.equal(card('lyra@', 'north.example').email, '')
  assert.equal(extract([box('lyra@', 10, 12, 44), box('north.example', 150, 11)]).email, '')
})

test('Recover mislabeled mailbox symbols but not locations or arbitrary company names', () => {
  for (const text of [
    'E jin®unit.example',
    'Email: jin & unit.example',
    'Email: jin (at) unit.example',
  ]) {
    const f = card(text, 'Web: star.example')
    assert.equal(f.email, 'jin@unit.example', text)
    assert.equal(f.website, 'https://star.example')
  }
  const a = card('17 Meeting Road,', 'ATRIUM@EastQuay,', 'North Tower, 123456')
  assert.equal(a.email, '')
  assert.ok(!a.address.includes(',,'))
  assert.equal(card('Mia Hall', 'www.space.example').email, '')
})

test('Whole reading votes are conservative, in particular for a different digit', () => {
  const alt = (s) => ({ text: s, confidence: 0.91 })
  const phone = box('M 46585550116')
  assert.equal(retryType(phone, [phone]), 'phone')
  const valid = alt('M +65 8555 0116')
  assert.equal(recoveredText(phone, 'phone', [valid]), undefined)
  assert.equal(recoveredText(phone, 'phone', [valid, valid]), valid.text)
  const bad = box('E contact®unit.example')
  const a = alt('E contact@unit.example'),
    b = alt('E contact@work.example')
  assert.equal(recoveredText(bad, 'email', [a, b]), undefined)
  assert.equal(recoveredText(bad, 'email', [a, b, a]), a.text)
  assert.equal(recoveredText(a, 'email', [b, b]), undefined)
  assert.equal(retryType({ ...a, confidence: 0.99 }, [a]), undefined)
  assert.equal(contactReadings([{ ...bad, contactText: a.text }])[0], a.text)
})
test('A personal initial is not a mail label, including inside an email address', () => {
  assert.equal(card('E. Patel', 'Analyst').name, 'E. Patel')
  assert.equal(card('W. Tan', 'Director').name, 'W. Tan')
  assert.equal(card('e.lee@unit.example').email, 'e.lee@unit.example')
})
test('Do not join unrelated numeric columns or turn an unreadable mailbox into a website', () => {
  const refs = [box('12500', 5, 9, 30), box('98765', 40, 9, 30)]
  assert.deepEqual(contactReadings(refs), ['12500', '98765'])
  assert.equal(extract(refs).phone, '')
  assert.equal(card('E lilyfirm.example', 'W north.example').website, 'https://north.example')
  assert.equal(card('Email: lilyfirm.example').email, '')
  const mixed = card('Ref: 2026-01-28 | help@unit.example')
  assert.equal(mixed.phone, '')
  assert.equal(mixed.email, 'help@unit.example')
})
