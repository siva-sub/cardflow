// Fictional tests for the targeted hard-card OCR retry: trigger rules and
// field-level merge. No real card data, names, companies or contact details.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  needsAlternateOcr,
  fieldConfidence,
  repairName,
  repairAI,
  latinPart,
  recoverAltName,
  repairWebsite,
  repairEmailDomain,
  logoish,
  mergeAlternateFields,
} from '../src/field-ensemble.js'

const line = (text, confidence = 0.98, x = 0, y = 0, w = 200, h = 40) => ({ text, confidence, x, y, w, h })
const fields = (over = {}) => ({
  name: 'Alex Lee',
  title: 'Software Engineer',
  company: 'Forest Labs',
  phone: '+44 20 7946 0123',
  email: 'alex@forest.example',
  website: 'https://forest.example',
  address: '1 Forest Road, London 12345',
  notes: '',
  ...over,
})

test('normal and bilingual cards do not trigger alternates', () => {
  assert.deepEqual(needsAlternateOcr(fields(), [line('Alex Lee'), line('Forest Labs')]), {
    triggered: false,
    reasons: [],
  })
  // Bilingual names with their script part are valid.
  assert.equal(needsAlternateOcr(fields({ name: 'Lin Qiao Wei 林小美' }), []).triggered, false)
  assert.equal(needsAlternateOcr(fields({ name: '김민수 Kim Minsoo' }), []).triggered, false)
  // Several printed websites: one matching the email domain is enough.
  assert.equal(
    needsAlternateOcr(
      fields({ email: 'lena@nipa.example', website: 'https://www.kicc.example\nhttps://www.nipa.example' }),
      [],
    ).triggered,
    false,
  )
  // A long programme-page URL is not treated as a domain mismatch.
  assert.equal(
    needsAlternateOcr(
      fields({ email: 'info@a2t.example', website: 'https://www.invest.example/en/supports/access.html' }),
      [],
    ).triggered,
    false,
  )
  // Korean addresses are not flagged for a missing Latin postcode.
  assert.equal(
    needsAlternateOcr(fields({ address: '서울 금천구 가산디지털2로 83, 7F, Seoul, Korea' }), [line('08504')]).triggered,
    false,
  )
  // A card with no email/phone is not retried by itself (alt passes re-read the
  // same lines and did not recover anything on the private hard card).
  assert.equal(needsAlternateOcr(fields({ email: '', phone: '', company: 'Zed MCEO' }), []).triggered, false)
})

test('suspicious cards trigger the alternate passes', () => {
  assert.ok(
    needsAlternateOcr(fields({ email: 'alex@gmail.com', website: 'https://forest.example' }), []).reasons.includes(
      'email-website-mismatch',
    ),
  )
  assert.ok(needsAlternateOcr(fields({ name: 'Min Seo Han 与' }), []).reasons.includes('name-trailing-cjk'))
  assert.ok(needsAlternateOcr(fields({ title: 'Al Market Insights | Growth' }), []).reasons.includes('title-fragment'))
  assert.ok(needsAlternateOcr(fields({ title: 'SCX Laboratory Manager' }), []).reasons.includes('title-fragment'))
  assert.ok(
    needsAlternateOcr(fields({ address: '1-2-3, Example, Example Univ.@enture, Aichi 466-0064, Japan' }), []).reasons.includes(
      'address-at-sign',
    ),
  )
  assert.ok(needsAlternateOcr(fields({ name: 'Zed' }), []).reasons.includes('name-short'))
  assert.ok(
    needsAlternateOcr(fields({ address: 'PO BOX 91, Australia' }), [line('PO BOX 91'), line('QLD 4504')]).reasons.includes(
      'address-postcode-missing',
    ),
  )
})

