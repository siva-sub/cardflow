import sharp from 'sharp'
import assert from 'node:assert/strict'
import { scenes } from './scenes.js'
import { locate, overlaps } from '../src/regions.js'
await scenes()
const cases = { one: 1, two: 2, angled: 2, document: 0, paper: 2, 'paper-one': 1, grid: 4 }
for (const [file, expected] of Object.entries(cases)) {
  for (const live of [false, true]) {
    const { data, info } = await sharp(`test-results/${file}.png`)
      .resize(live ? 550 : 1800)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const found = locate({ ...info, data }, null, live)
    assert.equal(found.length, expected, `${file} (${live ? 'camera' : 'upload'})`)
    for (const a of found) for (const b of found) if (a !== b) assert.equal(overlaps(a, b), false)
    console.log(
      file,
      live ? 'camera' : 'upload',
      found.length,
      found.map((q) =>
        q
          .map(
            ({ x, y }) => Math.round((x / info.width) * 100) + ',' + Math.round((y / info.height) * 100),
          )
          .join(' '),
      ),
    )
  }
}
