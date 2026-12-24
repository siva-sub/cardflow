// Fictional cases only: parser rules verified on real cards, without using any
// real contact text or photographs. Numbers use reserved/example ranges.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extract, parseCode } from '../src/contacts.js'

const box = (text, i, x = 10, h = 20) => ({ text, x, y: i * 28, w: 320, h })
const card = (...texts) => extract(texts.map((t, i) => box(t, i)))

test('local phone numbers take a country only from card evidence', () => {
  // Printed address, explicit number or ccTLD. Explicit numbers are never rewritten.
  assert.equal(
    card('Address: 1 Example Road, Singapore 000001', 'Tel: 6123 4567').phone,
    '+6561234567',
  )
  assert.equal(card('Tel: 6123 4567', 'www.example.sg').phone, '+6561234567')
  assert.equal(card('Tel: 6123 4567').phone, '61234567')
  assert.equal(
    card('Address: 1 Example Road, Singapore 000001', 'Tel: +44 20 7946 0123').phone,
    '+442079460123',
  )
  assert.equal(
    card('T: +65 6123 4567', 'M: 9123 4567').phone,
    '+6561234567\n+6591234567',
  )
  // A distinctive NANP 3-3-4 local grouping is the only format-only rule.
  assert.equal(card('M: 201.555.0123').phone, '+12015550123')
  assert.equal(card('M: 6123 4567').phone, '61234567')
})

test('postcodes are addresses, not phone numbers', () => {
  const jp = card('20 Example Road, Example City 606-8501 JAPAN', 'TEL: +81-75-753-4350')
  assert.equal(jp.phone, '+81757534350')
  assert.match(jp.address, /606-8501/)
  const kr = card(
    'Main office',
    '(61472) 310, 1st Example Camp, 193-22, Example-ro, Example-gu, Example City, Republic of Korea',
    'Mobile: +82 10 1234 5678',
  )
  assert.equal(kr.phone, '+821012345678')
  assert.match(kr.address, /\(61472\) 310/)
  const postal = card('〒100-0001 東京都千代田区丸の内1-2-3 サンプルビル 5階', 'TEL: 03-1234-5678')
  assert.equal(postal.phone, '+81312345678')
  assert.match(postal.address, /〒100-0001/)
  assert.match(postal.address, /サンプルビル 5階/)
})

test('address lines join across building names and second lines', () => {
  const f = card(
    'Example Tower',
    '20 Example Road, Example City',
    'Singapore 123456',
    'TEL: +65 6123 4567',
  )
  assert.equal(f.address, 'Example Tower, 20 Example Road, Example City, Singapore 123456')
  const kr = card(
    'Example-ro 266 Beon-gil, Example-gu,',
    'Example City, Republic of Korea (12345)',
    'Mobile: 010-1234-5678',
  )
  assert.match(kr.address, /Example-ro 266 Beon-gil.*Republic of Korea \(12345\)/)
  assert.equal(kr.phone, '+821012345678')
})

test('name and role on one heading line split cleanly', () => {
  assert.equal(card('Jordan Example, CEO', 'jordan@example.org').name, 'Jordan Example')
  assert.equal(card('Jordan Example, CEO', 'jordan@example.org').title, 'CEO')
  const f = card('Casey Example Business Development Director', 'casey@example.org')
  assert.equal(f.name, 'Casey Example')
  assert.equal(f.title, 'Business Development Director')
  const g = card('Morgan Vale PM', 'morgan@example.org')
  assert.equal(g.name, 'Morgan Vale')
  assert.equal(g.title, 'PM')
  // A title heading is not split into a name.
  assert.equal(card('Example Laboratory Manager', 'lab@example.org').name, '')
  assert.equal(card('Example Laboratory Manager', 'lab@example.org').title, 'Example Laboratory Manager')
})

test('stacked name lines join and multi-line title blocks stay together', () => {
  const name = extract([
    { text: 'Avery', x: 10, y: 0, w: 80, h: 22 },
    { text: 'Example', x: 12, y: 26, w: 110, h: 22 },
    { text: 'Engineering Manager', x: 10, y: 60, w: 220, h: 18 },
  ])
  assert.equal(name.name, 'Avery Example')
  assert.equal(name.title, 'Engineering Manager')
  const f = card('Taylor Example', 'Chief Executive Officer', 'Founder')
  assert.equal(f.title, 'Chief Executive Officer, Founder')
  const g = card('Taylor Example', 'Vice President, Head of Strategy', 'Partnerships, Robotics')
  assert.equal(g.title, 'Vice President, Head of Strategy, Partnerships, Robotics')
})

test('company prefers the legal heading and joins a split heading', () => {
  const f = extract([
    { text: 'ORBIT', x: 500, y: 0, w: 120, h: 24 },
    { text: 'Orbit Systems Pte. Ltd.', x: 10, y: 30, w: 300, h: 20 },
    { text: 'Jordan Example', x: 10, y: 60, w: 200, h: 24 },
    { text: 'Chief Executive Officer', x: 10, y: 90, w: 240, h: 16 },
    { text: 'jordan@orbit.example', x: 10, y: 120, w: 220, h: 16 },
  ])
  assert.equal(f.company, 'Orbit Systems Pte. Ltd.')
  assert.equal(f.name, 'Jordan Example')
  const split = card('NORTHERN', 'DATA AGENCY', 'Jordan Example', 'Head of Sales', 'sales@northwind.example')
  assert.equal(split.company, 'NORTHERN DATA AGENCY')
  assert.equal(split.name, 'Jordan Example')
  assert.equal(split.title, 'Head of Sales')
})

test('email and website OCR repairs stay narrow', () => {
  assert.equal(card('E.jordan@example.org').email, 'jordan@example.org')
  assert.equal(card('e.jordan@example.org').email, 'e.jordan@example.org')
  assert.equal(card('E. Jordan', 'Analyst').name, 'E. Jordan')
  assert.equal(card('Mail jordan@example,org').email, 'jordan@example.org')
  assert.equal(card('W_www.example.org').website, 'https://www.example.org')
  const degree = card('Jordan Example, M.D. Ph.D.', 'jordan@example.org')
  assert.equal(degree.website, '')
  assert.equal(degree.email, 'jordan@example.org')
  const qr = parseCode(
    'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Jordan Example\r\nADR:;;1 Example Road;Singapore;;000001;Singapore\r\nEND:VCARD',
  )
  assert.equal(qr.address, '1 Example Road, Singapore, 000001')
})

test('unassigned meaningful lines are kept in notes without duplicating fields', () => {
  const f = card(
    'Jordan Example',
    'Chief Executive Officer',
    'Orbit Systems Pte. Ltd.',
    'Making data simple for teams',
    'Department of Examples',
    'jordan@orbit.example',
  )
  assert.equal(f.company, 'Orbit Systems Pte. Ltd.')
  assert.match(f.notes, /Making data simple for teams/)
  assert.match(f.notes, /Department of Examples/)
  assert.ok(!f.notes.includes('jordan@orbit.example'))
  assert.ok(!f.notes.includes('Orbit Systems'))
  assert.ok(!f.notes.includes('Jordan Example'))
  // A single Latin logo word is not a note.
  assert.equal(
    extract([
      { text: 'ORBIT', x: 500, y: 0, w: 120, h: 24 },
      { text: 'Orbit Systems Pte. Ltd.', x: 10, y: 30, w: 300, h: 20 },
      { text: 'Jordan Example', x: 10, y: 60, w: 200, h: 24 },
      { text: 'jordan@orbit.example', x: 10, y: 90, w: 220, h: 16 },
    ]).notes,
    '',
  )
})