test('repair helpers: name join, AI I/l, Latin part, website domain glyph', () => {
  assert.equal(repairName('Mira nQHansen'), 'Miran Q Hansen')
  assert.equal(repairName('Zed'), 'Zed')
  assert.equal(repairName('McDonald'), 'McDonald')
  assert.equal(repairAI('Al Market Insights | Growth'), 'AI Market Insights | Growth')
  assert.equal(repairAI('Al Biz. Transformation Unit'), 'AI Biz. Transformation Unit')
  assert.equal(repairAI('Advancing Al for a better life'), 'Advancing AI for a better life')
  assert.equal(repairAI('Al Smith'), 'Al Smith')
  assert.equal(latinPart('Min Seo Han 한민서'), 'Min Seo Han')
  assert.equal(latinPart('Min Seo Han 与'), 'Min Seo Han')
  assert.equal(repairWebsite('https://global.ine.example', 'mika@lne.example'), 'https://global.lne.example')
  assert.equal(repairWebsite('https://ngsearch.example', 'minseo@nsearch.example'), 'https://nsearch.example')
  assert.equal(repairWebsite('https://other.example', 'mika@lne.example'), 'https://other.example')
})

test('recoverAltName joins an adjacent lowercase continuation box only', () => {
  const rows = [line('Mira', 0.6, 35, 58, 80, 40), line('nQHansen', 0.7, 170, 44, 110, 40), line('Director', 0.9, 35, 118)]
  assert.equal(recoverAltName(rows, 'Mira'), 'Miran Q Hansen')
  // A separate lowercase word that is not on the same row is not joined.
  assert.equal(recoverAltName([line('Mira', 0.6, 35, 58, 80, 40), line('works', 0.9, 35, 500, 80, 40)], 'Mira'), '')
})

test('fieldConfidence follows the OCR lines that carry the value', () => {
  const lines = [line('14 North Marbel Street #01-02', 0.93), line('Singapore 000826', 0.95), line('Other line', 0.4)]
  assert.ok(Math.abs(fieldConfidence('14 North Marbel Street #01-02, Singapore 000826', lines) - 0.94) < 1e-9)
  assert.equal(fieldConfidence('unrelated', lines), 0)
})

test('merge fixes wrong address (street/city words) and near-duplicate notes; keeps primary otherwise', () => {
  const primary = fields({
    name: 'Kiran Prasad',
    company: 'Example Pte Ltd',
    email: 'kiranprasad@gmail.com',
    website: 'https://www.nightowl.example',
    address: '14 North Marbel Street #01-02 Mezzanine, Ihe Riverside Singapore 000826',
    notes: 'The Lantern Room by Night Owl',
  })
  const altV6 = {
    ...primary,
    address: '14 North Marble Street #01-02 Mezzanine, The Riverside Singapore 000826',
    notes: 'The Lantern Room by Night Owl',
  }
  const altNeg = {
    ...primary,
    address: '14 North Marble Street #01-02 Mezzanine, The Ofishore Singapore 000826',
    notes: 'The Lantern Room by Night Owl',
  }
  const merged = mergeAlternateFields({
    primary,
    primaryLines: [line('14 North Marbel Street #01-02 Mezzanine', 0.93), line('Ihe Riverside Singapore 000826', 0.95)],
    alternates: [
      {
        kind: 'neg',
        lines: [line('14 North Marble Street #01-02 Mezzanine', 0.995), line('The Ofishore Singapore 000826', 0.995)],
        fields: altNeg,
      },
      {
        kind: 'v6s-all',
        lines: [line('The Riverside Singapore 000826', 0.99), line('14 North Marble Street #01-02 Mezzanine', 0.99)],
        fields: altV6,
      },
    ],
  })
  assert.equal(merged.fields.address, altV6.address)
  assert.ok(merged.used.includes('address:v6s-all'))
  assert.equal(merged.fields.name, primary.name)
  assert.equal(merged.fields.company, primary.company)
  assert.equal(merged.fields.notes, primary.notes)
})

