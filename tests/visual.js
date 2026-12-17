import assert from 'node:assert/strict'
import sharp from 'sharp'
import { site } from './site.js'

const photo = await sharp(
  Buffer.from(
    [
      '<svg width="1200" height="700" xmlns="http://www.w3.org/2000/svg">',
      '<rect width="1200" height="700" fill="white"/><rect width="25" height="700" fill="#236be1"/>',
      '<g font-family="DejaVu Sans,sans-serif" fill="#102030">',
      '<text x="90" y="178" font-size="75" font-weight="bold">Amelia Hart</text>',
      '<text x="90" y="263" font-size="55">Silver Branch</text>',
      '<text x="90" y="512" font-size="42">amelia@silver.example</text>',
      '<text x="90" y="596" font-size="42">+1 415 555 0130</text></g></svg>',
    ].join(''),
  ),
)
  .jpeg({ quality: 94 })
  .toBuffer()

await site(async (page, url) => {
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  await page.reload()
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = page.locator('.current .card-row:not(:disabled)')
  const upload = async (n) => {
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'incomplete.jpg', mimeType: 'image/jpeg', buffer: photo })
    await ready.nth(n - 1).waitFor({ timeout: 45000 })
    return page.evaluate(async () => {
      const db = await new Promise((resolve) => {
        const r = indexedDB.open('cardflow:' + location.pathname)
        r.onsuccess = () => resolve(r.result)
      })
      const cards = await new Promise((resolve) => {
        const r = db.transaction('cards').objectStore('cards').getAll()
        r.onsuccess = () => resolve(r.result)
      })
      db.close()
      return cards.sort((a, b) => b.time - a.time)[0]
    })
  }
  const first = await upload(1)
  assert.equal(first.fields.name, 'Amelia Hart')
  assert.equal(first.fields.email, 'amelia@silver.example')
  assert.ok(
    first.regions?.some((r) => r.confidence >= 0.25 && r.w > 0 && r.h > 0),
    'visual field inference missing',
  )
  await click('Settings')
  const toggle = page.getByRole('checkbox', { name: 'Visual field detection' })
  assert.equal(await toggle.isChecked(), true)
  await toggle.uncheck()
  await click('Close')
  await page.reload()
  await ready.first().waitFor()
  const second = await upload(2)
  assert.equal(second.regions, undefined)
  assert.equal(second.fields.name, first.fields.name)
  assert.equal(second.fields.email, first.fields.email)
  await click('Settings')
  await toggle.check()
  await click('Close')
  // A missing detector must not break base OCR or contact extraction.
  await page.evaluate(async () => {
    for (const key of await caches.keys())
      await (await caches.open(key)).delete(new URL('fields.onnx', location.href).href)
  })
  await page.reload()
  await ready.nth(1).waitFor()
  const fallback = await upload(3)
  assert.equal(fallback.regions, undefined)
  assert.equal(fallback.fields.name, second.fields.name)
  assert.equal(fallback.fields.phone, second.fields.phone)
  assert.ok(!fallback.error)
  console.log('Offline model inference, saved opt-out, and missing-model fallback OK')
})
