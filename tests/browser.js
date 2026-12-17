import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'
import { scenes } from './scenes.js'
import { checkLayouts } from './layout.js'

await scenes()
await site(async (page, url) => {
  page.setDefaultTimeout(12000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = () => page.getByText('Offline ready', { exact: true }).waitFor()
  const rows = page.locator('.current .row')
  async function waitFor(n) {
    await page.waitForFunction(
      (n) => document.querySelectorAll('.current .card-row:not(:disabled)').length >= n,
      n,
    )
    console.log(n, await rows.allTextContents())
    assert.equal(await rows.count(), n)
  }
  async function exportAs(name) {
    await click('Export')
    const saved = page.waitForEvent('download')
    await page.getByText(name, { exact: true }).click()
    return readFile(await (await saved).path(), 'utf8')
  }
  await page.goto(url)
  await ready()
  await page.screenshot({ path: 'test-results/desktop.png' })
  await checkLayouts(page)
  await click('How to scan')
  await click('Next')
  await click('Next')
  await click('Got it')
  await click('Try a sample card')
  await waitFor(1)
  assert.match(await rows.first().innerText(), /Maya Chen/)
  await rows.first().click()
  assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), 'maya@northline.example')
  assert.equal(await page.getByLabel('Phone', { exact: true }).inputValue(), '+14155550126')
  await page.getByLabel('Notes').fill('Conference')
  await page.screenshot({ path: 'test-results/review.png' })
  await click('Save')
  await click('New session')
  await page.getByLabel('Session name').fill('Workshop')
  await click('Start session')
  await page.getByText('Workshop', { exact: true }).waitFor()
  await page.context().setOffline(true)
  await page.reload()
  await ready()
  await page.locator('input[type=file]').setInputFiles('test-results/paper.png')
  await waitFor(2)
  await page.screenshot({ path: 'test-results/session.png' })
  const json = JSON.parse(await exportAs('Full scan archive'))
  assert.equal(json.contacts.length, 2)
  for (const c of json.contacts) {
    const source = c.sources[0]
    console.log(c.fields, source.qr)
    assert.equal(c.qr.length, 1)
    assert.match(source.image, /^data:image\/jpeg/)
    assert.doesNotMatch(source.raw, /backdrop|quarterly|agenda/i)
    if (c.fields.name === 'Maya Chen') assert.doesNotMatch(source.raw, /alex|forest/i)
    else {
      assert.equal(c.fields.name, 'Alex Lee')
      assert.doesNotMatch(source.raw, /maya|northline/i)
      assert.match(source.qr[0], /BEGIN:VCARD/)
    }
  }
  const vcf = await exportAs('Phone contacts')
  assert.equal(vcf.match(/BEGIN:VCARD/g)?.length, 2)
  assert.match(await exportAs('Spreadsheet or CRM'), /Workshop/)
  await click('Contacts')
  assert.equal(await page.locator('.row').count(), 2)
  await page.getByLabel('Search contacts').fill('maya')
  assert.equal(await page.locator('.row').count(), 1)
  await page.locator('.row').click()
  await page.getByText('Matching scans').waitFor()
  await click('Close')
  await click('Sessions')
  assert.equal(await page.locator('.row').count(), 2)
  await page.locator('.row').last().click()
  await click('Resume')
  await waitFor(1)
  await click('New session')
  await click('Start session')
  await page.getByText('No cards yet').waitFor()
  // Drive the real camera loop from a canvas-backed MediaStream, not a stubbed recognizer.
  await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 1300
    const ctx = canvas.getContext('2d')
    window.show = async (src) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + src
      await img.decode()
      ctx.drawImage(img, 0, 0)
    }
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = canvas.captureStream(20)
      // A real camera keeps producing frames even when the subject is still.
      const draw = () => {
        ctx.fillStyle = '#60584d'
        ctx.fillRect(0, 0, 1, 1)
        if (stream.active) requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)
      return stream
    }
  })
  const show = async (file) =>
    page.evaluate((src) => window.show(src), await readFile('test-results/' + file + '.png', 'base64'))
  await show('document')
  await click('Start camera')
  await page
    .locator('.camera.live')
    .waitFor()
    .catch(async (e) => {
      console.log(
        await page.locator('.camera').innerText(),
        await page.locator('video').evaluate((v) => [v.readyState, v.paused, v.videoWidth]),
      )
      throw e
    })
  // Confirm no capture over a held document before moving the cards into view.
  const observe = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const start = performance.now()
          function next(now) {
            if (now - start > 1200) resolve()
            else requestAnimationFrame(next)
          }
          requestAnimationFrame(next)
        }),
    )
  await observe()
  assert.equal(await rows.count(), 0)
  await show('paper')
  await waitFor(2)
  await page.screenshot({ path: 'test-results/automatic.png' })
  await click('Card layout')
  await page.getByRole('button', { name: /Custom grid/ }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await observe()
  assert.equal(await rows.count(), 2)
  await show('other')
  await waitFor(3)
  await show('one')
  await waitFor(4)
  await click('Stop camera')
  const merged = JSON.parse(await exportAs('Full scan archive'))
  assert.equal(merged.contacts.length, 2)
  await click('New session')
  await click('Start session')
  await click('Card layout')
  await page.getByRole('button', { name: /Side by side/ }).click()
  await show('two')
  await click('Start camera')
  await page.locator('.grid-lines line').waitFor({ state: 'attached' })
  assert.equal(await page.locator('.grid-lines line').getAttribute('x1'), '50')
  await waitFor(2)
  await click('Card layout')
  await page.getByRole('button', { name: /Side by side/ }).click()
  await observe()
  assert.equal(await rows.count(), 2)
  await click('Stop camera')
  await click('New session')
  await click('Start session')
  await page.getByText('No cards yet').waitFor()
  await page.locator('input[type=file]').setInputFiles('test-results/two.png')
  await waitFor(2)
  assert.match((await rows.allTextContents()).join(), /Maya Chen/)
  assert.match((await rows.allTextContents()).join(), /Alex Lee/)
  for (const width of [320, 390, 820, 1024]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: 'test-results/mobile.png', fullPage: true })
  await rows.first().click()
  await click('Crop & rotate')
  await click('Rotate')
  await click('Reset')
  await page.getByLabel('Corner 1').press('ArrowRight')
  await page.screenshot({ path: 'test-results/corners.png', animations: 'disabled' })
  await click('Apply & reread')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await waitFor(2)
  await click('Settings')
  await page.getByLabel('Printed text').selectOption('ko')
  await page.getByLabel('Printed text').selectOption('auto')
  await page.getByLabel('Default country', { exact: false }).selectOption('SG')
  await click('Close')
  await click('Sessions')
  await page.locator('.row').first().click()
  await click('Delete session')
  await page.locator('dialog .danger').click()
  await page.locator('nav').getByText('Scanner', { exact: true }).click()
  await page.getByText('No cards yet').waitFor()
  await page.evaluate(() => {
    const portrait = document.createElement('canvas')
    portrait.width = 1440
    portrait.height = 2560
    const ctx = portrait.getContext('2d')
    ctx.fillStyle = '#443b38'
    ctx.fillRect(0, 0, 1440, 2560)
    window.portrait = async (src) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + src
      await img.decode()
      ctx.drawImage(img, 90, 910, 1260, 714)
    }
    navigator.mediaDevices.getUserMedia = async () => {
      const media = portrait.captureStream(20)
      const draw = () => {
        ctx.fillRect(0, 0, 2, 2)
        if (media.active) requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)
      return media
    }
  })
  await page.evaluate((src) => window.portrait(src), await readFile('dist/sample.png', 'base64'))
  await click('Start camera')
  await waitFor(1)
  await page.screenshot({ path: 'test-results/portrait.png', fullPage: true })
  await page.evaluate((src) => window.portrait(src), await readFile('test-results/alex.png', 'base64'))
  await waitFor(2)
  await click('Stop camera')
  assert.match((await rows.allTextContents()).join(), /Maya Chen/)
  assert.match((await rows.allTextContents()).join(), /Alex Lee/)
  console.log(
    'Passed offline camera, switching, multi-card, QR, storage, sessions, export, history and mobile layout checks.',
  )
})
