import { readFile } from 'node:fs/promises'
import { features, predict } from '../src/features.js'
import { fitFields } from './fit-fields.js'
import { lica } from './lica.js'
import { coverage } from '../src/visual-fields.js'

export const root = '.cache/yolo-compare'
export const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const classes = ['other', 'company', 'title', 'name', 'address', 'email', 'phone', 'website']

export async function splitData() {
  const sets = await readJson(`${root}/splits.json`)
  const source = new Map()
  for (const split of ['train', 'valid']) {
    const { annotations } = await readJson(`.cache/kaggle/${split}/merged_annotations.coco.json`)
    for (const item of await readJson(`.cache/kaggle/${split}-ocr.json`)) {
      const boxes = annotations.filter((a) => a.image_id === item.id)
      const targets = item.lines.map((line) => {
        let best = 0.5,
          label = 0
        for (const box of boxes) {
          const score = coverage(line, box.bbox)
          if (score > best) {
            best = score
            label = box.category_id
          }
        }
        return label
      })
      source.set(`${split}-${item.id}`, { ...item, boxes, targets, split })
    }
  }
  const data = {}
  for (const [part, examples] of Object.entries(sets)) {
    data[part] = examples.map(({ id, split, number }) => ({
      ...source.get(`${split}-${id}`),
      path: `.cache/yolo-fields/images/${split}/${String(number).padStart(5, '0')}.jpg`,
    }))
  }
  return data
}

export async function baseline(train) {
  const rows = train.flatMap(({ lines, targets }) =>
    features(lines).map((vector, i) => ({ vector, target: targets[i] })),
  )
  const weights = fitFields(rows.concat(await lica()))
  return (lines) => features(lines).map((v) => predict(v, weights))
}