test('merge repairs split name, wrong address/email and keeps company/notes rules', () => {
  const primary = fields({
    name: 'Zed',
    title: 'Managing Director',
    company: 'MERIDIAN FREIGHT PTYLTD',
    email: 'merdidt@example.com',
    website: 'https://www.meridian.example',
    address: 'PO BOX 91, Riverton, QLD 456, Australia',
    notes: 'ABN: 261 284 804\nDEALER LIC #50000397',
  })
  const altNeg = {
    ...primary,
    name: 'Mira',
    company: 'FREIGHT PTY LTD',
    email: 'meridian@example.com',
    website: 'https://iteridian.example',
    address: 'PO BOX 91, Riverton, QLD 4504, Australia',
    notes: 'ABN: 261 234 304 73\nDEALER LIC 450000397',
  }
  const merged = mergeAlternateFields({
    primary,
    primaryLines: [line('Zed', 0.67), line('merdidt@example.com', 0.98), line('QLD 456', 0.96)],
    alternates: [
      {
        kind: 'neg',
        lines: [
          line('nQHansen', 0.7, 170, 44, 110, 40),
          line('Mira', 0.6, 35, 58, 80, 40),
          line('meridian@example.com', 0.97),
          line('PO BOX 91', 0.98, 23, 339, 120, 40),
          line('Riverton', 0.98, 19, 407, 90, 40),
          line('QLD 4504', 0.97, 19, 474, 90, 40),
          line('Australia', 0.98, 15, 545, 100, 40),
        ],
        fields: altNeg,
      },
    ],
  })
  assert.equal(merged.fields.name, 'Miran Q Hansen')
  assert.equal(merged.fields.email, 'meridian@example.com')
  assert.equal(merged.fields.address, altNeg.address)
  assert.equal(merged.fields.company, primary.company)
  assert.equal(merged.fields.phone, primary.phone)
  // OCR variants of the same ABN/licence labels do not pile up as extra notes.
  assert.equal(merged.fields.notes, primary.notes)
})

test('company merge keeps a primary legal heading that already contains the alternative', () => {
  const primary = fields({ company: 'MERIDIAN FREIGHT PTYLTD', notes: '' })
  const alt = {
    ...primary,
    company: 'FREIGHT PTY LTD',
    name: 'Mira nQHansen',
  }
  const merged = mergeAlternateFields({
    primary,
    primaryLines: [line('MERIDIAN FREIGHT PTYLTD', 0.96), line('MERIDIAN', 0.99)],
    alternates: [
      {
        kind: 'neg',
        lines: [line('FREIGHT PTY LTD', 0.99), line('Mira', 0.6, 35, 58, 80, 40), line('nQHansen', 0.7, 170, 44, 110, 40)],
        fields: alt,
      },
    ],
  })
  assert.equal(merged.fields.company, 'MERIDIAN FREIGHT PTY LTD')
})

test('merge fixes trailing-CJK name, AI title, website/email glyph, D&O address and adds Korean alias', () => {
  const primary = fields({
    name: 'Min Seo Han 与',
    title: 'Al Market Insights | Growth',
    company: 'Northstar AI Research',
    email: 'minseohan@nsearch.example',
    website: 'https://ngsearch.example',
    address: 'D8O Park Building, 12, Example-ro, Example-gu, Seoul 07789, Korea',
    notes: 'Al Biz. Transformation Unit\nAdvancing Al for a better life',
  })
  const altClean = {
    ...primary,
    name: 'Min Seo Han',
    website: 'https://nsearch.example',
    address: 'D&O Park Building, 12, Example-ro, Example-gu, Seoul 07789, Korea',
    notes: 'Advancing Al for a better life',
  }
  const altNeg = { ...altClean, name: 'Min Seo Han 한민서', website: 'https://ngsearch.example' }
  const merged = mergeAlternateFields({
    primary,
    primaryLines: [line('Min Seo Han与', 0.86), line('D8O Park Building, 12, Example-ro,', 0.97)],
    alternates: [
      {
        kind: 'neg',
        lines: [line('Min Seo Han 한민서', 0.92), line('D&O Park Building, 12, Example-ro,', 0.98)],
        fields: altNeg,
      },
      {
        kind: 'v6s-all',
        lines: [line('Min Seo Han', 1.0), line('D&O Park Building, 12, Example-ro,', 0.99), line('ngsearch.example', 0.97)],
        fields: altClean,
      },
    ],
  })
  assert.equal(merged.fields.name, 'Min Seo Han')
  assert.equal(merged.fields.title, 'AI Market Insights | Growth')
  assert.equal(merged.fields.website, 'https://nsearch.example')
  assert.equal(merged.fields.address, altClean.address)
  assert.match(merged.fields.notes, /한민서/)
  assert.match(merged.fields.notes, /AI Biz\. Transformation Unit/)
  assert.match(merged.fields.notes, /Advancing AI for a better life/)
})

