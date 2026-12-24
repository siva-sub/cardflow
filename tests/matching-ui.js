import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'

// Fictional sample card only. Covers Matching scans reasons, "Not the same"
// splitting, reload persistence, archive stripping, the Review undo and the
// collapse message when every link is excluded.
const sample = await readFile('dist/sample.png')

await site(async (page, url) => {
  page.setDefaultTimeout(30000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = () => page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  const dialog = page.getByRole('dialog')
  const closeDialog = () =>
    page.locator('dialog[open] .sheet-head').getByRole('button', { name: 'Close', exact: true }).click()
  const listRows = () => page.locator('.panel.library .row')
  const rowCount = (n) =>
    page.waitForFunction((count) => document.querySelectorAll('.panel.library .row').length === count, n)
  async function searchContacts() {
    await click('Contacts')
    await page.getByLabel('Search contacts').fill('maya')
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await ready()
  await page.context().setOffline(true)

  // Three scans of the same sample card become one three-scan contact.
  await click('Card layout')
  await page.getByRole('button', { name: /Auto detect/ }).click()
  for (let i = 0; i < 3; i++) {
    await page.locator('input[type=file]').setInputFiles({
      name: `maya-${i}.png`,
      mimeType: 'image/png',
      buffer: sample,
    })
    await page.waitForFunction(
      (n) => document.querySelectorAll('.current .card-row:not(:disabled)').length >= n,
      i + 1,
    )
  }
  await searchContacts()
  await rowCount(1)
  assert.match(await listRows().first().innerText(), /3 scans/)

  await listRows().first().click()
  await dialog.getByText('Matching scans', { exact: true }).waitFor()
  // Reasons come from group.evidence; the sample shares a personal email and phone.
  await dialog.getByText(/Matched by (personal )?email/).waitFor()
  await dialog.getByText('Matched by phone', { exact: true }).waitFor()
  // Only non-anchor rows can be split out of the three-scan group.
  const actions = dialog.getByRole('button', { name: /Not the same/ })
  assert.equal(await actions.count(), 2)
  // The dialog must fit a narrow phone without horizontal overflow.
  await page.setViewportSize({ width: 320, height: 844 })
  const overflow = await page.evaluate(() => {
    const d = document.querySelector('dialog[open]')
    return { dialog: d ? d.scrollWidth - d.clientWidth : 0, page: document.documentElement.scrollWidth - window.innerWidth }
  })
  assert.ok(
    overflow.dialog <= 1 && overflow.page <= 1,
    `matching dialog overflow at 320px: ${JSON.stringify(overflow)}`,
  )
  await page.setViewportSize({ width: 390, height: 844 })

  // Split one scan from the other two.
  await actions.first().click()
  await dialog.getByText('1 scan was separated into its own contact.', { exact: true }).waitFor()
  assert.equal(await dialog.locator('.match-item').count(), 2)
  await closeDialog()
  await rowCount(2)
  assert.equal(await listRows().filter({ hasText: '2 scans' }).count(), 1)

  // Reload: the split is stored on the cards and survives a restart.
  await page.reload()
  await ready()
  await searchContacts()
  await rowCount(2)
  assert.equal(await listRows().filter({ hasText: '2 scans' }).count(), 1)

  // The archive keeps the contact split and never ships matching or visual
  // duplicate metadata.
  await click('Export')
  const download = page.waitForEvent('download')
  await page.getByText('Full scan archive', { exact: true }).click()
  const archive = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(archive.contacts.length, 2)
  assert.equal(archive.contacts.flatMap((c) => c.sources).length, 3)
  assert.doesNotMatch(
    JSON.stringify(archive),
    /matchExclude|"evidence"|"reasons"|duplicateOf|duplicateState|duplicateScore|duplicateReviewed|"source"|src:/,
  )

  // The separated scan can be allowed to match again from Review.
  const single = listRows().filter({ hasNotText: 'scans' })
  assert.equal(await single.count(), 1)
  await single.click()
  await page.getByText('Kept separate from matching scans', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Allow matching again', exact: true }).click()
  await page
    .getByText('Kept separate from matching scans', { exact: true })
    .waitFor({ state: 'hidden' })
  await closeDialog()
  await rowCount(1)
  assert.match(await listRows().first().innerText(), /3 scans/)

  // The undo persists after reload too.
  await page.reload()
  await ready()
  await searchContacts()
  await rowCount(1)
  assert.match(await listRows().first().innerText(), /3 scans/)

  // Excluding every remaining link collapses the group into separate contacts.
  await listRows().first().click()
  await dialog.getByText('Matching scans', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: /Not the same/ }).first().click()
  await dialog.getByText('1 scan was separated into its own contact.', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: /Not the same/ }).first().click()
  await dialog.getByText('These scans are now separate contacts.', { exact: true }).waitFor()
  await dialog.locator('.actions').getByRole('button', { name: 'Close', exact: true }).click()
  await rowCount(3)

  console.log(
    'Matching scans: reasons, Not the same split, reload persistence, archive strip, undo and collapse passed',
  )
})
