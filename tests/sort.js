import assert from 'node:assert/strict'
import { site } from './site.js'

await site(async (page, url) => {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const sort = page.getByRole('dialog', { name: 'Check cards', exact: true })
  const editor = page.getByRole('dialog', { name: 'Review card', exact: true })
  const rows = page.locator('.current .card-row:not(:disabled)')
  const active = sort.locator('[data-swipe-card]')
  const queue = sort.locator('.queue-edit')
  const name = editor.getByLabel('Full name', { exact: true })
  const notes = editor.getByLabel('Notes')
  const id = () => active.getAttribute('data-id')
  const card = (key) => sort.locator(`[data-swipe-card][data-id="${key}"]`)
  async function drag(dx) {
    const before = await id()
    assert.ok(before)
    await active.scrollIntoViewIfNeeded()
    const { x, y, width, height } = await active.boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + dx, y + height / 2, { steps: 10 })
    await page.mouse.up()
    if (Math.abs(dx) < 20) {
      await active.scrollIntoViewIfNeeded()
      assert.equal(await id(), before)
    } else {
      await card(before).waitFor({ state: 'detached' })
    }
    return before
  }

  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  for (let i = 0; i < 3; i++) {
    await page.locator('input[type=file]').setInputFiles('dist/sample.png')
    await rows.nth(i).waitFor()
  }
  await button('Check cards').click()
  await active.waitFor()
  assert.ok(await sort.evaluate((el) => el.scrollWidth <= el.clientWidth))
  // Observe actual Web Animations keyframes without substituting fake timers or callbacks.
  await sort.evaluate((el) => {
    window.checker = el
    window.exits = []
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args)
      if (this.hasAttribute('data-swipe-card')) {
        const frames = animation.effect.getKeyframes()
        window.exits.push(frames.map((f) => new DOMMatrix(f.transform).m41))
      }
      return animation
    }
  })
  const sameDialog = async () => assert.ok(await sort.evaluate((el) => el.open && el === window.checker))
  const outside = async (target, x, touch = false) => {
    const before = await id()
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    const from = box.x + box.width / 2,
      y = box.y + box.height / 2
    if (touch) {
      const client = await page.context().newCDPSession(page)
      const send = (type, at) =>
        client.send('Input.dispatchTouchEvent', { type, touchPoints: at == null ? [] : [{ x: at, y }] })
      await send('touchStart', from)
      await send('touchMove', (from + x) / 2)
      await send('touchMove', x)
      await send('touchEnd')
      await client.detach()
    } else {
      await page.mouse.move(from, y)
      await page.mouse.down()
      await page.mouse.move(x, y, { steps: 10 })
      await page.mouse.up()
    }
    await card(before).waitFor({ state: 'detached' })
    await sameDialog()
    return before
  }
  // Dragging the backdrop itself is not a request to dismiss the sheet.
  await page.mouse.move(2, 160)
  await page.mouse.down()
  await page.mouse.move(2, 300)
  await page.mouse.up()
  await sameDialog()
  const first = await drag(12)
  assert.equal(await outside(active.locator('summary'), 2), first)
  await button('Review').click()
  await queue.first().waitFor()
  assert.equal(await queue.count(), 1)
  await button('To check').click()
  const second = await outside(active.locator('.check-image'), 358, true)
  const exits = await page.evaluate(() => window.exits)
  assert.equal(exits.length, 2)
  const [[a, b], [c, d]] = exits
  assert.ok(b < a && a < 0 && d > c && c > 0, JSON.stringify(exits))
  const third = await id()
  assert.equal(new Set([first, second, third]).size, 3)
  await button('Undo').click()
  await card(second).waitFor()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await button('Needs review').click()
  await card(third).waitFor()
  assert.equal(await page.evaluate(() => window.exits.length), 2)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await button('Undo').click()
  await card(second).waitFor()
  await button('Mark correct').click()
  await card(third).waitFor()
  await outside(active.locator('summary'), 358, true)
  await sort.getByText('All checked', { exact: true }).waitFor()
  await sameDialog()
  // A deliberate tap outside still works.
  await page.mouse.click(2, 200)
  await sort.waitFor({ state: 'detached' })
  await button('Check cards').click()
  await button('Correct').click()
  const move = button('Move to review')
  await move.nth(1).waitFor()
  assert.equal(await move.count(), 2)
  await move.first().click()
  await move.nth(1).waitFor({ state: 'hidden' })
  await button('Review').click()
  await queue.nth(1).waitFor()

  await queue.first().click()
  const originalNotes = await notes.inputValue()
  await notes.fill('Discard this draft')
  await button('Close').click()
  await queue.nth(1).waitFor()
  await button('Close').click()
  assert.ok((await page.reload()).fromServiceWorker())
  await rows.nth(2).waitFor()
  await button('Review queue').click()
  await queue.nth(1).waitFor()
  assert.equal(await queue.count(), 2)
  await queue.first().click()
  assert.equal(await notes.inputValue(), originalNotes)
  await name.fill('Avery Lane')
  await button('Save & next').click()
  await button('Save & finish').waitFor()
  assert.equal(await name.inputValue(), 'Maya Chen')
  await name.fill('Sam Lee')
  await button('Save & finish').click()
  await sort.getByText('Review complete', { exact: true }).waitFor()
  assert.equal(await queue.count(), 0)
  await button('Correct').click()
  await move.nth(2).waitFor()
  assert.equal(await move.count(), 3)
  await button('Close').click()
  await page.reload()
  await rows.nth(2).waitFor()
  assert.equal(await button('Review queue').count(), 0)
  assert.deepEqual((await rows.locator('strong').allTextContents()).sort(), [
    'Avery Lane',
    'Maya Chen',
    'Sam Lee',
  ])
  console.log('Offline card checks: left to review, right to correct, undo and save-next passed.')
})
