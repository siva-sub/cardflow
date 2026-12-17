import { test } from 'node:test'
import assert from 'node:assert/strict'
import { csvRows, extract, groups, normalize, parseCode, qrKind, vCards } from '../src/contacts.js'

test('standalone QR values are classified and decoded without inventing a contact', () => {
  const samples = [
    ['\ufeffbegin:vcard\nfn:Ming\nend:vcard', 'vCard', { name: 'Ming' }],
    ['mecard:N:Kim,Min;;', 'MECARD', { name: 'Min Kim' }],
    ['https://card.test/me', 'Link', { website: 'https://card.test/me' }],
    ['mailto:Jo%2Bwork@card.test?subject=Hi', 'Email', { email: 'Jo+work@card.test' }],
    ['tel:%2B44-20-1234-5678', 'Phone', { phone: '+44-20-1234-5678' }],
    ['mailto:bad%FF@card.test', 'Email', { email: 'bad%FF@card.test' }],
    ['javascript:alert(1)', 'Text', {}],
    ['BEGIN:VCARDIFF', 'Text', {}],
    [null, 'Text', {}],
  ]
  for (const [raw, kind, fields] of samples) {
    assert.equal(qrKind(raw), kind)
    assert.deepEqual(parseCode(raw), fields)
  }
})

test('vCard 2.1 decodes UTF-8 quoted-printable soft breaks and escaped delimiters', () => {
  const raw = [
    'BEGIN:VCARD',
    'VERSION:2.1',
    'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:D=C3=ADaz;Zo=C3=',
    '=AB;Ana;Dr.;',
    'ORG;ENCODING=QUOTED-PRINTABLE:Company=3B Co;R=26D',
    'NOTE;ENCODING=QUOTED-PRINTABLE:one=0D=0Atw=',
    ' o',
    'TEL;WORK;FAX:+65 6123 4567',
    'END:VCARD',
  ].join('\r\n')
  const fields = extract([], [raw])
  assert.equal(fields.name, 'Dr. Zoë Ana Díaz')
  assert.equal(fields.company, 'Company; Co · R&D')
  assert.equal(fields.notes, 'one\ntwo')
  const vcf = vCards([{ fields, qr: [raw] }])
  assert.ok(vcf.includes('N:Díaz;Zoë;Ana;Dr.;\r\n'))
  assert.ok(vcf.includes('TEL;TYPE=WORK,FAX:+6561234567'))
  assert.deepEqual(normalize(parseCode(vcf)), fields)
})

const raw = [
  'BEGIN:VCARD',
  'VERSION:4.0',
  'N:van der Lee;Aina;Sue;Dr.;III',
  'FN:Aina van',
  '\t der Lee',
  'item1.TEL;TYPE="work,voice";VALUE=uri:tel:%2B1-415-555-0160;ext=7',
  'item2.TEL;TYPE=cell:(415) 555-0117',
  'EMAIL:mailto:Aina%2BLees@company.example?subject=hello',
  'EMAIL:second@example.com',
  'TITLE:Director\\, Sales',
  'ADR:;;42 Main\\; Floor 4;Cupertino;CA;95014;USA',
  'URL:https://company.example/',
  'NOTE:First\\n\\nSecond\\; path C:\\\\team',
  'END:VCARD',
].join('\n')

test('vCard 4.0 fields survive grouping and export, including multiple typed numbers', () => {
  const fields = extract([{ text: 'Wrong Person' }], [raw], 'US')
  assert.equal(fields.name, 'Aina van der Lee')
  assert.equal(fields.title, 'Director, Sales')
  assert.equal(fields.address, '42 Main; Floor 4, Cupertino, CA, 95014, USA')
  assert.equal(fields.phone, '+14155550160 ext. 7\n+14155550117')
  assert.equal(fields.email, 'aina+lees@company.example\nsecond@example.com')
  assert.equal(fields.notes, 'First\n\nSecond; path C:\\team')
  const card = { fields, qr: [raw] }
  const vcf = vCards(groups([card, card], 'US'))
  assert.ok(vcf.includes('N:van der Lee;Aina;Sue;Dr.;III'))
  assert.ok(vcf.includes('TEL;TYPE=WORK,VOICE:+14155550160 ext. 7'))
  assert.ok(vcf.includes('TEL;TYPE=CELL:+14155550117'))
  assert.deepEqual(normalize(parseCode(vcf)), fields)
})

test('edits win over original QR values and cannot inject VCF properties', () => {
  const fields = normalize({
    name: 'Alex de Silva',
    phone: '+14155550117\n+14155550199',
    notes: 'Changed\r\nEND:VCARD\rBEGIN:VCARD\nTEL:1234',
  })
  const vcf = vCards([{ fields, qr: [raw] }])
  assert.ok(vcf.includes('N:;Alex de Silva;;;'))
  assert.ok(vcf.includes('TEL;TYPE=CELL:+14155550117\r\nTEL:+14155550199'))
  assert.doesNotMatch(vcf, /Aina|WORK,VOICE|EMAIL:|First|ADR;|URL:/)
  assert.equal(vcf.match(/^BEGIN:VCARD$/gm).length, 1)
  assert.equal(vcf.match(/^END:VCARD$/gm).length, 1)
  assert.equal(parseCode(vcf).notes, 'Changed\nEND:VCARD\nBEGIN:VCARD\nTEL:1234')
})

test('MECARD splits only unescaped delimiters and retains repeated fields', () => {
  const qr =
    'MECARD:N:Lopez\\, Sr.,Cam;NOTE:one\\;two\\\\;TEL:12345678;TEL:87654321;EMAIL:a@b.co;EMAIL:b@b.co;;'
  const fields = extract([], [qr])
  assert.equal(fields.name, 'Cam Lopez, Sr.')
  assert.equal(fields.notes, 'one;two\\')
  assert.equal(fields.phone, '12345678\n87654321')
  assert.equal(fields.email, 'a@b.co\nb@b.co')
  assert.deepEqual(extract([], [vCards([{ fields, qr: [qr] }])]), fields)
})

test('unknown or broken properties cannot override fields after END:VCARD', () => {
  const qr = 'BEGIN:VCARD\nVERSION:3.0\nBROKEN\nORG:Card Co\nTEL;TYPE=BAD:12345678\nEND:VCARD\nFN:Fake'
  const fields = extract([], [qr])
  assert.equal(fields.name, '')
  const vcf = vCards([{ fields, qr: [qr] }])
  assert.ok(vcf.includes('FN:Card Co\r\nN:;;;;\r\n'))
  assert.doesNotMatch(vcf, /TYPE=BAD|Fake/)
})

test('shared CSV serializer preserves BOM, escaping and formula protection', () => {
  assert.equal(
    csvRows([
      ['a"b', '=2+2'],
      [1, null],
    ]),
    '\ufeff"a""b","\'=2+2"\r\n"1",""',
  )
})
