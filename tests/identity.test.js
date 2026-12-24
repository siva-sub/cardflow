import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extract, refreshIdentity, normalize, groups, csv, vCards } from '../src/contacts.js'
import { withEdits, withSides } from '../src/sides.js'
const line = (text, y, h = 20, x = 100, confidence = 0.98) => ({
  text,
  y,
  h,
  x,
  confidence,
  w: text.length * 11,
})
const form = [
  line('Name', 20),
  line('ANNE-MARIE LEE', 105, 34),
  line('Unreadable signature', 227, 60, 110, 0.51),
  line('Sex', 334),
  line('Date of birth', 390),
  line('24-12-1980', 440),
]
test('an aligned name label outranks a larger signature and excludes non-contact ID fields', () => {
  for (const lines of [form, [line('IDENTITY CARD NO. X0000000Z', 0), ...form]])
    assert.deepEqual(extract(lines), normalize({ name: 'ANNE-MARIE LEE' }))
  assert.deepEqual(
    extract([
      line('Identity card', 0),
      line('Name', 60),
      line('Date of birth', 95),
      line('24-12-1980', 140),
    ]),
    normalize({}),
  )
})
test('unambiguous labels also work beside a value, inline and on business cards', () => {
  assert.equal(
    extract([line('Full name:', 10), line('Eli O’Neil', 12, 21, 235), line('Company', 60)]).name,
    'Eli O’Neil',
  )
  assert.equal(extract([line('姓名：陈天', 20)]).name, '陈天')
  assert.equal(extract([line('성명: 김하늘', 20)]).name, '김하늘')
  const f = extract([
    line('Name: María A. López', 40),
    line('Example Labs', 90),
    line('hello@example.org', 120),
  ])
  assert.equal(f.name, 'María A. López')
  assert.equal(f.email, 'hello@example.org')
  assert.equal(extract([line('Name: Bad Estimate', 2)], ['MECARD:N:Lee,Alex;;']).name, 'Alex Lee')
})
test('older unedited suggestions recover from raw text without overwriting edits', () => {
  const card = {
    raw: form.map((l) => l.text).join('\n'),
    fields: { name: 'Old', phone: '00000000' },
  }
  assert.deepEqual(refreshIdentity(card).fields, normalize({ name: 'ANNE-MARIE LEE' }))
  const manual = { ...card, edited: 123 }
  assert.equal(refreshIdentity(manual).fields, manual.fields)
  assert.equal(card.fields.name, 'Old')
})
test('a paired ID reverse does not supply dates and serial codes to any contact field', () => {
  const front = { fields: extract(form), identity: true, qr: [] },
    back = { fields: normalize({ phone: '9999999', name: 'Other' }), qr: [] }
  assert.deepEqual(withSides({}, front, back).fields, front.fields)
})
test('ID source QR stays out of CRM and vCard files', () => {
  const list = groups([
    { fields: extract(form), identity: true, qr: ['private id reference'], time: 0 },
  ])
  assert.doesNotMatch(csv(list, []), /private id/)
  assert.doesNotMatch(vCards(list), /private id/)
  assert.equal(list[0].members[0].qr[0], 'private id reference')
})
test('pairing preserves user edits, merges normalized contact values and gives explicit QR details priority', () => {
  const a = {
      fields: normalize({ name: 'Front', company: 'Example', email: 'a@company.example' }),
      qr: [],
    },
    b = {
      fields: normalize({
        name: 'Alex Lee',
        phone: '+14155550126',
        email: 'a@company.example\nb@company.example',
      }),
      qr: ['MECARD:N:Lee,Alex;;'],
    }
  const edited = withEdits(a, { ...a.fields, company: 'Work' })
  // Only the field actually changed becomes manual; missing and unnormalized
  // baseline values must not mark untouched fields as edited (this made a
  // single edit preserve every stale field through Redo OCR).
  const rawBaseline = withEdits(
    { fields: { name: 'Amelia Hart', phone: '+1 415 555 0130' } },
    { name: 'Amelia Hart', phone: '+1 415 555 0130', company: 'Work' },
  )
  assert.deepEqual(rawBaseline.manualKeys, ['company'])
  assert.equal(rawBaseline.fields.phone, '+14155550130')
  const blank = withEdits({ fields: {} }, { name: 'Amelia Hart' })
  assert.deepEqual(blank.manualKeys, ['name'])
  const untouched = { fields: {} }
  assert.equal(withEdits(untouched, {}), untouched)
  const pair = withSides(edited, a, b)
  assert.equal(pair.fields.name, 'Alex Lee')
  assert.equal(pair.fields.phone, '+14155550126')
  assert.equal(pair.fields.company, 'Work')
  assert.equal(pair.fields.email, b.fields.email)
  assert.equal(withSides(pair, a, undefined).fields.phone, '')
})
