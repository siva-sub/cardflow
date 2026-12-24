import { site } from './site.js'
import { readFile } from 'node:fs/promises'
import QRCode from 'qrcode'
import assert from 'node:assert/strict'
const qr =
  'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Maya Chen\r\nTEL;TYPE=WORK:+14155550111\r\nEMAIL:other@northline.example\r\nEND:VCARD'
const reverse = await QRCode.toBuffer(qr, { width: 710 })
await site(async (page, url) => {
  page.setDefaultTimeout(30000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const shot = (name) =>
    page.screenshot({ path: `test-results/${name}.png`, animations: 'disabled' })
  const dialog = page.getByRole('dialog')
  const rows = page.locator('.current .card-row:not(:disabled)')
  const upload = () =>
    dialog
      .getByLabel('Side photo')
      .setInputFiles({ name: 'reverse.png', mimeType: 'image/png', buffer: reverse })
  const exportFile = async (name) => {
    await click('Export')
    const done = page.waitForEvent('download')
    await dialog.getByText(name, { exact: true }).click()
    return readFile(await (await done).path(), 'utf8')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  await shot('new-scanner')
  await click('Front & back')
  await dialog.getByLabel('Side photo').setInputFiles('dist/sample.png')
  await dialog.getByText('Upload back', { exact: true }).waitFor()
  await shot('pair-front')
  await upload()
  await dialog.getByText('Save both sides').waitFor()
  await shot('both-ready')
  await click('Retake back')
  await upload()
  await click('Save both sides')
  await rows.first().waitFor()
  assert.equal(await rows.count(), 1)
  await page.reload()
  await rows.first().click()
  await click('Back')
  await dialog.locator('img[alt="Captured card back"]').waitFor()
  assert.equal(await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).count(), 1)
  await shot('both-review')
  assert.match(
    await dialog.getByLabel('Email', { exact: true }).inputValue(),
    /other@northline.example/,
  )
  assert.match(await dialog.getByLabel('Phone', { exact: true }).inputValue(), /14155550126/)
  await click('Front')
  assert.equal(await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).count(), 1)
  await dialog.getByText('https://northline.example/maya', { exact: true }).waitFor()
  await dialog.getByLabel('Full name').fill('Incorrect guess')
  await click('Pick text')
  await page.keyboard.press('Escape')
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await click('Pick text')
  await click('Select Maya Chen')
  await dialog.getByText('Use text').waitFor()
  await shot('pick-text')
  await click('Use text')
  assert.equal(await dialog.getByLabel('Full name').inputValue(), 'Maya Chen')
  await click('Close')
  const archive = JSON.parse(await exportFile('Full scan archive'))
  const [record] = archive.contacts
  assert.equal(archive.contacts.length, 1)
  assert.doesNotMatch(JSON.stringify(archive), /"source"|src:/)
  assert.equal(record.sources.length, 1)
  const source = record.sources[0]
  assert.match(source.image, /^data:image/)
  assert.match(source.back.image, /^data:image/)
  assert.notEqual(source.image, source.back.image)
  assert.equal(source.back.qr[0], qr)
  assert.ok(
    source.front.lines.some(
      (line) => line.text === 'Maya Chen' && line.w > 0 && line.h > 0 && line.confidence > 0,
    ),
  )
  const vcf = await exportFile('Phone contacts')
  assert.equal(vcf.match(/BEGIN:VCARD/g).length, 1)
  assert.match(vcf, /14155550111/)
  assert.match(vcf, /14155550126/)
  // Each side keeps its own original photo/frame source for later crop edits.
  const pairState = await page.evaluate(async () => {
    const db = await new Promise((res) => {
      const r = indexedDB.open('cardflow:' + location.pathname)
      r.onsuccess = () => res(r.result)
    })
    const getAll = (name) =>
      new Promise((res) => {
        const r = db.transaction(name).objectStore(name).getAll()
        r.onsuccess = () => res(r.result)
      })
    const keys = await new Promise((res) => {
      const r = db.transaction('images').objectStore('images').getAllKeys()
      r.onsuccess = () => res(r.result)
    })
    const cards = await getAll('cards')
    db.close()
    return { cards: cards.map((c) => ({ front: c.front?.source || null, back: c.back?.source || null })), keys }
  })
  assert.equal(pairState.cards.length, 1)
  const pairSources = pairState.cards[0]
  assert.ok(pairSources.front?.id && pairSources.back?.id, 'pair keeps a source per side')
  assert.notEqual(pairSources.front.id, pairSources.back.id)
  assert.ok(pairState.keys.includes(`src:${pairSources.front.id}`))
  assert.ok(pairState.keys.includes(`src:${pairSources.back.id}`))
  await rows.first().click()
  await click('Back')
  await click('Remove back')
  await click('Delete')
  await dialog.waitFor({ state: 'hidden' })
  await rows.first().click()
  await dialog.getByLabel('Full name').fill('Maya A. Chen')
  await click('+ Add back')
  await upload()
  await click('Save both sides')
  await dialog.waitFor({ state: 'hidden' })
  await page.getByText('Maya A. Chen', { exact: true }).waitFor()
  assert.equal(await rows.count(), 1)
  const edited = JSON.parse(await exportFile('Full scan archive'))
  assert.equal(edited.contacts[0].fields.name, 'Maya A. Chen')
  assert.match(edited.contacts[0].fields.phone, /14155550111/)
  await rows.first().click()
  await click('Delete card')
  await click('Delete')
  await dialog.waitFor({ state: 'hidden' })
  const left = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('cardflow:' + location.pathname)
      req.onsuccess = () => resolve(req.result)
    })
    return await new Promise((resolve) => {
      const r = db.transaction('images').objectStore('images').count()
      r.onsuccess = () => resolve(r.result)
    })
  })
  assert.equal(left, 0)
  console.log(
    'Both sides: one contact, side-specific previews, saved edits, exports, reload and deletion OK',
  )
  await page.evaluate(
    async ([front, back]) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1360
      canvas.height = 1020
      const ctx = canvas.getContext('2d')
      const show = async (src, flip) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + src
        await img.decode()
        ctx.fillStyle = '#4c4138'
        ctx.fillRect(0, 0, 1360, 1020)
        if (flip) ctx.drawImage(img, 325, 157)
        else ctx.drawImage(img, 135, 190, 1090, 616)
      }
      window.flipCard = () => show(back, true)
      await show(front, false)
      navigator.mediaDevices.getUserMedia = async () => {
        const s = canvas.captureStream(20)
        const draw = () => {
          ctx.fillRect(0, 0, 1, 1)
          if (s.active) requestAnimationFrame(draw)
        }
        draw()
        return s
      }
    },
    [await readFile('dist/sample.png', 'base64'), reverse.toString('base64')],
  )
  await click('Front & back')
  await click('Scan front')
  await dialog.getByText(/Flip the card/).waitFor()
  await shot('front-captured')
  await page.evaluate(() => window.flipCard())
  await dialog.getByText('Save both sides').waitFor()
  await click('Save both sides')
  await rows.first().waitFor()
  const captured = JSON.parse(await exportFile('Full scan archive'))
  assert.equal(captured.contacts.length, 1)
  assert.match(captured.contacts[0].fields.phone, /14155550111/)
  assert.match(captured.contacts[0].fields.email, /maya@northline.example/)
  console.log('Hands-free paired camera capture passed')
})
