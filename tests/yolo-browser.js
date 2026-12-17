import { readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { site } from './site.js'
import { splitData, root } from './field-data.js'
import { fixtures } from './field-controls.js'

const names = process.argv.slice(2)
if (!names.length) throw Error('Specify at least one of: controls, yolo11n, yolo26n')
const data = await splitData()
const controls = await fixtures()
const helper = (
  await build({
    entryPoints: ['src/field-boxes.js'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'fieldOps',
  })
).outputFiles[0].text
function timing(values) {
  const v = values.slice(3).sort((a, b) => a - b)
  return {
    n: v.length,
    medianMS: +v[Math.floor(v.length / 2)].toFixed(2),
    p95MS: +v[Math.floor(v.length * 0.95)].toFixed(2),
  }
}
await site(async (page, url) => {
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  await page.reload()
  await page.addScriptTag({ content: helper })
  const version = await page.evaluate(async () => {
    const ort = (window.ort = await import('./ort.wasm.min.mjs'))
    ort.env.wasm.numThreads = 1
    ort.env.wasm.wasmPaths = new URL('./', location.href).href
    ort.env.logLevel = 'error'
    return [navigator.userAgent, ort.env.versions.web]
  })
  console.log('Offline single-thread WASM', version)
  for (const name of names) {
    const elapsed = []
    if (name === 'controls') {
      await page.evaluate(() => {
        window.reader = new Worker('./reader.js', { type: 'module' })
      })
      const rows = []
      for (const card of controls) {
        const read = await page.evaluate(async (payload) => {
          const blob = new Blob([Uint8Array.fromBase64(payload)])
          const start = performance.now()
          return new Promise((resolve, reject) => {
            window.reader.onmessage = ({ data }) =>
              resolve({ lines: data.lines, error: data.error, elapsed: performance.now() - start })
            window.reader.onerror = reject
            window.reader.postMessage({ blob, mode: 'auto', fixed: true, visual: false })
          })
        }, card.bytes.toString('base64'))
        if (read.error) throw Error(read.error)
        rows.push({ lines: read.lines, expected: card.expected, qr: [] })
        elapsed.push(read.elapsed)
      }
      await page.evaluate(() => window.reader.terminate())
      console.log('Control OCR', timing(elapsed))
      await writeFile(`${root}/controls.json`, JSON.stringify(rows))
      continue
    }
    if (!['yolo11n', 'yolo26n'].includes(name)) throw Error('Unknown model')
    const bytes = await readFile(`${root}/${name}.onnx`)
    const cold = await page.evaluate(async (payload) => {
      const model = Uint8Array.fromBase64(payload)
      const start = performance.now()
      window.det = await window.ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
      return Math.round(performance.now() - start)
    }, bytes.toString('base64'))
    const results = {}
    for (const [key, examples] of Object.entries({ val: data.val, test: data.test, controls })) {
      results[key] = []
      for (const item of examples) {
        const input = item.bytes || (await readFile(item.path))
        const { boxes, ms } = await page.evaluate(async (payload) => {
          const image = await createImageBitmap(new Blob([Uint8Array.fromBase64(payload)]))
          const start = performance.now()
          const { scale, dx, dy, input } = window.fieldOps.tensorFor(image, window.ort)
          const out = await window.det.run({ [window.det.inputNames[0]]: input })
          const boxes = window.fieldOps.boxesFor(out[window.det.outputNames[0]], scale, dx, dy)
          const ms = performance.now() - start
          image.close()
          return { boxes, ms }
        }, input.toString('base64'))
        results[key].push(boxes)
        elapsed.push(ms)
      }
    }
    await page.evaluate(async () => {
      await window.det.release()
      delete window.det
    })
    results.cost = {
      bytes: bytes.length,
      gzip: gzipSync(bytes, { level: 9 }).length,
      cold,
      ...timing(elapsed),
    }
    console.log(name, results.cost)
    await writeFile(`${root}/${name}-boxes.json`, JSON.stringify(results))
  }
})
