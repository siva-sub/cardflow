// Seeded, fictional OCR rows. No address book or user photographs are needed.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import shipped from '../models/contact-lines.json' with { type: 'json' }
import { contactFeatures, predict } from '../src/features.js'
import { fitFields } from './fit-fields.js'

function rows(count, seed, audit = false) {
  const pick = (...v) =>
    v[((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % v.length]
  const rows = []
  for (let i = 0; i < count; i++) {
    const digits = String(10000000 + (seed % 90000000))
    const label = pick('', '', 'M ', 'T:', 'Mobile ', 'Tel: ', 'Phone ', 'F ', 'Office ')
    const code = audit ? pick(31, 46, 81, 351, 971) : pick(1, 33, 44, 49, 61, 65, 86, 91, 852)
    const host =
      pick('orbital', 'nova-5', 'river', 'lab', 'green.works') +
      pick('.', '.', '.', ' . ', '') +
      (audit ? pick('nl', 'se', 'ae') : pick('sg', 'example', 'co.uk', 'de'))
    const local = audit
      ? pick('harper.j', 'inbox', 'kai_l')
      : pick('jules', 'info', 'r.li', 'contact', 'jay+k', 'v_liu')
    const tel =
      label +
      pick('+', '+', '+ ', '*', '»', '', '00', '-') +
      code +
      pick(' ', '-', '') +
      digits.slice(0, 4) +
      pick(' ', '.', '') +
      digits.slice(4)
    const mail =
      pick('', '', 'E ', 'E: ', 'Email ', 'Mail: ') +
      local +
      pick('@', '@', '@', ' @ ', '®', '&', '', 'a') +
      host
    const web = pick('https://', '', 'W ', 'Web: ', 'www.', 'W www.') + host
    const other = pick(
      '7 East Rd, Unit 22',
      'Room 9.14',
      'Building @ City Park',
      'North Tower #09-18',
      'Berlin 10115',
      'Hub@Market',
      'Studio 4',
      'Atrium @ Offices',
      'T. Green',
      'M Lee',
      'E Shaw',
      'Technical Director',
      'Ref: ' + digits,
      'Tax ID ' + digits,
      '2025-09-25',
      'Meeting ID ' + digits,
      'Customer service',
    )
    const samples = [other, tel, mail, web].map((text, k) => ({
      text,
      x: k === 0 ? pick(4, 20) : 5,
      y: k * 14,
      h: 10,
    }))
    const context = pick(samples, samples, samples, [])
    samples.forEach((line, target) => rows.push({ vector: contactFeatures(line, context), target }))
  }
  return rows
}
const training = rows(3000, 3199)
const weights = fitFields(training, 4)
const test = rows(500, 12791, true)
const matrix = Array.from({ length: 4 }, () => [0, 0, 0, 0])
for (const { vector, target } of test) {
  const p = predict(vector, weights)
  matrix[target][p.indexOf(Math.max(...p))]++
}
console.log(
  training.length,
  'training lines; synthetic holdout confusion matrix: other / phone / email / website',
  matrix,
)
if (process.argv.includes('--check')) assert.deepEqual(weights, shipped)
if (process.argv.includes('--write'))
  await writeFile('models/contact-lines.json', JSON.stringify(weights) + '\n')
