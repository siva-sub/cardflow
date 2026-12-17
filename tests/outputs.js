import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import QRCode from 'qrcode'
import { site } from './site.js'
import { parseCode } from '../src/contacts.js'

const contact = [
  'BEGIN:VCARD',
  'VERSION:4.0',
  'N:Lee;Alex;;;',
  'FN:Alex Lee',
  'ORG:Forest Labs',
  'TITLE:Software Engineer',
  'EMAIL:alex@forest.example',
  'TEL;TYPE=cell;VALUE=uri:tel:+442079460123',
  'NOTE:Private meeting',
  'END:VCARD',
].join('\r\n')
await site(async (page, url) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const shot = (name) => page.screenshot({ animations: 'disabled', path: `test-results/${name}.png` })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const choice = (label) => page.getByRole('dialog').getByText(label, { exact: true }).click()
  async function getDownload(action, suffix) {
    const event = page.waitForEvent('download')
    await action()
    const file = await event
    assert.ok(file.suggestedFilename().endsWith(suffix), file.suggestedFilename())
    return readFile(await file.path(), 'utf8')
  }
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  await click('New session')
  await page.getByLabel('Session name').fill('Design meetup')
  await click('Start session')
  await click('Card layout')
  await page.getByRole('dialog').waitFor()
  await shot('picker-phone')
  await page.getByRole('button', { name: /Auto detect/ }).click()
  const input = page.locator('input[type=file]')
  const png = await QRCode.toBuffer(contact, { width: 820 })
  await input.setInputFiles({ name: 'vcard.png', mimeType: 'image/png', buffer: png })
  const rows = page.locator('.card-row:not(:disabled)')
  await rows
    .first()
    .waitFor({ timeout: 12000 })
    .catch(async (e) => {
      console.log(await page.locator('body').innerText())
      throw e
    })
  assert.match(await rows.first().innerText(), /Alex Lee/)
  await rows.first().click()
  await page.locator('dialog .qr-person').waitFor()
  await shot('qr-review')
  const vcf = await getDownload(() => click('Save QR contact (.vcf)'), '-qr.vcf')
  assert.equal(parseCode(vcf).name, 'Alex Lee')
  assert.match(vcf, /TEL;TYPE=CELL:\+442079460123/)
  await page.getByLabel('Job title', { exact: true }).fill('Design Lead')
  await click('Save')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await click('Export')
  await choice('Contact QR & print')
  const svg = page.locator('dialog .contact-code svg')
  await svg.waitFor()
  await shot('share-qr')
  const qrFile = await svg.screenshot({ animations: 'disabled' })
  await click('Close')
  await input.setInputFiles({ name: 'shared.png', mimeType: 'image/png', buffer: qrFile })
  await rows.nth(1).waitFor({ timeout: 12000 })
  await rows.first().click()
  await page.locator('dialog .qr-person').waitFor()
  const shared = await getDownload(() => click('Save QR contact (.vcf)'), '-qr.vcf')
  assert.match(shared, /TITLE:Design Lead/)
  assert.doesNotMatch(shared, /Private meeting|Design meetup/)
  await click('Close')
  await input.setInputFiles('dist/sample.png')
  await rows.nth(2).waitFor()
  await click('Export')
  await page.getByText('3 scans · 2 unique contacts').waitFor()
  await shot('export-phone')
  await choice('Email list')
  const txt = await getDownload(
    () => click('TXT'),
    'Design-meetup-' + new Date().toISOString().slice(0, 10) + '-emails.txt',
  )
  assert.deepEqual(txt.split('\r\n').sort(), ['alex@forest.example', 'maya@northline.example'])
  await click('All formats')
  await choice('Printable directory')
  await page.getByLabel('Include contact QR codes').check()
  assert.equal(await page.locator('dialog .contact-code svg').count(), 2)
  await shot('directory-phone')
  await page.pdf({ path: 'test-results/session-directory.pdf', format: 'A4' })
  await click('All formats')
  const follow = await getDownload(() => choice('Follow-up tracker'), '-follow-up.csv')
  assert.match(follow, /Next step/)
  assert.match(follow, /Design meetup/)
  assert.doesNotMatch(follow, /BEGIN:VCARD|data:image/)
  await click('Export')
  const log = await getDownload(() => choice('Scan log'), '-scans.csv')
  assert.equal(log.match(/BEGIN:VCARD/g).length, 2)
  assert.match(log, /Original OCR text/)
  await click('Export')
  const archive = JSON.parse(await getDownload(() => choice('Full scan archive'), '.json'))
  assert.equal(archive.contacts.length, 2)
  assert.equal(archive.contacts.flatMap((c) => c.sources).length, 3)
  console.log(
    'Passed offline vCard QR scan, QR-only and edited exports, re-scanning, print directory, follow-up list, email list, scan log and archive.',
  )
  // A QR shown on another phone has no paper border. Drive a real video track.
  await click('New session')
  await click('Start session')
  await page.getByText('No cards yet').waitFor()
  await page.evaluate(async (src) => {
    const c = document.createElement('canvas')
    c.width = 1080
    c.height = 1080
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#404451'
    ctx.fillRect(0, 0, 1080, 1080)
    const image = new Image()
    image.src = 'data:image/png;base64,' + src
    await image.decode()
    ctx.drawImage(image, 130, 130)
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = c.captureStream(20)
      const draw = () => {
        ctx.fillRect(0, 0, 1, 1)
        if (stream.active) requestAnimationFrame(draw)
      }
      draw()
      return stream
    }
  }, png.toString('base64'))
  await click('Start camera')
  await rows.first().waitFor({ timeout: 12000 })
  assert.match(await rows.first().innerText(), /Alex Lee/)
  await click('Stop camera')
  await click('Export')
  const live = JSON.parse(await getDownload(() => choice('Full scan archive'), '.json'))
  assert.equal(live.contacts.length, 1)
  assert.equal(live.contacts[0].fields.email, 'alex@forest.example')
  assert.equal(live.sessions.length, 1)
  assert.doesNotMatch(live.sessions[0].name, /Design meetup/)
  console.log('Passed hands-free contact QR capture and session isolation.')
})
