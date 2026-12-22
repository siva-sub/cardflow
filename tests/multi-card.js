import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'
import { images } from './seg-reference.js'

// Fictional cards only: the shared sample, Alex and the generated field
// fixtures. No real photos or contact details are used or stored here.
const sources = await images()

const NAMES = {
  0: 'Maya Chen',
  1: 'Alex Lee',
  11: 'Nina Reyes',
  15: 'Jordan Lee',
  23: 'David King',
  3: 'Amelia Hart',
}

await site(async (page, url) => {
  page.setDefaultTimeout(150000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const rows = page.locator('.current .card-row')
  const pending = page.locator('.current .card-row:not(:disabled)')
  const input = page.locator('input[type=file]')
  const dialogs = page.locator('dialog[open]')

  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })

  // Synthetic scenes on a 1800x1300 desk. Cards stay inside the camera's
  // centre crop at the desktop layout and use only fictional sample images.
  await page.evaluate(async (sources) => {
    const imgs = await Promise.all(
      sources.map((s) => createImageBitmap(new Blob([Uint8Array.fromBase64(s)]))),
    )
    const W = 1800,
      H = 1300
    const names = { 0: 'Maya Chen', 1: 'Alex Lee', 11: 'Nina Reyes', 15: 'Jordan Lee', 23: 'David King', 3: 'Amelia Hart' }
    const plans = {
      three: [
        { img: 0, x: 140, y: 150, w: 520, angle: -4 },
        { img: 1, x: 1080, y: 170, w: 520, angle: 3 },
        { img: 11, x: 560, y: 760, w: 500, angle: -2 },
      ],
      overlap: [
        { img: 11, x: 150, y: 170, w: 620, angle: -5 },
        { img: 0, x: 560, y: 300, w: 620, angle: 5 },
        { img: 1, x: 1130, y: 720, w: 500, angle: -3 },
      ],
      six: [
        { img: 0, x: 150, y: 150, w: 440, angle: -3 },
        { img: 1, x: 680, y: 160, w: 440, angle: 2 },
        { img: 11, x: 1210, y: 150, w: 440, angle: -2 },
        { img: 15, x: 160, y: 730, w: 440, angle: 2 },
        { img: 23, x: 690, y: 740, w: 440, angle: -3 },
        { img: 3, x: 1220, y: 730, w: 440, angle: 3 },
      ],
      three2: [
        { img: 15, x: 140, y: 160, w: 500, angle: 3 },
        { img: 23, x: 1060, y: 170, w: 500, angle: -3 },
        { img: 3, x: 580, y: 750, w: 500, angle: 2 },
      ],
    }
    const jpeg = (c) =>
      new Promise((resolve) =>
        c.toBlob(
          (b) => b.arrayBuffer().then((buf) => resolve(new Uint8Array(buf).toBase64())),
          'image/jpeg',
          0.94,
        ),
      )
    window.makeScene = async (kind) => {
      const c = document.createElement('canvas')
      c.width = W
      c.height = H
      const ctx = c.getContext('2d')
      if (kind === 'white') {
        // A white card on a pale wall: low contrast, no colour bar, no dark edges.
        ctx.fillStyle = '#e4e1db'
        ctx.fillRect(0, 0, W, H)
        ctx.save()
        ctx.translate(900, 675)
        ctx.rotate((2 * Math.PI) / 180)
        ctx.shadowColor = 'rgba(40,36,30,.16)'
        ctx.shadowOffsetX = 6
        ctx.shadowOffsetY = 10
        ctx.shadowBlur = 16
        ctx.fillStyle = '#fbfaf6'
        ctx.fillRect(-520, -295, 1040, 590)
        ctx.shadowColor = 'transparent'
        ctx.fillStyle = '#1c1c1c'
        ctx.font = '700 78px "DejaVu Sans", sans-serif'
        ctx.fillText('Nina Reyes', -420, -80)
        ctx.font = '46px "DejaVu Sans", sans-serif'
        ctx.fillText('North Peak', -420, 10)
        ctx.fillText('Founder', -420, 80)
        ctx.font = '42px "DejaVu Sans", sans-serif'
        ctx.fillText('nina@northpeak.example', -420, 190)
        ctx.fillText('+1 415 555 0132', -420, 250)
        ctx.restore()
        return { jpeg: await jpeg(c), count: 1, names: ['Nina Reyes'] }
      }
      const plan = plans[kind]
      ctx.fillStyle = '#5a534b'
      ctx.fillRect(0, 0, W, H)
      // Subtle desk texture so the scene is not a perfectly flat fill.
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.012 + (i % 3) * 0.006})`
        ctx.fillRect(0, i * 55 + 20, W, 2)
      }
      for (const card of plan) {
        const h = (card.w * 17) / 30
        ctx.save()
        ctx.translate(card.x + card.w / 2, card.y + h / 2)
        ctx.rotate((card.angle * Math.PI) / 180)
        ctx.shadowColor = 'rgba(15,10,8,.45)'
        ctx.shadowOffsetX = 5
        ctx.shadowOffsetY = 8
        ctx.shadowBlur = 12
        ctx.drawImage(imgs[card.img], -card.w / 2, -h / 2, card.w, h)
        ctx.restore()
      }
      return { jpeg: await jpeg(c), count: plan.length, names: plan.map((c) => names[c.img]) }
    }
    window.watchCamera = () => {
      const watch = { maxOutline: 0, hints: [] }
      watch.timer = setInterval(() => {
        watch.maxOutline = Math.max(
          watch.maxOutline,
          document.querySelectorAll('.outline polygon').length,
        )
        const hint = document.querySelector('.hint')?.innerText
        if (hint && watch.hints[watch.hints.length - 1] !== hint) watch.hints.push(hint)
      }, 100)
      window.__watch = watch
    }
    window.stopWatch = () => {
      clearInterval(window.__watch?.timer)
      return window.__watch
    }
    window.showScene = async (b64) => {
      const img = new Image()
      img.src = 'data:image/jpeg;base64,' + b64
      await img.decode()
      window.__ctx.drawImage(img, 0, 0, 1800, 1300)
    }
    window.installCamera = () => {
      const canvas = document.createElement('canvas')
      canvas.width = 1800
      canvas.height = 1300
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#5a534b'
      ctx.fillRect(0, 0, 1800, 1300)
      window.__ctx = ctx
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = canvas.captureStream(20)
        const draw = () => {
          ctx.fillStyle = '#5a534b'
          ctx.fillRect(0, 0, 1, 1)
          if (stream.active) requestAnimationFrame(draw)
        }
        requestAnimationFrame(draw)
        return stream
      }
    }
  }, sources)

  const tour = page.getByRole('button', { name: 'How to scan' }).first()
  if (await tour.count()) {
    await tour.click()
    await click('Next')
    await click('Next')
    await click('Got it')
  }

  async function makeScene(kind) {
    return await page.evaluate((k) => window.makeScene(k), kind)
  }
  async function upload(kind) {
    const scene = await makeScene(kind)
    await input.setInputFiles({
      name: `${kind}.jpg`,
      mimeType: 'image/jpeg',
      buffer: Buffer.from(scene.jpeg, 'base64'),
    })
    return scene
  }
  async function waitRows(n, { ocr = true } = {}) {
    await page.waitForFunction(
      (n) => document.querySelectorAll('.current .card-row').length >= n,
      n,
    )
    if (ocr)
      await page.waitForFunction(
        (n) => document.querySelectorAll('.current .card-row:not(:disabled)').length >= n,
        n,
      )
  }
  const rowText = async () => (await rows.allTextContents()).map((s) => s.replace(/\s+/g, ' ')).join(' | ')
  async function checkWidths(note) {
    for (const width of [320, 390, 820, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      assert.equal(
        await page.evaluate(() => document.body.scrollWidth),
        width,
        `${note}: horizontal overflow at ${width}px`,
      )
    }
    await page.setViewportSize({ width: 1440, height: 920 })
  }

  // 1. Auto upload: three separate cards, no two-card cap.
  await upload('three')
  await waitRows(3)
  let text = await rowText()
  for (const name of ['Maya Chen', 'Alex Lee', 'Nina Reyes'])
    assert.match(text, new RegExp(name, 'i'), `three-card OCR missing ${name}: ${text}`)
  assert.equal(await rows.count(), 3)
  console.log('Auto upload: three cards saved and read')

  // 2. Auto upload: overlapping cards are captured without switching to Overlap.
  await upload('overlap')
  await waitRows(6)
  assert.equal(await rows.count(), 6)
  text = await rowText()
  for (const name of ['Nina Reyes', 'Maya Chen', 'Alex Lee'])
    assert.match(text, new RegExp(name, 'i'), `overlap OCR missing ${name}: ${text}`)
  console.log('Auto upload: overlapping cards captured')

  // 3. Auto upload: one low-contrast white card on a pale wall.
  await upload('white')
  await waitRows(7)
  assert.equal(await rows.count(), 7)
  text = await rowText()
  assert.match(text, /Nina Reyes/i, `white card OCR missing name: ${text}`)
  console.log('Auto upload: low-contrast white card captured')

  // 4. Auto upload: six cards, all saved, page stays within the viewport.
  await upload('six')
  await waitRows(13)
  assert.equal(await rows.count(), 13)
  await checkWidths('auto six cards')
  text = await rowText()
  const found = ['Maya Chen', 'Alex Lee', 'Nina Reyes', 'Jordan Lee', 'David King', 'Amelia Hart'].filter(
    (name) => new RegExp(name, 'i').test(text),
  )
  assert.ok(found.length >= 5, `six-card OCR only found ${found.length}/6: ${text}`)
  console.log(`Auto upload: six cards saved (${found.length}/6 names read)`)

  // 5. Live camera Auto: a batch of overlapping cards, then no recapture while
  //    they stay in view, then new cards after the scene changes.
  await click('New session')
  await click('Start session')
  await page.getByText('No cards yet').waitFor()
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.evaluate(() => window.installCamera())
  const overlap = await makeScene('overlap')
  await page.evaluate((b64) => window.showScene(b64), overlap.jpeg)
  await click('Start camera')
  await page.locator('.camera.live').waitFor()
  await page.evaluate(() => window.watchCamera())
  await page.evaluate((b64) => window.showScene(b64), overlap.jpeg)
  await waitRows(3, { ocr: false })
  await waitRows(3)
  let stuck = await page.evaluate(() => window.stopWatch())
  assert.ok(
    stuck.maxOutline >= 3,
    `camera showed ${stuck.maxOutline} outlines for 3 cards (hints: ${stuck.hints.join(' / ')})`,
  )
  text = await rowText()
  for (const name of ['Nina Reyes', 'Maya Chen', 'Alex Lee'])
    assert.match(text, new RegExp(name, 'i'), `camera OCR missing ${name}: ${text}`)
  // Hold the same cards in view well past the old eight-second window.
  await page.waitForTimeout(9000)
  assert.equal(await rows.count(), 3, 'held cards were captured more than once')
  await page.screenshot({ path: 'test-results/multi-camera.png', animations: 'disabled' })
  console.log(`Camera Auto: batch captured ${stuck.maxOutline} outlines, no duplicates while held`)

  // Change the scene: three new cards should be captured as a second batch.
  const second = await makeScene('three2')
  await page.evaluate((b64) => window.showScene(b64), second.jpeg)
  await waitRows(6)
  assert.equal(await rows.count(), 6)
  text = await rowText()
  for (const name of ['Jordan Lee', 'David King', 'Amelia Hart'])
    assert.match(text, new RegExp(name, 'i'), `second camera batch missing ${name}: ${text}`)
  await page.waitForTimeout(3500)
  assert.equal(await rows.count(), 6, 'second batch was captured again while held')
  await click('Stop camera')
  console.log('Camera Auto: new scene captured as a second batch without duplicates')

  // 6. Overlap review: all six cards appear, select all, save all, and the
  //    dialog plus compact crop grid stay usable from 320px to 1440px.
  await click('New session')
  await click('Start session')
  await page.getByText('No cards yet').waitFor()
  await click('Card layout')
  await page.getByRole('button', { name: /Overlap/ }).click()
  const six = await makeScene('six')
  await input.setInputFiles({
    name: 'six-review.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(six.jpeg, 'base64'),
  })
  const reviews = page.locator('.mask-grid button')
  await page.getByText(/Found 6 cards/).waitFor()
  assert.equal(await reviews.count(), 6, 'review did not show all six cards')
  for (const width of [320, 390, 820, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const overflow = await dialogs.evaluate((d) => ({
      page: document.body.scrollWidth - window.innerWidth,
      dialog: d.scrollWidth - d.clientWidth,
    }))
    assert.equal(overflow.page, 0, `review overflowed the page at ${width}px`)
    assert.equal(overflow.dialog, 0, `review dialog scrolled sideways at ${width}px`)
    assert.equal(await reviews.count(), 6, `review lost cards at ${width}px`)
  }
  const previews = await page.locator('.mask-grid img').evaluateAll((imgs) =>
    imgs.map((img) => [img.naturalWidth, img.naturalHeight]),
  )
  for (const [w, h] of previews) assert.ok(w >= 80 && h >= 50, `tiny review preview ${w}x${h}`)
  await page.setViewportSize({ width: 1440, height: 920 })
  await page.screenshot({ path: 'test-results/multi-review.png', animations: 'disabled' })
  await page.getByRole('button', { name: 'Select all 6' }).click()
  await click('Save 6 cards')
  await dialogs.waitFor({ state: 'hidden' })
  await waitRows(6, { ocr: false })
  assert.equal(await rows.count(), 6)
  console.log('Overlap review: six previews, select all, save all, no overflow at 320-1440px')

  console.log(
    'Multi-card checks passed: bounds, auto-save all, overlaps, white card, camera batch, no duplicates, no overflow.',
  )
})
