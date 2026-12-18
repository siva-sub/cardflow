import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import QRCode from 'qrcode'
import sharp from 'sharp'
import { site } from './site.js'

async function card(name, email, field) {
  const data = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`, `EMAIL:${email}`, field, 'END:VCARD']
  const buffer = await QRCode.toBuffer(data.join('\r\n'), { width: 820 })
  return { name: 'card.png', mimeType: 'image/png', buffer }
}

// Cardflow quotes every cell. The QR data and photo lists can contain newlines.
function csvRows(text) {
  const rows = [[]]
  for (const [, value, sep] of text.trim().matchAll(/"((?:[^"]|"")*)"(,|\r?\n|$)/g)) {
    rows.at(-1).push(value.replaceAll('""', '"'))
    if (sep.includes('\n')) rows.push([])
  }
  return rows
}

await site(async (page, url) => {
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  const choice = (name) => dialog.getByText(name, { exact: true }).click()
  async function download(action, suffix) {
    const pending = page.waitForEvent('download')
    await action()
    const file = await pending
    assert.ok(file.suggestedFilename().endsWith(suffix), file.suggestedFilename())
    return readFile(await file.path())
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  const rows = page.locator('.current .card-row:not(:disabled)')
  const input = page.locator('input[type=file]')
  const maya = await sharp('dist/sample.png').resize(1060).png().toBuffer()
  await input.setInputFiles(await card('Alex Lee', 'alex@forest.example', 'ORG:Forest Labs'))
  await rows.first().waitFor()
  await input.setInputFiles({ name: 'rescan.png', mimeType: 'image/png', buffer: maya })
  await rows.nth(1).waitFor()

  // The newest scan is a repeat, with two distinct sides and an older front-only source.
  await click('Front & back')
  const side = dialog.getByLabel('Side photo')
  await side.setInputFiles('dist/sample.png')
  await dialog.getByText('Upload back', { exact: true }).waitFor()
  const back = await QRCode.toBuffer(
    'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Maya Chen\r\nTEL;TYPE=WORK:+14155550111\r\nEMAIL:other@northline.example\r\nEND:VCARD',
    { width: 710 },
  )
  await side.setInputFiles({ name: 'reverse.png', mimeType: 'image/png', buffer: back })
  await click('Save both sides')
  await rows.nth(2).waitFor()
  await page.reload()
  await rows.nth(2).waitFor()

  await click('Export')
  const archive = await download(() => choice('Full scan archive'), '.json')
  const { contacts } = JSON.parse(archive.toString())
  assert.deepEqual(
    contacts.map((c) => [c.fields.name, c.sources.length]),
    [
      ['Maya Chen', 2],
      ['Alex Lee', 1],
    ],
  )
  const [pair, repeat] = contacts[0].sources
  const photos = {
    'photos/0001-01-front.jpg': pair.image,
    'photos/0001-01-back.jpg': pair.back.image,
    'photos/0001-02-front.jpg': repeat.image,
    'photos/0002-01-front.jpg': contacts[1].sources[0].image,
  }
  assert.equal(new Set(Object.values(photos)).size, 4)

  await click('Export')
  const plain = (await download(() => choice('Spreadsheet or CRM'), '-contacts.csv')).toString()
  assert.doesNotMatch(plain, /Front photos|Back photos|photos\/|data:image/)
  const standard = csvRows(plain)
  assert.deepEqual(
    standard.map((row) => row[0]),
    ['Full name', 'Maya Chen', 'Alex Lee'],
  )

  await click('Export')
  await choice('CSV with photos')
  await dialog.getByText('4 card photos · ZIP', { exact: true }).waitFor()
  await page.screenshot({ path: 'test-results/photo-export.png', animations: 'disabled' })
  const zip = unzipSync(await download(() => click('Download ZIP'), '.zip'))
  const paths = Object.keys(photos).sort()
  assert.deepEqual(Object.keys(zip).sort(), ['contacts.csv', 'index.html', ...paths])
  for (const [path, image] of Object.entries(photos)) {
    assert.match(image, /^data:image\/jpeg;base64,/)
    assert.deepEqual([...zip[path].subarray(0, 3)], [0xff, 0xd8, 0xff], path)
    assert.ok(Buffer.from(image.split(',')[1], 'base64').equals(zip[path]), path)
  }

  const table = csvRows(strFromU8(zip['contacts.csv']))
  assert.deepEqual(table, [
    [...standard[0], 'Front photos', 'Back photos'],
    [...standard[1], 'photos/0001-01-front.jpg\nphotos/0001-02-front.jpg', 'photos/0001-01-back.jpg'],
    [...standard[2], 'photos/0002-01-front.jpg', ''],
  ])

  const images = await page.evaluate((html) => {
    const template = document.createElement('template')
    template.innerHTML = html
    return Array.from(template.content.querySelectorAll('img'), (img) => img.getAttribute('src'))
  }, strFromU8(zip['index.html']))
  assert.deepEqual(images.sort(), paths)
  console.log('Offline photo ZIP: grouped CSV, relative gallery, original JPEGs and plain CSV passed.')
})
