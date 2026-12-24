import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'
import { fixtures } from './field-controls.js'

// Fictional fixtures only (tests/field-controls.js). Covers multi-select and
// bulk delete in the Current session, a Library session and Contacts, plus
// confirmation/cancel, archive-like cleanup (front and back images), duplicate
// promotion, pending OCR deletion, selection reset and 320px fit.
const all = await fixtures()
const amelia = all[0].bytes // layout 0
const marcus = all[4].bytes // layout 1, different layout and colours
const nina = all[8].bytes // layout 0, same template as Amelia
const sample = await readFile('dist/sample.png')

const readState = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const getAll = (name) =>
      new Promise((res) => {
        const r = db.transaction(name).objectStore(name).getAll()
        r.onsuccess = () => res(r.result)
      })
    const keys = (name) =>
      new Promise((res) => {
        const r = db.transaction(name).objectStore(name).getAllKeys()
        r.onsuccess = () => res(r.result)
      })
    const cards = await getAll('cards')
    const images = await keys('images')
    db.close()
    return {
      cards: cards
        .map((c) => ({
          id: c.id,
          time: c.time,
          name: c.fields?.name || '',
          pending: !!c.pending,
          duplicateOf: c.duplicateOf || null,
          duplicateState: c.duplicateState || null,
          duplicateReviewed: !!c.duplicateReviewed,
          hasBack: !!c.back,
          sourceId: c.front?.source?.id || c.source?.id || null,
          backSourceId: c.back?.source?.id || null,
        }))
        .sort((a, b) => a.time - b.time),
      images,
    }
  })

// Inject a back-side image and back metadata for an existing card, the same
// shape a paired capture writes, without needing the camera pairing flow.
const addBack = (page, name, bytes) =>
  page.evaluate(
    async ({ name, b64 }) => {
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const tx = db.transaction(['cards', 'images'], 'readwrite')
      const cards = tx.objectStore('cards')
      const images = tx.objectStore('images')
      const list = await new Promise((res) => {
        const r = cards.getAll()
        r.onsuccess = () => res(r.result)
      })
      const card = list.find((c) => (c.fields?.name || '') === name)
      if (!card) throw new Error(`card not found: ${name}`)
      const raw = atob(b64)
      const out = new Uint8Array(raw.length)
      for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
      images.put(new Blob([out], { type: 'image/png' }), `${card.id}:back`)
      cards.put({ ...card, back: { fields: card.fields, raw: 'Back side', qr: [] } }, card.id)
      await new Promise((res) => (tx.oncomplete = res))
      db.close()
      return card.id
    },
    { name, b64: bytes.toString('base64') },
  )

