import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evidenceLabels, groupReasonChips, memberReasonChips } from '../src/match-ui.js'

test('group chips describe personal email, phone, QR and name evidence', () => {
  const chips = groupReasonChips([
    { kind: 'email', value: 'a@example.org', members: ['a', 'b'] },
    { kind: 'phone', value: '+1 415 555 0126', members: ['a', 'b'] },
    { kind: 'qr', members: ['a', 'b'] },
    { kind: 'name', members: ['a', 'b'], nameVariant: true },
  ])
  assert.deepEqual(
    chips.map((c) => c.text),
    ['Matched by personal email', 'Matched by phone', 'Matched by QR', 'Likely same name (variant/OCR)'],
  )
  assert.deepEqual(
    chips.map((c) => c.weak),
    [false, false, false, true],
  )
  assert.equal(chips[0].title, 'a@example.org')
})

test('weak reasons are marked: shared mailboxes, shared phones and OCR name variants', () => {
  const chips = groupReasonChips([
    { kind: 'role-email', value: 'info@example.org', members: ['a', 'b'], shared: true },
    { kind: 'phone', members: ['a', 'b'], shared: true },
    { kind: 'name', members: ['a', 'b'], nameVariant: true },
  ])
  assert.deepEqual(
    chips.map((c) => [c.text, c.weak]),
    [
      ['Same name + shared mailbox (review)', true],
      ['Matched by phone (shared office line, review)', true],
      ['Likely same name (variant/OCR)', true],
    ],
  )
  const elsewhere = groupReasonChips([{ kind: 'email', members: ['a', 'b'], shared: true }])
  assert.deepEqual(elsewhere.map((c) => [c.text, c.weak]), [['Matched by shared email (review)', true]])
})

test('a personal email and a shared mailbox both stay visible', () => {
  const chips = groupReasonChips([
    { kind: 'email', members: ['a', 'b'] },
    { kind: 'role-email', value: 'info@example.org', members: ['a', 'b'] },
  ])
  assert.deepEqual(
    chips.map((c) => c.text),
    ['Matched by personal email', 'Same name + shared mailbox (review)'],
  )
  // The UI separately flags that a weak reason is present.
  assert.equal(chips.some((c) => c.weak), true)
})

test('legacy reasons fall back to the same chips, unknown kinds are ignored', () => {
  assert.deepEqual(
    groupReasonChips(undefined, ['email', 'phone', 'name-variant']).map((c) => c.text),
    ['Matched by personal email', 'Matched by phone', 'Likely same name (variant/OCR)'],
  )
  assert.deepEqual(groupReasonChips(undefined, ['shared-email', 'role-email', 'shared-phone']).map((c) => c.text), [
    'Matched by shared email (review)',
    'Same name + shared mailbox (review)',
    'Matched by phone (shared office line, review)',
  ])
  assert.deepEqual(groupReasonChips([{ kind: 'mystery', members: ['a', 'b'] }]), [])
  assert.deepEqual(groupReasonChips([], []), [])
  assert.deepEqual(evidenceLabels([{ kind: 'email' }], ['phone']).map((l) => l.variant), ['email'])
})

test('member chips list the evidence linking that scan to another group member', () => {
  const evidence = [
    { kind: 'email', value: 'a@example.org', members: ['a', 'b', 'c'] },
    { kind: 'phone', value: '+1 415 555 0126', members: ['b', 'c'] },
    { kind: 'qr', members: ['a', 'b'] },
    { kind: 'name', members: ['a', 'b'], nameVariant: true },
  ]
  assert.deepEqual(
    memberReasonChips(evidence, 'b', ['a', 'b', 'c']).map((c) => [c.text, c.weak]),
    [
      ['Same email', false],
      ['Same phone', false],
      ['Same QR', false],
      ['Similar name (review)', true],
    ],
  )
  // A member that only shares the phone with another member gets just that.
  assert.deepEqual(
    memberReasonChips(evidence, 'c', ['a', 'b', 'c']).map((c) => c.text),
    ['Same email', 'Same phone'],
  )
  // Evidence that names one card in a group where it has no peer is ignored.
  assert.deepEqual(memberReasonChips([{ kind: 'email', members: ['c'] }], 'c', ['c']), [])
  assert.deepEqual(memberReasonChips(undefined, 'b', ['a', 'b']), [])
})

test('repeated evidence collapses to one chip but keeps both values for the tooltip', () => {
  const chips = groupReasonChips([
    { kind: 'email', value: 'a@example.org', members: ['a', 'b'] },
    { kind: 'email', value: 'alt@example.org', members: ['a', 'b'] },
  ])
  assert.equal(chips.length, 1)
  assert.equal(chips[0].text, 'Matched by personal email')
  assert.equal(chips[0].title, 'a@example.org · alt@example.org')
})
