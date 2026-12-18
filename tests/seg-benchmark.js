// Offline segmentation benchmark. Both methods receive the same decoded, unlabelled JPEG.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { site } from './site.js'
import { challenge } from './seg-challenge.js'
import { audit } from './seg-audit.js'
import { themes, plans, reverse, draw, images } from './seg-reference.js'
import { scoreFrame, summarizeSet } from './seg-metrics.js'
import assert from 'node:assert/strict'

const out = '.cache/card-seg/' + (process.argv.includes('--first') ? 'initial' : 'evaluated')
await mkdir(out, { recursive: true })
const bytes = await readFile(process.argv[2] || 'models/segments/cards.onnx')
const module = await build({
  stdin: {
    contents: [
      "export {locate} from './src/regions.js'",
      "export {tensorFor} from './src/field-boxes.js'",
      "export {decodeCardMasks} from './src/card-masks.js'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  globalName: 'scanner',
  format: 'iife',
})
const groups = {
  negative: 'negative',
  single: 'single',
  apart: 'separate',
  tilted: 'separate',
  grid: 'separate',
  touching: 'touching',
  light: 'overlap',
  deep: 'overlap',
  crossed: 'overlap',
  fan: 'overlap',
}
const sources = await images()
await site(async (page, url) => {
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  await page.reload()
  await page.addScriptTag({ content: module.outputFiles[0].text })
  const details = await page.evaluate(
    async ({ sources, model }) => {
      window.images = await Promise.all(
        sources.map((s) => createImageBitmap(new Blob([Uint8Array.fromBase64(s)]))),
      )
      const ort = (window.ort = await import('./ort.wasm.min.mjs'))
      ort.env.wasm.numThreads = 1
      ort.env.wasm.wasmPaths = new URL('./', location.href).href
      ort.env.logLevel = 'error'
      const bytes = Uint8Array.fromBase64(model)
      const t = performance.now()
      window.detector = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] })
      return { ua: navigator.userAgent, version: ort.env.versions.web, ms: performance.now() - t }
    },
    { sources, model: bytes.toString('base64') },
  )
  details.bytes = bytes.length
  details.gzip = gzipSync(bytes).length
  console.log(details)
  const predict = async (jpeg) =>
    page.evaluate(async (str) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.fromBase64(str)]))
      const { width, height } = bmp
      const c = new OffscreenCanvas(width, height).getContext('2d')
      c.drawImage(bmp, 0, 0)
      bmp.close()
      const image = c.getImageData(0, 0, width, height)
      const start = performance.now()
      const quads = scanner.locate(image, null, false)
      const mid = performance.now()
      const { input, ...transform } = scanner.tensorFor(c.canvas, ort)
      const outputs = await detector.run({ [detector.inputNames[0]]: input })
      const masks = scanner.decodeCardMasks(Object.values(outputs), { ...transform, width, height })
      const end = performance.now()
      return {
        quads,
        seg: { ...masks, labels: masks.labels.toBase64() },
        cfMs: mid - start,
        segMs: end - mid,
      }
    }, jpeg)
  for (const name of ['one', 'two', 'angled'])
    await predict((await readFile('test-results/' + name + '.png')).toString('base64'))
  const all = []
  for (const set of ['original', 'reverse', 'challenge', 'audit']) {
    const batch = []
    if (set === 'challenge' || set === 'audit') {
      for (const { bytes, ...meta } of await (set === 'audit' ? audit() : challenge()))
        batch.push({ ...meta, jpeg: bytes.toString('base64') })
    } else
      for (const [variant, theme] of themes.entries())
        for (const [name, plan] of Object.entries(set === 'original' ? plans : reverse)) {
          const item = await page.evaluate(draw, {
            theme,
            variant,
            name,
            plan,
            flip: set === 'reverse',
          })
          batch.push({ ...item, group: groups[name], key: theme + '-' + name })
        }
    const rows = []
    for (const { jpeg, ...frame } of batch) {
      const result = await predict(jpeg)
      const { cfMs, segMs } = result
      const scored = scoreFrame(frame, result.quads, result.seg)
      const summary = {
        key: frame.key,
        group: frame.group,
        n: frame.truth.length,
        ...scored,
        cfMs,
        segMs,
      }
      rows.push(summary)
      await writeFile(
        `${out}/${set}-${frame.key}.json`,
        JSON.stringify({ ...frame, ...result, summary, jpeg }),
      )
    }
    assert.equal(new Set(rows.map((r) => r.key)).size, rows.length)
    const table = summarizeSet(rows)
    console.log(set)
    console.table(table)
    for (const key of ['cfMs', 'segMs']) {
      const times = rows.map((r) => r[key]).sort((a, b) => a - b),
        h = times.length / 2
      console.log(
        key,
        'median',
        (times[Math.floor(h)] + times[Math.ceil(h) - 1]) / 2,
        'p95',
        times[Math.ceil(times.length * 0.95) - 1],
      )
    }
    all.push({ set, table, rows })
  }
  await writeFile(`${out}/summary.json`, JSON.stringify({ details, all }, null, 2))
})
