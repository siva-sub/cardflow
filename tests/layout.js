import assert from 'node:assert/strict'

// Check the exact choices shipped to phones, including layout changes offline.
export async function checkLayouts(page) {
  const original = page.viewportSize()
  const dialog = page.getByRole('dialog')
  const button = (name) => dialog.getByRole('button', { name })
  const picker = page.getByRole('button', { name: 'Card layout' })
  async function open() {
    await picker.click()
    await dialog.waitFor()
  }
  async function fits() {
    const overflow = await dialog.evaluate((d) => ({
      vertical: d.scrollHeight - d.clientHeight,
      horizontal: d.scrollWidth - d.clientWidth,
    }))
    assert.equal(overflow.horizontal, 0)
    assert.equal(overflow.vertical, 0)
  }
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [1280, 860],
  ]) {
    await page.setViewportSize({ width, height })
    await open()
    await fits()
    assert.equal(await button(/Auto detect/).getAttribute('aria-pressed'), 'true')
    await button(/Custom grid/).click()
    await fits()
    await button('Close').click()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [label, count] of [
    ['One card', 1],
    ['Side by side', 2],
    ['Stacked', 2],
    ['Four cards', 4],
  ]) {
    await open()
    await button(new RegExp(label)).click()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await picker.innerText(), label)
    assert.equal(await page.locator('.layout-guide g').count(), count)
    await open()
    assert.equal(await button(new RegExp(label)).getAttribute('aria-pressed'), 'true')
    await button('Close').click()
  }
  await open()
  await button(/Custom grid/).click()
  await button('Fewer Rows').click()
  assert.ok(await button('Fewer Rows').isDisabled())
  for (let i = 0; i < 3; i++) await button('More Columns').click()
  assert.ok(await button('More Columns').isDisabled())
  await button('All layouts').click()
  await button('Close').click()
  assert.equal(await picker.innerText(), 'Four cards')
  await open()
  await button(/Custom grid/).click()
  await button('More Rows').click()
  await dialog.getByText('6 cards · 3 down, 2 across').waitFor()
  await button('Use 3 × 2 grid').click()
  assert.equal(await picker.innerText(), '6 cards')
  await open()
  await button(/Auto detect/).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await picker.innerText(), 'Layout')
  await page.setViewportSize(original)
  console.log('Phone layouts: presets, live preview, stepper bounds, cancel and Auto reset OK')
}
