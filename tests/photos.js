import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'

await site(async (page, url) => {
  const pair = 'docs/images/test-cards.png'
  const single = 'dist/sample.png'
  const rows = page.locator('.current .card-row')
  const hint = page.locator('.camera .photo-drop')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const add = page.locator('.camera .upload').and(button('Add photos'))
  async function checkCards(count, alex) {
    await page
      .locator('.current .card-row:not(:disabled)')
      .nth(count - 1)
      .waitFor()
    const names = await rows.locator('strong').allTextContents()
    const expected = Array(alex)
      .fill('Alex Lee')
      .concat(Array(count - alex).fill('Maya Chen'))
    assert.deepEqual(names.sort(), expected)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  assert.ok((await page.reload()).fromServiceWorker())
  await add.waitFor()
  const input = page.locator('input[type=file]')
  assert.equal(await input.getAttribute('accept'), 'image/*')
  assert.equal(await input.getAttribute('capture'), null)
  await input.setInputFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('not an image'),
  })
  await page.getByText(/Could not add photos/).waitFor()
  assert.equal(await rows.count(), 0)
  assert.ok(await hint.isHidden())
  // Pick the same files twice: resetting the input must allow a second change event.
  for (const batch of [1, 2]) {
    const pending = page.waitForEvent('filechooser')
    await add.click()
    const chooser = await pending
    assert.ok(chooser.isMultiple())
    await chooser.setFiles([pair, single])
    assert.equal(await input.inputValue(), '')
    await checkCards(3 * batch, batch)
  }

  await page.setViewportSize({ width: 1440, height: 920 })
  await hint.waitFor()
  const panel = page.locator('.workspace .current')
  const drag = page.locator('.camera.drag')
  async function drop(target, paths) {
    const images = await Promise.all(paths.map((path) => readFile(path, 'base64')))
    const dataTransfer = await page.evaluateHandle((images) => {
      const data = new DataTransfer()
      data.items.add(new File(['notes'], 'notes.txt', { type: 'text/plain' }))
      images.forEach((src, i) => {
        data.items.add(new File([Uint8Array.fromBase64(src)], `${i}.png`, { type: i ? 'image/png' : '' }))
      })
      return data
    }, images)
    // Real browsers only deliver a drop when the target cancels dragover.
    const accepted = await target.evaluate((el, dataTransfer) => {
      const init = { bubbles: true, cancelable: true, dataTransfer }
      return !el.dispatchEvent(new DragEvent('dragover', init))
    }, dataTransfer)
    if (target === panel && paths.length) {
      assert.ok(accepted, 'The workspace must allow file drops')
      await drag.waitFor()
    } else if (target !== panel) assert.equal(await drag.count(), 0)
    await target.dispatchEvent('drop', { dataTransfer })
    await drag.waitFor({ state: 'detached' })
    await dataTransfer.dispose()
  }

  await drop(panel, [])
  await page.getByText(/Choose image files/).waitFor()
  await button('Settings').click()
  const dialog = page.getByRole('dialog')
  await drop(dialog, [single])
  await dialog.getByRole('button', { name: 'Close' }).click()
  assert.equal(await rows.count(), 6)
  await drop(panel, [pair, single])
  await page.getByText('Added 3 cards. Skipped 1 file.').waitFor()
  await checkCards(9, 3)
  console.log('Offline photo picker, repeat selection, mixed desktop drop and dialog guard passed.')
})
