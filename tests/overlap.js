import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'
import { draw, images } from './seg-reference.js'

const sources = await images()
await site(async (page, url) => {
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const mode = async (choice) => {
    await click('Card layout')
    await page.getByRole('button', { name: choice }).click()
  }
  const rows = page.locator('.current .row')
  const reviews = page.locator('.mask-grid button')
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  assert.ok((await page.reload()).fromServiceWorker())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(async (sources) => {
    window.images = await Promise.all(
      sources.map((s) => createImageBitmap(new Blob([Uint8Array.fromBase64(s)]))),
    )
  }, sources)
  // Overlap near the upper right of the rear card. Both sets of contact fields are visible.
  const fixture = await page.evaluate(draw, {
    name: 'two',
    theme: 'desk',
    variant: 0,
    plan: [
      [-0.38, 0.22, -6, 760],
      [0.38, -0.22, 5, 760],
    ],
  })
  const photo = {
    name: 'two.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(fixture.jpeg, 'base64'),
  }
  const input = page.locator('input[type=file]')
  await mode(/Overlap/)
  const auto = page.getByRole('switch', { name: 'Auto capture' })
  assert.ok(await auto.isDisabled())
  await input.setInputFiles([photo, photo])
  await page.getByText('1 of 2', { exact: true }).waitFor()
  await click('Skip photo')
  await page.getByText('2 of 2', { exact: true }).waitFor()
  await reviews.nth(1).waitFor()
  assert.equal(await reviews.count(), 2)
  assert.equal(await rows.count(), 0)
  assert.ok(await page.getByRole('button', { name: 'Select cards' }).isDisabled())
  await reviews.first().click()
  await page.getByText('Save 1 card', { exact: true }).waitFor()
  await reviews.first().click()
  assert.ok(await page.getByRole('button', { name: 'Select cards' }).isDisabled())
  await click('Close')
  assert.equal(await rows.count(), 0)
  await input.setInputFiles(photo)
  await reviews.nth(1).waitFor()
  assert.equal(await page.locator('dialog').evaluate((d) => d.scrollWidth - d.clientWidth), 0)
  await reviews.first().click()
  await reviews.last().click()
  await page.screenshot({ path: 'test-results/overlap.png', animations: 'disabled' })
  await click('Save 2 cards')
  await page.locator('.current .card-row:not(:disabled)').nth(1).waitFor()
  await click('Export')
  const download = page.waitForEvent('download')
  await page.getByText('Full scan archive', { exact: true }).click()
  const archive = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(archive.contacts.length, 2)
  const maya = archive.contacts.find((c) => c.fields.name === 'Maya Chen')
  const alex = archive.contacts.find((c) => c.fields.name === 'Alex Lee')
  assert.equal(maya?.fields.email, 'maya@northline.example')
  assert.equal(alex?.fields.email, 'alex@forest.example')
  assert.doesNotMatch(maya.sources[0].raw, /alex|forest/i)
  assert.doesNotMatch(alex.sources[0].raw, /maya|northline/i)
  assert.match(alex.qr[0], /BEGIN:VCARD/)

  // Supply a real MediaStream containing the same pair. No save until explicit review.
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.evaluate(async (str) => {
    const img = await createImageBitmap(new Blob([Uint8Array.fromBase64(str)]))
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    navigator.mediaDevices.getUserMedia = async () => {
      const media = canvas.captureStream(15)
      const update = () => {
        ctx.drawImage(img, 0, 0)
        if (media.active) requestAnimationFrame(update)
      }
      update()
      return media
    }
  }, fixture.jpeg)
  await click('Start camera')
  await page.getByText(/Tap the shutter to review/).waitFor()
  await click('Capture now')
  await reviews.nth(1).waitFor()
  assert.equal(await rows.count(), 2)
  await reviews.first().click()
  await click('Save 1 card')
  await page.locator('.current .card-row:not(:disabled)').nth(2).waitFor()
  await click('Stop camera')
  assert.equal(await rows.count(), 3)
  // A missing graph must not send the unsplit photo to the reader. Clear both caches.
  await page.evaluate(async () => {
    const url = new URL('cards.onnx', location.href).href
    for (const key of await caches.keys()) await (await caches.open(key)).delete(url)
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.clearBrowserCache')
  await input.setInputFiles(photo)
  await page.getByText(/Could not separate this image/).waitFor()
  assert.equal(await reviews.count(), 0)
  await click('Cancel')
  assert.equal(await rows.count(), 3)
  await mode(/Auto detect/)
  assert.ok(await auto.isEnabled())
  console.log('Offline overlap review: skip, cancel, choose, shutter, isolated OCR and QR passed')
})