test('phone is replaced only when the primary set is empty or invalid', () => {
  const primary = fields({ phone: '422.10.9999.8736' })
  const alt = { ...primary, phone: '+82 10 9999 8736' }
  const invalid = mergeAlternateFields({
    primary,
    primaryLines: [line('422.10.9999.8736', 0.84)],
    alternates: [{ kind: 'neg', lines: [line('+82 10 9999 8736', 0.96)], fields: alt }],
  })
  assert.equal(invalid.fields.phone, alt.phone)
  const validPrimary = fields({ phone: '+44 20 7946 0123' })
  const validAlt = { ...validPrimary, phone: '+44 20 9999 0000' }
  const kept = mergeAlternateFields({
    primary: validPrimary,
    primaryLines: [line('+44 20 7946 0123', 0.98)],
    alternates: [{ kind: 'neg', lines: [line('+44 20 9999 0000', 0.99)], fields: validAlt }],
  })
  assert.equal(kept.fields.phone, validPrimary.phone)
})

test('valid primary fields are never replaced by weaker alternatives', () => {
  const primary = fields({ notes: 'Existing note' })
  const alt = {
    ...primary,
    name: 'Alex Lee Jr',
    title: 'Lead Engineer',
    company: 'Forest Labs Ltd',
    phone: '+44 20 9999 0000',
    email: 'other@forest.example',
    website: 'https://forest.example',
    address: '1 Forest Road, London 12345',
    notes: 'Different note',
  }
  const { fields: merged } = mergeAlternateFields({
    primary,
    primaryLines: [line('Alex Lee', 0.99), line('Forest Labs', 0.99), line('alex@forest.example', 0.99)],
    alternates: [{ kind: 'neg', lines: [line('Alex Lee Jr', 0.8), line('Other', 0.5)], fields: alt }],
  })
  // Only notes may grow (union); every other field keeps the valid primary.
  const { notes: _m, ...rest } = merged
  const { notes: _p, ...primaryRest } = primary
  assert.deepEqual(rest, primaryRest)
  assert.match(merged.notes, /Existing note/)
})


test('repairEmailDomain repairs one-glyph domains only with unanimous readings and strong evidence', () => {
  const fields = { name: 'Mira Hansen', company: 'VEGA Innovation Hub', website: 'https://www.vega.org' }
  const ocr = 'mira.hansen@tegaih.org'
  assert.equal(repairEmailDomain(ocr, fields, [ocr, ocr]), 'mira.hansen@vegaih.org')
  // All readings must agree on the OCR domain.
  assert.equal(repairEmailDomain(ocr, fields, [ocr, 'mira.hansen@tjsih.org']), ocr)
  // A role mailbox is not a person's name; no repair.
  assert.equal(repairEmailDomain('info@tegaih.org', fields, ['info@tegaih.org']), 'info@tegaih.org')
  // Unrelated domains are never guessed (gmail + a different company website).
  const other = { name: 'Alex Lee', company: 'Forest Labs', website: 'https://forest.example' }
  assert.equal(repairEmailDomain('alex@gmail.com', other, ['alex@gmail.com']), 'alex@gmail.com')
  // Already-correct / matching domains stay unchanged.
  assert.equal(repairEmailDomain('mira.hansen@vegaih.org', fields, ['mira.hansen@vegaih.org']), 'mira.hansen@vegaih.org')
  assert.equal(
    repairEmailDomain('mira.hansen@vega.org', fields, ['mira.hansen@vega.org']),
    'mira.hansen@vega.org',
  )
})

