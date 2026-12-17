import { readFile } from 'node:fs/promises'
import { features } from '../src/features.js'

// Lica World, LICA dataset (CC BY 4.0). Human field labels in component
// order; 0 = decorative, 1…7 follow the Kaggle COCO categories.
// https://huggingface.co/datasets/lica-world/lica-dataset
const tags = {
  '6liRHQlzFPeV0bb07f9q': '3',
  zKxTyW5JJ2tild2OeNoL: '32674',
  '21CevtuAqU3CVGHyEEKO': '3265441',
  nUIHmFsKEKvwOvpGrsUd: '71',
  '09IRN91ZN5uLTtvgf8FC': '65730',
  OPXZk8R1EN8vKwEmeUOr: '10',
  cuBisUHWHp1rAkj0cz2F: '645732',
  gWcM0QcKRcj5M5W9m0gQ: '1',
  MTU0TVWDgb9kp0vYP9F3: '1',
  fAGP3LyOwE9vWw3G3Ps5: '4665321',
  '4n6aDgWzvBFSnqYCxq9m': '100000',
  fyArgTbmJMfEdcTkbmdn: '32564100000',
  t5Ccy4bD89o9VygHEqBB: '10000032564',
  whDwefEiXbF18c2tNvMv: '100000',
  hbaQHY2PeHZjfchDexdO: '13',
  w34SokLxsMkVOQ5hgwoz: '326457',
  CTwmLhhv98XjGucAUt6s: '50671132',
  xK321PIASCjRBXyjctI0: '11',
  aS65lGU7piYBNPtzpOve: '33',
  lWHgOD3n8AqWtOH8qhaf: '324675',
  '0PHaFBUGdzsBi1mSm04O': '10',
  uESq2IdISx17rlyuDyKR: '356442',
  TcfNhc6mcU8WtMyv6IEl: '3',
  aWvFbAs5nrG5lh2BPWqz: '32654',
  TZND4N9W5vocCnG3Egfl: '10',
  oUpzghxUYHKQyXx4syiq: '326457',
  ZHQ03BQWNlmE5rwICJCi: '1112',
  pbPRWU2444g1TztBJV52: '33060570',
}

export async function lica() {
  const root = '.cache/lica/'
  const csv = await readFile(root + 'metadata.csv', 'utf8')
  const result = []
  for (const row of csv.trim().split('\n')) {
    const [img, id, category] = row.split(',')
    if (category !== 'Business Cards') continue
    const path = img.replace('images/', 'layouts/').replace('.png', '.json')
    const layout = JSON.parse(await readFile(root + path, 'utf8'))
    const lines = layout.components
      .filter((c) => c.type === 'TEXT')
      .flatMap((c) => {
        const parts = c.text.split('\n')
        const dy = parseFloat(c.height) / parts.length
        return parts.map((text, i) => ({
          text,
          x: parseFloat(c.left),
          y: parseFloat(c.top) + i * dy,
          w: parseFloat(c.width),
          h: Math.min(dy, parseFloat(c.fontSize)),
        }))
      })
    if (lines.length !== tags[id].length) throw new Error(`Check annotations for ${id}`)
    for (const [i, vector] of features(lines).entries()) {
      if (!vector.every(Number.isFinite)) throw new Error(`Invalid layout ${id}`)
      result.push({ vector, target: Number(tags[id][i]) })
    }
  }
  return result
}