await site(async (page, url) => {
  page.setDefaultTimeout(30000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const nav = (name) =>
    page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
  const ready = () => page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  const dialog = page.getByRole('dialog')
  const toolbar = page.getByRole('toolbar', { name: 'Selection actions' })
  const currentRows = () => page.locator('.current .card-row')
  const libraryRows = () => page.locator('.panel.library .row')
  const readyRows = (n) =>
    page.waitForFunction(
      (count) => document.querySelectorAll('.current .card-row:not(:disabled)').length >= count,
      n,
    )
  const rowCount = (n) =>
    page.waitForFunction((count) => document.querySelectorAll('.current .card-row').length === count, n)
  const copyCount = (n) =>
    page.waitForFunction((count) => document.querySelectorAll('.current .card-row .tag.copy').length === count, n)
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  async function upload(buffer, name, count, waitReady = true) {
    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer })
    if (waitReady) await readyRows(count)
    else await rowCount(count)
  }
  const confirmTitle = (text) => dialog.getByText(text, { exact: true }).waitFor()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await ready()
  await page.context().setOffline(true)

  // ---------- Current session: select 2 of 4, cancel, confirm, promotion ----------
  await click('Card layout')
  await page.getByRole('button', { name: /Auto detect/ }).click()
  await upload(amelia, 'amelia-1.png', 1)
  await upload(amelia, 'amelia-2.png', 2)
  await upload(amelia, 'amelia-3.png', 3)
  await upload(marcus, 'marcus.png', 4)
  await copyCount(2)

  // Give the different-layout card a back image, as a paired scan would.
  const seeded = await addBack(page, 'MARCUS TAN', sample)
  let state = await readState(page)
  assert.equal(state.cards.length, 4)
  assert.ok(state.images.includes(`${seeded}:back`), 'injected back image stored')
  const [a1, a2, a3] = state.cards.filter((c) => /Amelia Hart/.test(c.name))
  const c1 = state.cards.find((c) => /Marcus Tan/i.test(c.name))
  assert.ok(a2.duplicateOf === a1.id && a3.duplicateOf === a1.id, 'two duplicate copies marked')

  // Narrow phone: select mode toolbar, checkboxes and rows must fit.
  await page.setViewportSize({ width: 320, height: 844 })
  await click('Select')
  await toolbar.waitFor()
  assert.match(await toolbar.locator('.bulk-count').innerText(), /^0 selected$/)
  assert.equal(await toolbar.getByRole('button', { name: 'Delete', exact: true }).isDisabled(), true)
  assert.equal(await page.locator('.current .card-row .select-box').count(), 4)
  const box = await page.locator('.current .card-row .select-box').first().boundingBox()
  assert.ok(box && box.width >= 16 && box.height >= 16, 'visible checkbox in select mode')
  assert.ok((await overflow()) <= 1, 'select mode overflows at 320px')
  const toolbarFit = await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth)
  assert.ok(toolbarFit <= 1, `toolbar overflows at 320px: ${toolbarFit}`)
  await page.screenshot({ path: 'test-results/bulk-delete-320.png' })
  await page.setViewportSize({ width: 390, height: 844 })

  // Select the original Amelia scan (oldest row) and the different card.
  await page.getByRole('button', { name: 'Select MARCUS TAN', exact: true }).click()
  await page.getByRole('button', { name: 'Select Amelia Hart', exact: true }).nth(2).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '2 selected',
  )
  assert.equal(await page.locator('.current .card-row[aria-pressed="true"]').count(), 2)
  assert.equal(await page.locator('.current .card-row .select-box.on').count(), 2)
  assert.equal(await toolbar.getByRole('button', { name: 'Delete', exact: true }).isDisabled(), false)

  // Confirmation: counts, irreversible warning, 320px fit, Cancel keeps rows.
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 2 selected scans?')
  await dialog.getByText(/including photos and edits/).waitFor()
  await dialog.getByText(/cannot be undone/).waitFor()
  await page.setViewportSize({ width: 320, height: 844 })
  assert.ok((await overflow()) <= 1, 'confirmation dialog overflows at 320px')
  await page.screenshot({ path: 'test-results/bulk-delete-confirm-320.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await currentRows().count(), 4)
  assert.match(await toolbar.locator('.bulk-count').innerText(), /^2 selected$/)

  // Confirm: two rows removed, images (including the back) gone, the two
  // remaining copies promoted/repointed to the earliest survivor.
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 2 selected scans?')
  await dialog.getByRole('button', { name: 'Delete 2 scans', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await rowCount(2)
  await readyRows(2)
  assert.equal(await toolbar.count(), 0, 'selection mode exits after delete')
  assert.equal(await page.getByRole('button', { name: 'Select', exact: true }).count(), 1)
  await copyCount(1)
  state = await readState(page)
  assert.equal(state.cards.length, 2)
  assert.equal(state.cards.some((c) => c.id === a1.id || c.id === c1.id), false, 'selected scans removed')
  assert.equal(state.cards.some((c) => /Marcus Tan/i.test(c.name)), false)
  assert.equal(state.images.includes(a1.id), false, 'front image removed')
  assert.equal(state.images.includes(c1.id), false, 'selected card front image removed')
  assert.equal(state.images.includes(`${c1.id}:back`), false, 'back image removed')
  assert.equal(state.images.includes(`src:${c1.sourceId}`), false, 'source removed with its only card')
  assert.ok(state.images.includes(a2.id) && state.images.includes(a3.id), 'remaining images kept')
  const promoted = state.cards.find((c) => c.id === a2.id)
  const repointed = state.cards.find((c) => c.id === a3.id)
  assert.equal(promoted.duplicateOf, null, 'earliest copy promoted to original')
  assert.equal(promoted.duplicateState, null)
  assert.equal(repointed.duplicateOf, a2.id, 'later copy repointed to the promoted original')
  assert.equal(repointed.duplicateState, 'high')
  assert.ok(state.images.includes(`src:${promoted.sourceId}`), 'promoted copy keeps its source')
  assert.ok(state.images.includes(`src:${repointed.sourceId}`), 'repointed copy keeps its source')
  assert.equal(state.images.includes(`src:${a1.sourceId}`), false, 'deleted original source removed')
  // Duplicate tag survives on the repointed copy; Match tag stays for both
  // scans in the same contact.
  const tags = await page.evaluate(() =>
    [...document.querySelectorAll('.current .card-row')].map((el) => ({
      copy: [...el.querySelectorAll('.tag.copy')].map((t) => t.textContent.trim()),
      match: [...el.querySelectorAll('.tag')].filter((t) => t.textContent.trim() === 'Match').length,
    })),
  )
  assert.deepEqual(tags.map((t) => t.copy).sort(), [[], ['Duplicate']])
  assert.equal(tags.reduce((n, t) => n + t.match, 0), 2)

  // Select all / Clear / Done and a second delete that empties the session.
  await click('Select')
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '2 selected',
  )
  await toolbar.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '0 selected',
  )
  assert.equal(await toolbar.getByRole('button', { name: 'Delete', exact: true }).isDisabled(), true)
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click()
  await toolbar.getByRole('button', { name: 'Done', exact: true }).click()
  await toolbar.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.current .card-row .select-box').count(), 0)
  assert.equal(await currentRows().count(), 2)
  await click('Select')
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click()
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 2 selected scans?')
  await dialog.getByRole('button', { name: 'Delete 2 scans', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.querySelectorAll('.current .card-row').length === 0)
  await page.getByText('No cards yet', { exact: true }).waitFor()
  state = await readState(page)
  assert.equal(state.cards.length, 0)
  assert.equal(state.images.length, 0)

  // ---------- Pending OCR: deleting an in-progress scan cannot resurrect it ----------
  await page.locator('input[type=file]').setInputFiles([
    { name: 'pending-a.png', mimeType: 'image/png', buffer: amelia },
    { name: 'pending-c.png', mimeType: 'image/png', buffer: marcus },
    { name: 'pending-d.png', mimeType: 'image/png', buffer: nina },
  ])
  await rowCount(3)
  const pending = (await readState(page)).cards.filter((c) => c.pending)
  assert.ok(pending.length >= 1, 'at least one scan is still pending after the batch saves')
  await click('Select')
  await toolbar.waitFor()
  // Rows are newest first, matching the reverse time order from the store.
  const rowOrder = (await readState(page)).cards.slice().reverse()
  const pendingRow = await page.evaluate(() =>
    [...document.querySelectorAll('.current .card-row')].findIndex(
      (el) => el.getAttribute('aria-label') === 'Select scan (reading)',
    ),
  )
  assert.ok(pendingRow >= 0, 'pending row is selectable in select mode')
  const dropped = rowOrder[pendingRow]
  assert.ok(dropped?.pending, 'chosen row was pending')
  await page.getByRole('button', { name: 'Select scan (reading)', exact: true }).first().click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '1 selected',
  )
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 1 selected scan?')
  await dialog.getByRole('button', { name: 'Delete 1 scan', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.querySelectorAll('.current .card-row').length === 2)
  await readyRows(2)
  // The remaining scans finish reading; the deleted one never comes back.
  await page.waitForFunction(
    () => [...document.querySelectorAll('.current .card-row strong')].some((s) => /Amelia Hart/.test(s.textContent)),
  )
  await page.waitForFunction(
    () => [...document.querySelectorAll('.current .card-row strong')].some((s) => /Marcus Tan/i.test(s.textContent)),
  )
  await page.waitForTimeout(1200)
  state = await readState(page)
  assert.equal(state.cards.length, 2)
  assert.equal(state.cards.some((c) => c.id === dropped.id), false, 'pending scan stays deleted')
  assert.equal(state.images.includes(dropped.id), false, 'pending scan image removed')
  assert.equal(state.images.includes(`src:${dropped.sourceId}`), false, 'pending scan source removed')
  assert.ok(state.cards.every((c) => !c.pending), 'OCR queue finished the remaining scans')
  await page.reload()
  await ready()
  await readyRows(2)
  state = await readState(page)
  assert.equal(state.cards.length, 2)
  assert.equal(state.cards.some((c) => c.id === dropped.id), false, 'stays deleted after reload')
  // Clean up for the next phase.
  await click('Select')
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click()
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 2 selected scans?')
  await dialog.getByRole('button', { name: 'Delete 2 scans', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.querySelectorAll('.current .card-row').length === 0)

  // ---------- Library: selected session selection, delete, navigation reset ----------
  await upload(amelia, 'lib-amelia.png', 1)
  await upload(marcus, 'lib-marcus.png', 2)
  await nav('Sessions')
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 1)
  await libraryRows().first().click()
  await page.waitForFunction(
    () => document.querySelectorAll('.panel.library .card-row:not(:disabled)').length === 2,
  )
  await click('Select')
  await toolbar.waitFor()
  assert.equal(await page.locator('.panel.library .card-row .select-box').count(), 2)
  await page.setViewportSize({ width: 320, height: 844 })
  assert.ok((await overflow()) <= 1, 'library selection overflows at 320px')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Select MARCUS TAN', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '1 selected',
  )
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 1 selected scan?')
  await dialog.getByRole('button', { name: 'Delete 1 scan', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(
    () => document.querySelectorAll('.panel.library .card-row').length === 1,
  )
  state = await readState(page)
  assert.equal(state.cards.length, 1)
  assert.match(state.cards[0].name, /Amelia Hart/)
  assert.equal(await toolbar.count(), 0, 'selection mode exits in Library after delete')
  // Leaving the session clears selection and mode.
  await click('Select')
  await toolbar.waitFor()
  await page.getByRole('button', { name: 'Select Amelia Hart', exact: true }).click()
  await page.getByRole('button', { name: 'All sessions', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 1)
  assert.equal(await toolbar.count(), 0)
  assert.equal(await page.locator('.panel.library .select-box').count(), 0)
  await libraryRows().first().click()
  await page.waitForFunction(
    () => document.querySelectorAll('.panel.library .card-row:not(:disabled)').length === 1,
  )
  assert.equal(await toolbar.count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Select', exact: true }).count(), 1)

  // ---------- Contacts: selecting a contact deletes all its scans ----------
  await nav('Scanner')
  // The session already holds the surviving Amelia scan from the Library phase.
  await upload(amelia, 'contact-amelia.png', 2)
  await upload(marcus, 'contact-marcus.png', 3)
  await nav('Contacts')
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 2)
  await page.setViewportSize({ width: 320, height: 844 })
  await click('Select')
  await toolbar.waitFor()
  assert.equal(await page.locator('.panel.library .row .select-box').count(), 2)
  assert.ok((await overflow()) <= 1, 'contacts selection overflows at 320px')
  await page.screenshot({ path: 'test-results/bulk-delete-contacts-320.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '2 selected',
  )
  await toolbar.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('button', { name: 'Select contact Amelia Hart', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '1 selected',
  )
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 1 selected contact?')
  await dialog.getByText(/permanently deletes 2 cards across 1 selected contact/).waitFor()
  await dialog.getByText(/cannot be undone/).waitFor()
  await dialog.getByRole('button', { name: 'Delete 1 contact', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 1)
  state = await readState(page)
  assert.equal(state.cards.length, 1)
  assert.match(state.cards[0].name, /Marcus Tan/i)
  assert.equal(await toolbar.count(), 0, 'selection mode exits in Contacts after delete')
  assert.equal(await page.getByRole('button', { name: 'Select', exact: true }).count(), 1)

  // Switching tabs resets a live selection.
  await click('Select')
  await toolbar.waitFor()
  await page.getByRole('button', { name: 'Select contact MARCUS TAN', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.bulk-bar .bulk-count')?.textContent.trim() === '1 selected',
  )
  await nav('Scanner')
  await nav('Contacts')
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 1)
  assert.equal(await toolbar.count(), 0)
  assert.equal(await page.locator('.panel.library .select-box').count(), 0)
  // Delete the last contact.
  await click('Select')
  await toolbar.getByRole('button', { name: 'Select all', exact: true }).click()
  await toolbar.getByRole('button', { name: 'Delete', exact: true }).click()
  await confirmTitle('Delete 1 selected contact?')
  await dialog.getByRole('button', { name: 'Delete 1 contact', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByText('No contacts yet', { exact: true }).waitFor()
  state = await readState(page)
  assert.equal(state.cards.length, 0)
  assert.equal(state.images.length, 0)

  console.log(
    'Bulk delete: current session, cancel/confirm, duplicate promotion, back image, pending OCR, select all/clear/done, Library session, Contacts, reset and 320px fit passed',
  )
})
