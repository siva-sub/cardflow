import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'

// Optional argument: an unpacked, genuine pre-update release (e.g. v1.3.0).
// CI also exercises a new-worker takeover, including an interrupted asset download.
const from = process.argv[2]
const latest = (name) => readFile('dist/' + name)
const worker = (await latest('sw.js')).toString()
const build = worker.match(/VERSION = '([a-f0-9]+)'/)[1]
const release = worker.match(/RELEASE = '([0-9.]+)'/)[1]
const old = '0000000000000001'
const html = (await latest('index.html')).toString()
const digest = (s) => createHash('sha256').update(s).digest('base64')
const previous = html.replace(build, old)
let state = 'previous'
async function serve(file) {
  if (state === 'previous') {
    if (from) return readFile(from + '/' + file)
    if (file === 'index.html') return previous
    if (file === 'sw.js') return worker.replace(build, old).replace(digest(html), digest(previous))
  }
  // A server can return a successful response containing stale assets during a rollout.
  if (state === 'broken' && file === 'app.css') return '/* mismatched file */'
  return latest(file)
}

await site(async (page, url) => {
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = () => page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  const cacheKeys = () =>
    page.evaluate(async () => {
      const { scope } = await navigator.serviceWorker.ready
      return (await caches.keys()).filter((k) => k.startsWith('cardflow:' + scope + ':'))
    })
  const version = () => page.locator('meta[name=cardflow-build]').getAttribute('content')
  const snapshot = async () => {
    await click('Export')
    const download = page.waitForEvent('download')
    await page.getByText('Full scan archive', { exact: true }).click()
    const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    assert.equal(data.contacts.length, 1)
    return data.contacts[0]
  }
  await page.goto(url)
  await ready()
  await page.evaluate(() => caches.open('cardflow:' + location.origin + '/other/:keep').then(() => true))
  const originalCache = await cacheKeys()
  assert.equal(originalCache.length, 1)
  await click('Try a sample card')
  await page.getByText('Maya Chen', { exact: true }).waitFor()
  const before = await snapshot()
  assert.match(before.sources[0].image, /^data:image\/jpeg/)
  await page.setViewportSize({ width: 390, height: 844 })
  if (!from) {
    await click('Settings')
    state = 'broken'
    await click('Check for updates')
    await page.getByText(/Download failed/).waitFor()
    assert.deepEqual(await cacheKeys(), originalCache)
    await click('Close')
    await page.context().setOffline(true)
    assert.ok((await page.reload()).fromServiceWorker())
    await ready()
    assert.equal(await version(), old)
    await click('Settings')
    await click('Check for updates')
    await page.getByText(/Connect to the internet/).waitFor()
    await click('Close')
  }
  // An update must never force a reload in the middle of editing.
  await page.locator('.current .card-row').first().click()
  await page.getByLabel('Notes').fill('Unsaved test edit')
  state = 'current'
  if (from) {
    // Legacy releases have no version UI; trigger the browser update algorithm.
    await page.evaluate(async () => {
      const sw = navigator.serviceWorker
      const changed = new Promise((resolve) =>
        sw.addEventListener('controllerchange', () => resolve(true), { once: true }),
      )
      await (await sw.ready).update()
      await changed
    })
  } else {
    await page.context().setOffline(false)
    await page.locator('.app-update').waitFor({ state: 'attached' })
  }
  assert.equal(await page.getByLabel('Notes').inputValue(), 'Unsaved test edit')
  await click('Close')
  if (from) await page.reload()
  else {
    await page.screenshot({ path: 'test-results/update-ready.png', animations: 'disabled' })
    await Promise.all([page.waitForEvent('load'), click('Reload now')])
  }
  await ready()
  assert.equal(await version(), build)
  await page.waitForFunction(async () => {
    const { scope } = await navigator.serviceWorker.ready
    return (await caches.keys()).filter((n) => n.startsWith('cardflow:' + scope + ':')).length === 1
  })
  assert.ok((await cacheKeys())[0].endsWith(':' + build))
  assert.ok(await page.evaluate(() => caches.has('cardflow:' + location.origin + '/other/:keep')))
  await click('Settings')
  await page.getByText('Cardflow ' + release, { exact: true }).waitFor()
  await click('Check for updates')
  await page.getByText('Up to date', { exact: true }).waitFor()
  await click('Close')
  await page.context().setOffline(true)
  assert.ok((await page.reload()).fromServiceWorker())
  await ready()
  await page.getByText('Maya Chen', { exact: true }).waitFor()
  const after = await snapshot()
  assert.deepEqual(after, before)
  assert.equal(await page.locator('.app-update').count(), 0)
  console.log(
    'Upgrade from',
    from || 'previous cached build',
    'to',
    release,
    'verified: saved fields and photo intact offline, draft preserved, no cross-scope cache eviction.',
  )
}, serve)
