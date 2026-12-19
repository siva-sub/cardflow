// node tests/shadow-ocr.js (defaults to dist) or node tests/shadow-ocr.js path/to/other-build
// Pass --rest for all other fixtures, including four negatives.
// Only the browser assets change; both runs use the same local extract() as contact-benchmark.
// SHADOW_DEBUG=1 also saves the synthetic JPEGs and OCR details under .cache/shadow-ocr/.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import sharp from 'sharp'
import { extract } from '../src/contacts.js'
import { contactScenes } from './contact-scenes.js'
import { site } from './site.js'

const rest = process.argv.includes('--rest')
const root = process.argv.slice(2).find((arg) => arg !== '--rest') ?? 'dist'
const debug = process.env.SHADOW_DEBUG && join('.cache/shadow-ocr', basename(resolve(root)))
if (debug) await mkdir(debug, { recursive: true })

// Eight dark and eight light cards, including tiny, international and two-column layouts.
const primary = [1, 3, 12, 14, 24, 25, 28, 32, 33, 40, 41, 42, 50, 51, 59, 60]
const lighting = ['control', 'soft', 'hard', 'dim']
const fields = ['name', 'title', 'phone', 'email', 'website']

// Keep the cast shadow's location and depth paired; only its penumbra changes.
function illuminate({ data, info }, light, i) {
  const { width, height, channels } = info
  const pixels = Buffer.from(data)
  const side = i % 2 ? 1 : -1
  const center = 0.23 + 0.04 * (i % 9)
  const slope = 0.15 * ((i % 7) - 3)
  const spread = light === 'soft' ? 0.42 : 0.014
  if (light !== 'control') {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width,
          v = y / height
        const k = (y * width + x) * channels
        if (light === 'dim') {
          // Warm, weak light falling off from one corner.
          const d2 = (side > 0 ? u : 1 - u) ** 2 + (i % 3 ? v : 1 - v) ** 2
          const gain = 0.28 + 0.46 * Math.exp(-2.3 * d2)
          pixels[k] = Math.round(data[k] * gain * 1.05)
          pixels[k + 1] = Math.round(data[k + 1] * gain)
          pixels[k + 2] = Math.round(data[k + 2] * gain * 0.91)
        } else {
          // Cool ambient light remains on the shaded side of the diagonal.
          const distance = side * (u - center + slope * (v - 0.5))
          const t = Math.max(0, Math.min(1, 0.5 + distance / spread))
          const shade = t * t * (3 - 2 * t)
          pixels[k] = Math.round(data[k] * (1 - 0.67 * shade))
          pixels[k + 1] = Math.round(data[k + 1] * (1 - 0.62 * shade))
          pixels[k + 2] = Math.round(data[k + 2] * (1 - 0.55 * shade))
        }
      }
    }
  }
  // One identical extra JPEG generation for every variant, including control.
  return sharp(pixels, { raw: { width, height, channels } }).jpeg({ quality: 88 }).toBuffer()
}

function scan(page, jpeg) {
  return page.evaluate(
    (s) =>
      new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Reader timeout')), 30000)
        window.reader.onerror = (e) => reject(new Error(e.message))
        window.reader.onmessage = ({ data }) => {
          clearTimeout(timeout)
          resolve(data)
        }
        window.reader.postMessage({
          blob: new Blob([Uint8Array.fromBase64(s)], { type: 'image/jpeg' }),
        })
      }),
    jpeg.toString('base64'),
  )
}

function normalize(k, value) {
  if (k === 'phone') return value.replace(/[^+0-9]/g, '')
  if (k === 'website') return value.toLowerCase().replace(/^https?:\/\//, '')
  return value.toLowerCase()
}

const scenes = await contactScenes()
// The rest of the layouts include four non-contact controls.
const samples = rest ? [...scenes.keys()].filter((i) => !primary.includes(i)) : primary
const rows = []
await site(
  async (page, url) => {
    await page.goto(url)
    await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
    await page.context().setOffline(true)
    await page.evaluate(() => {
      window.reader = new Worker('./reader.js', { type: 'module' })
    })
    for (const i of samples) {
      const { bytes, ...truth } = scenes[i]
      const raw = await sharp(bytes).raw().toBuffer({ resolveWithObject: true })
      const paper = raw.data[1] < 128 ? 'dark' : 'light' // unprinted top-left corner
      let control
      for (const light of lighting) {
        const jpeg = await illuminate(raw, light, i)
        const { lines, qr, error, degrees } = await scan(page, jpeg)
        assert.ok(!error, `${truth.key} ${light}: ${error}`)
        const actual = extract(lines, qr)
        const hits = fields.filter((k) => normalize(k, actual[k]) === normalize(k, truth[k]))
        control ??= hits
        const lost = control.filter((k) => !hits.includes(k))
        const gained = hits.filter((k) => !control.includes(k))
        rows.push({ paper, light, hits, lost, gained, truth, actual, degrees, lines })
        if (debug) await writeFile(join(debug, `${truth.key}-${light}.jpg`), jpeg)
      }
    }
    await page.evaluate(() => window.reader.terminate())
  },
  (file) => readFile(join(root, file)),
)

if (debug) await writeFile(join(debug, 'results.json'), JSON.stringify(rows, null, 2))
console.log(root, 'exact matches; lost/gained are paired fields vs control')
const summary = []
for (const paper of ['all', 'dark', 'light']) {
  for (const light of lighting) {
    const subset = rows.filter((r) => r.light === light && (paper === 'all' || r.paper === paper))
    const scores = { paper, light, cards: subset.length }
    for (const k of fields) scores[k] = subset.filter((r) => r.hits.includes(k)).length
    for (const k of ['hits', 'lost', 'gained'])
      scores[k] = subset.reduce((n, r) => n + r[k].length, 0)
    summary.push(scores)
  }
}
console.table(summary)
if (rest) {
  const negatives = rows.filter((r) => !r.truth.phone)
  const extras = negatives.filter((r) => r.actual.phone || r.actual.email || r.actual.website)
  console.log(
    `Unexpected phone, email or website on ${extras.length} of ${negatives.length} non-contact images`,
  )
}
