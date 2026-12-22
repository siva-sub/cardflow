// With no URL, test the staged Pages artifact. Pass a URL to check a live deployment.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { site } from './site.js'
import { checkLayouts } from './layout.js'
import { checkFavicon } from './favicon.js'

async function verify(page, url) {
  const context = page.context()
  const requests = [],
    errors = []
  context.on('request', (request) => {
    if (!/^https?:/.test(request.url())) return
    if (request.method() !== 'GET' || !request.url().startsWith(url)) requests.push(request.url())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(30000)
  await page.setViewportSize({ width: 390, height: 844 })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = () => page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  const response = await page.goto(url)
  assert.equal(response.status(), 200)
  await ready()
  const status = await page.evaluate(async () => {
    const manifest = await (await fetch('./manifest.webmanifest')).json()
    const registration = await navigator.serviceWorker.ready
    const paths = (await caches.keys()).filter((key) =>
      key.startsWith(`cardflow:${registration.scope}:`),
    )
    const entries = await (await caches.open(paths[0])).keys()
    return { scope: registration.scope, manifest, cached: entries.map((e) => e.url) }
  })
  await checkFavicon(page, new URL('icon-192.png', url).href)
  assert.equal(status.scope, url)
  assert.equal(status.manifest.short_name, 'Cardflow')
  assert.doesNotMatch(await page.title(), /[\u2013\u2014]/)
  assert.doesNotMatch(status.manifest.name, /[\u2013\u2014]/)
  assert.equal(new URL(status.manifest.start_url, url).href, url)
  for (const file of [
    'favicon.ico',
    'reader.js',
    'detector.js',
    'det.onnx',
    'rec.onnx',
    'orient.onnx',
    'fields.onnx',
    'segment.js',
    'card-scan.js',
    'cards.onnx',
    'cards-512.onnx',
    'zh.onnx',
    'ja.onnx',
    'ko.onnx',
    'v6s.onnx',
    'v6s.json',
    'zxing_reader.wasm',
    'ort-wasm-simd-threaded.wasm',
    ...status.manifest.icons.map((i) => i.src),
  ]) {
    assert.ok(status.cached.includes(new URL(file, url).href), `Missing cached asset: ${file}`)
  }
  console.log('Online:', url, status.cached.length, 'cached assets, manifest and scope OK')
  await context.setOffline(true)
  const offline = await page.reload()
  assert.ok(offline.fromServiceWorker())
  await ready()
  await checkLayouts(page)
  await click('Try a sample card')
  await page.getByText('Maya Chen', { exact: true }).waitFor()
  await page.locator('input[type=file]').setInputFiles('docs/images/test-cards.png')
  await page.locator('.current .card-row:not(:disabled)').nth(2).waitFor()
  await page.getByText('Alex Lee', { exact: true }).waitFor()
  await click('Export')
  const download = page.waitForEvent('download')
  await page.getByText('Full scan archive', { exact: true }).click()
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(data.contacts.length, 2)
  assert.doesNotMatch(
    JSON.stringify(data.contacts.map((c) => c.sources.map((s) => s.raw))),
    /backdrop|quarterly/i,
  )
  const maya = data.contacts.find((c) => c.fields.name === 'Maya Chen')
  const alex = data.contacts.find((c) => c.fields.name === 'Alex Lee')
  assert.equal(maya.sources.length, 2)
  assert.equal(maya.fields.email, 'maya@northline.example')
  assert.deepEqual(maya.qr, ['https://northline.example/maya'])
  assert.equal(alex.fields.phone, '+442079460123')
  assert.match(alex.qr[0], /BEGIN:VCARD/)
  await page.reload()
  await ready()
  await click('Contacts')
  await page.getByText('Alex Lee', { exact: true }).waitFor()
  assert.equal(await page.locator('.row').count(), 2)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log(
    'Offline: reload, OCR, two-card separation, both QR codes, normalization, deduplication, export and persistence OK',
  )
}

const target = process.argv[2]
if (target) {
  const browser = await chromium.launch()
  try {
    await verify(await browser.newPage(), new URL(target).href)
  } finally {
    await browser.close()
  }
} else {
  await site(verify)
}
