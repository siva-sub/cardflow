import { readFile, writeFile } from 'node:fs/promises'
import { features, predict } from '../src/features.js'
import { lica } from './lica.js'
import { fitFields } from './fit-fields.js'

const json = async (file) => JSON.parse(await readFile(`.cache/kaggle/${file}.json`, 'utf8'))
const categories = ['other', 'company', 'title', 'name', 'address', 'email', 'phone', 'website']
async function rows(split) {
  const { annotations } = await json(`${split}/merged_annotations.coco`)
  const scans = await json(`${split}-ocr`)
  return scans.flatMap(({ id, lines }) => {
    const labels = annotations.filter((a) => a.image_id === id)
    return features(lines).map((vector, i) => {
      const { x, y, w, h } = lines[i]
      let target = 0,
        best = 0.5
      for (const {
        bbox: [a, b, c, d],
        category_id,
      } of labels) {
        const overlap = (p, q, u, v) => Math.max(0, Math.min(p + q, u + v) - Math.max(p, u))
        const ratio = (overlap(x, w, a, c) * overlap(y, h, b, d)) / (w * h)
        if (ratio > best) {
          best = ratio
          target = category_id
        }
      }
      return { vector, target }
    })
  })
}

// Regularized multinomial logistic regression. Fixed seed for reproducibility.
const training = await rows('train')
const baseline = process.argv.includes('--baseline')
const designRows = baseline ? [] : await lica()
console.log('Adding', designRows.length, 'manually labelled LICA lines')
training.push(...designRows)
const output = fitFields(training)
if (!baseline) await writeFile('models/card-fields.json', JSON.stringify(output) + '\n')
const validation = await rows('valid')
console.log(`${training.length} training lines, ${validation.length} validation lines`)
const results = categories.map(() => [0, 0])
for (const { vector, target } of validation) {
  const p = predict(vector, output)
  results[target][1]++
  if (p.indexOf(Math.max(...p)) === target) results[target][0]++
}
console.table(
  Object.fromEntries(categories.map((k, i) => [k, { correct: results[i][0], total: results[i][1] }])),
)
console.log(
  'Total correct',
  results.reduce((n, r) => n + r[0], 0),
)
