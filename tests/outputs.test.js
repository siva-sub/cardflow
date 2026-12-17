import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groups, parseCode } from '../src/contacts.js'
import { fileStem, followUp, publicVCard, recipients, scanLog } from '../src/outputs.js'

const sessions = [
  { id: 's1', name: '=expo' },
  { id: 's2', name: 'Workshop' },
]
const matches = groups([
  {
    fields: { name: 'Alex Lee', email: 'alex@forest.example', notes: 'Only in private records' },
    qr: ['BEGIN:VCARD\r\nNOTE:not for sharing\r\nEND:VCARD', 'Text to keep private'],
    time: 2000,
    sid: 's2',
    raw: 'Original print',
  },
  {
    fields: { name: 'Alex Lee', email: 'ALEX@forest.example', phone: '+442079460123' },
    qr: ['=Formula'],
    time: 1000,
    sid: 's1',
    raw: '=Untrusted',
  },
])

test('follow-up sheets group contacts but the chronological log retains repeat scans', () => {
  const follow = followUp(matches, sessions)
  const log = scanLog(matches, sessions)
  assert.equal(follow.match(/Alex Lee/g).length, 1)
  assert.match(follow, /Only in private records/)
  assert.doesNotMatch(follow, /BEGIN:VCARD|Original print/)
  assert.match(follow, /Owner.*Next step.*Follow up on.*Status/)
  assert.equal(log.match(/Alex Lee/g).length, 2)
  assert.ok(log.indexOf('=Untrusted') < log.indexOf('Original print'))
  for (const s of ['=expo', '=Formula', '=Untrusted']) assert.ok(log.includes("'" + s))
  assert.match(log, /BEGIN:VCARD/)
})

test('generated QR uses reviewed contact fields but never notes or raw QR text', () => {
  const encoded = publicVCard(matches[0])
  const contact = parseCode(encoded)
  assert.equal(contact.name, 'Alex Lee')
  assert.equal(contact.phone, '+442079460123')
  assert.doesNotMatch(encoded, /NOTE|private|Formula/)
})

test('the email list is unique and omits invalid recipients', () => {
  const emails = recipients([
    ...matches,
    {
      fields: {
        email:
          'alex@forest.example\nother@forest.example\nnot-a-mail\nbad@example.org,extra@example.org',
      },
    },
  ])
  assert.deepEqual(emails, ['alex@forest.example', 'other@forest.example'])
  assert.equal(fileStem('../活動 : Seoul?#'), '活動-Seoul')
})