test('logoish recognises symbol/garble logos but keeps real short or symbol-prefixed names', () => {
  assert.equal(logoish('>VEGA'), true)
  assert.equal(logoish('VEGAnnovation'), true)
  assert.equal(logoish('VEGA Innovation Hub'), false)
  assert.equal(logoish('→Quest'), false)
  assert.equal(logoish('M&G Investments'), false)
})

test('merge repairs a logo company, email domain and shorter address, and drops address lines from notes', () => {
  const primary = fields({
    name: 'Mira Hansen',
    title: 'Junior Product Owner',
    company: '>VEGA',
    email: 'mira.hansen@tegaih.org',
    website: 'https://www.vega.org',
    address: '1 Example Park, #02-01, (Office Suite #03-46/49/33), Singapore 000212',
    notes: '',
  })
  const altClean = {
    ...primary,
    company: 'VEGA Innovation Hub',
    address:
      '1 Example Park, #02-01, Example Commons, VEGA Innovation Hub, (Office Suite #03-46/49/33), Singapore 000212',
    notes: 'Example Commons',
  }
  const merged = mergeAlternateFields({
    primary,
    primaryLines: [
      line('>VEGA', 0.74),
      line('1 Example Park, #02-01', 0.96),
      line('mira.hansen@tegaih.org', 0.99),
      line('(Office Suite #03-46/49/33)', 0.96),
      line('Singapore 000212', 0.99),
    ],
    alternates: [
      {
        kind: 'v6s-all',
        lines: [
          line('VEGA Innovation Hub', 0.99),
          line('1 Example Park, #02-01', 0.99),
          line('Example Commons', 0.98),
          line('(Office Suite #03-46/49/33)', 0.99),
          line('Singapore 000212', 0.99),
        ],
        fields: altClean,
      },
      {
        kind: 'neg',
        lines: [line('VEGA Innovation Hub', 0.97), line('1 Example Park, #02-01', 0.99)],
        fields: { ...altClean, notes: '', address: '1 Example Park, #02-01, (Office Suite #03-46/49/33), Singapore 000212' },
      },
    ],
  })
  assert.equal(merged.fields.company, 'VEGA Innovation Hub')
  assert.equal(merged.fields.email, 'mira.hansen@vegaih.org')
  assert.equal(merged.fields.address, altClean.address)
  assert.equal(merged.fields.notes, '')
  assert.ok(merged.used.includes('company:v6s-all') || merged.used.includes('company:neg'))
})

test('address merge never replaces a complete primary with a shorter alternative sharing a postcode', () => {
  const full = '1 Example Park, #02-01, Example Commons, VEGA Innovation Hub, (Office Suite #03-46/49/33), Singapore 000212'
  const short = '1 Example Park, #02-01, (Office Suite #03-46/49/33), Singapore 000212'
  const primary = fields({ address: full })
  const alt = { ...primary, address: short }
  const { fields: merged } = mergeAlternateFields({
    primary,
    primaryLines: [line('1 Example Park, #02-01', 0.96), line('(Office Suite #03-46/49/33)', 0.96), line('Singapore 000212', 0.98)],
    alternates: [
      {
        kind: 'v6s-all',
        lines: [line(short, 0.995)],
        fields: alt,
      },
    ],
  })
  assert.equal(merged.address, full)
})
