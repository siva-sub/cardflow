import assert from 'node:assert/strict'
import { site } from './site.js'
import { fixtures } from './field-controls.js'

// Fictional fixtures only (tests/field-controls.js). Covers the visible Redo
// OCR action for front and back: no-manual redo, saved and unsaved manual
// edits (Keep edits vs Replace all fields), duplicate/match exclusion
// preservation, error/empty OCR cards and paired sides.
const all = await fixtures()
const amelia = all[0].bytes // layout 0, heading first
const marcus = all[4].bytes // layout 1, different layout and colours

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
          company: c.fields?.company || '',
          title: c.fields?.title || '',
          email: c.fields?.email || '',
          raw: c.raw || '',
          error: c.error || '',
          pending: !!c.pending,
          manualKeys: c.manualKeys || [],
          edited: c.edited || 0,
          duplicateOf: c.duplicateOf || null,
          duplicateState: c.duplicateState || null,
          matchExclude: c.matchExclude || [],
          source: c.source || null,
          frontSource: c.front?.source || null,
          backSource: c.back?.source || null,
          hasBack: !!c.back,
        }))
        .sort((a, b) => a.time - b.time),
      images,
    }
  })

const patchCard = (page, id, patch, remove = []) =>
  page.evaluate(
    async ({ id, patch, remove }) => {
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const tx = db.transaction('cards', 'readwrite')
      const cards = tx.objectStore('cards')
      const card = await new Promise((res) => {
        const r = cards.get(id)
        r.onsuccess = () => res(r.result)
      })
      if (!card) throw new Error('card not found')
      const next = { ...card, ...patch }
      for (const k of remove) delete next[k]
      cards.put(next, id)
      await new Promise((res) => (tx.oncomplete = res))
      db.close()
    },
    { id, patch, remove },
  )

await site(async (page, url) => {
  page.setDefaultTimeout(30000)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = () => page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  const dialog = page.getByRole('dialog')
  const closeDialog = () =>
    page.locator('dialog[open] .sheet-head').getByRole('button', { name: 'Close', exact: true }).click()
  const rows = () => page.locator('.current .card-row')
  const readyRows = (n) =>
    page.waitForFunction(
      (count) => document.querySelectorAll('.current .card-row:not(:disabled)').length >= count,
      n,
    )
  const rowCount = (n) =>
    page.waitForFunction((count) => document.querySelectorAll('.current .card-row').length === count, n)
  const nav = (name) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
  async function upload(buffer, name, expected) {
    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer })
    await rowCount(expected)
    await readyRows(expected)
  }
  async function openRow(index) {
    await rows().nth(index).click()
    await dialog.getByText('Review card', { exact: true }).waitFor()
  }
  async function waitCard(id, check) {
    for (let i = 0; i < 220; i++) {
      const card = (await readState(page)).cards.find((c) => c.id === id)
      if (card && !card.pending && check(card)) return card
      await page.waitForTimeout(150)
    }
    throw new Error(`card did not settle as expected: ${id}`)
  }
  const rowIndexFor = async (id) => {
    const cards = (await readState(page)).cards.slice().sort((a, b) => b.time - a.time)
    return cards.findIndex((c) => c.id === id)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await ready()
  await page.context().setOffline(true)

  // ---------- A) Visible Redo OCR, no manual edits runs immediately ----------
  await upload(amelia, 'amelia.png', 1)
  const [a1] = (await readState(page)).cards
  await openRow(0)
  const adjust = dialog.locator('.pair.adjust')
  assert.equal(await adjust.getByRole('button', { name: 'Redo OCR', exact: true }).count(), 1)
  assert.equal(await adjust.getByRole('button', { name: 'Crop & rotate', exact: true }).count(), 1)
  assert.equal(await dialog.locator('details').getByRole('button', { name: 'Redo OCR' }).count(), 0)
  await adjust.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByText('Reading card again…', { exact: true }).waitFor()
  const r1 = await waitCard(a1.id, (c) => c.raw.includes('Amelia'))
  assert.equal(r1.name, 'Amelia Hart')
  assert.equal(r1.error, '')
  assert.equal(r1.manualKeys.length, 0)
  assert.match(r1.raw, /Amelia Hart/)

  // ---------- B) Saved manual edit: Cancel, Keep edits, Replace all ----------
  await openRow(0)
  await dialog.getByLabel('Company', { exact: true }).fill('Manual Co')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await readyRows(1)
  let state = await readState(page)
  assert.equal(state.cards[0].company, 'Manual Co')
  assert.ok(state.cards[0].manualKeys.includes('company'))
  await openRow(0)
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByText(/1 manually edited field was changed/).waitFor()
  await page.setViewportSize({ width: 320, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `redo dialog overflows at 320px: ${overflow}`)
  await page.screenshot({ path: 'test-results/redo-ocr-320.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor({ state: 'hidden' })
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Keep edits', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const kept = await waitCard(a1.id, (c) => c.raw.includes('Amelia'))
  assert.equal(kept.company, 'Manual Co', 'manual field kept')
  assert.equal(kept.name, 'Amelia Hart', 'non-manual field refreshed')
  assert.ok(kept.manualKeys.includes('company'))
  await openRow(0)
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Replace all fields', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const replaced = await waitCard(a1.id, (c) => c.raw.includes('Amelia') && c.company !== 'Manual Co')
  assert.notEqual(replaced.company, 'Manual Co', 'manual edit replaced by fresh OCR')
  assert.equal(replaced.company, '', 'fresh extraction for this fictional layout has no company')
  assert.equal(replaced.name, 'Amelia Hart')
  assert.match(replaced.email, /amelia@silver\.example/)
  assert.equal(replaced.manualKeys.length, 0, 'manual keys cleared')
  assert.equal(replaced.edited, 0, 'edited marker cleared')

  // ---------- C) Unsaved edits: Keep vs Replace ----------
  await openRow(0)
  await dialog.getByLabel('Job title', { exact: true }).fill('Unsaved Title')
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByText(/1 manually edited field was changed/).waitFor()
  await dialog.getByRole('button', { name: 'Keep edits', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const unsavedKept = await waitCard(a1.id, (c) => c.title === 'Unsaved Title')
  assert.equal(unsavedKept.title, 'Unsaved Title', 'unsaved edit kept')
  assert.equal(unsavedKept.company, '', 'other fields fresh')
  assert.ok(unsavedKept.manualKeys.includes('title'))
  await openRow(0)
  await dialog.getByLabel('Job title', { exact: true }).fill('Second Manual')
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Replace all fields', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const unsavedReplaced = await waitCard(a1.id, (c) => c.title !== 'Second Manual' && c.title !== 'Unsaved Title')
  assert.equal(unsavedReplaced.title, 'Marketing Director', 'fresh title after replace')
  assert.equal(unsavedReplaced.name, 'Amelia Hart')
  assert.equal(unsavedReplaced.manualKeys.length, 0)

  // ---------- D) Duplicate hint and matching exclusion survive a redo ----------
  await upload(amelia, 'amelia-2.png', 2)
  await upload(amelia, 'amelia-3.png', 3)
  await page.waitForFunction(
    () => document.querySelectorAll('.current .card-row .tag.copy').length === 2,
  )
  state = await readState(page)
  const [, a2, a3] = state.cards.filter((c) => /Amelia Hart/.test(c.name))
  assert.equal(a2.duplicateOf, a1.id)
  assert.equal(a3.duplicateOf, a1.id)
  await openRow(await rowIndexFor(a2.id))
  await dialog.getByText('Duplicate scan', { exact: true }).waitFor()
  await dialog.getByLabel('Company', { exact: true }).fill('Dup Manual')
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Keep edits', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const dupKept = await waitCard(a2.id, (c) => c.company === 'Dup Manual' && c.raw.includes('Amelia'))
  assert.equal(dupKept.duplicateOf, a1.id, 'duplicate link kept through redo')
  assert.equal(dupKept.duplicateState, 'high')

  // Separate one scan in Matching scans, then redo it with a manual name edit.
  await nav('Contacts')
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 1)
  await page.locator('.panel.library .row').first().click()
  await dialog.getByText('Matching scans', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: /Not the same/ }).first().click()
  await dialog.getByText('1 scan was separated into its own contact.', { exact: true }).waitFor()
  await closeDialog()
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 2)
  await page.locator('.panel.library .row').filter({ hasNotText: 'scans' }).click()
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await dialog.getByText('Kept separate from matching scans', { exact: true }).waitFor()
  const separatedId = (
    await readState(page)
  ).cards.find((c) => c.matchExclude.length > 0)?.id
  assert.ok(separatedId, 'separated card has matchExclude')
  await dialog.getByLabel('Full name', { exact: true }).fill('Separated Manual')
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Keep edits', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const sepKept = await waitCard(separatedId, (c) => c.name === 'Separated Manual')
  assert.ok(sepKept.matchExclude.length === 2, 'matching exclusions kept through redo')
  assert.ok(sepKept.duplicateOf === a1.id || sepKept.duplicateReviewed, 'duplicate hint kept or reviewed')
  await page.waitForFunction(() => document.querySelectorAll('.panel.library .row').length === 2)
  await nav('Scanner')
  await readyRows(3)

  // ---------- E) Error and empty OCR cards can be redone ----------
  await upload(marcus, 'marcus.png', 4)
  state = await readState(page)
  const m = state.cards.find((c) => /Marcus Tan/i.test(c.name))
  await patchCard(
    page,
    m.id,
    { raw: '', error: 'OCR', fields: {}, qr: [], lines: [], pending: false, fieldVersion: 2 },
    ['manualKeys', 'edited'],
  )
  await page.reload()
  await ready()
  await readyRows(4)
  await openRow(await rowIndexFor(m.id))
  await dialog.getByText(/OCR failed/).waitFor()
  assert.equal(await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).count(), 1)
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const errorFixed = await waitCard(m.id, (c) => !!c.raw && !c.error)
  assert.match(errorFixed.name, /Marcus Tan/i, 'error card recovered by redo')
  await patchCard(
    page,
    m.id,
    { raw: '', error: null, fields: {}, qr: [], lines: [], pending: false, fieldVersion: 2 },
    ['manualKeys', 'edited'],
  )
  await page.reload()
  await ready()
  await readyRows(4)
  await openRow(await rowIndexFor(m.id))
  await dialog.getByText(/No readable text or QR code found/).waitFor()
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const emptyFixed = await waitCard(m.id, (c) => !!c.raw)
  assert.match(emptyFixed.name, /Marcus Tan/i, 'empty OCR card recovered by redo')

  // ---------- F) Paired card: Redo on Back, Keep vs Replace, per-side source ----------
  await click('Front & back')
  await dialog.getByText('Front & back', { exact: true }).waitFor()
  await dialog.getByLabel('Side photo').setInputFiles({ name: 'pair-front.png', mimeType: 'image/png', buffer: amelia })
  await dialog.getByText('Upload back', { exact: true }).waitFor()
  await dialog.getByLabel('Side photo').setInputFiles({ name: 'pair-back.png', mimeType: 'image/png', buffer: amelia })
  await dialog.getByText('Save both sides', { exact: true }).waitFor()
  await click('Save both sides')
  await dialog.waitFor({ state: 'hidden' })
  await rowCount(5)
  await readyRows(5)
  state = await readState(page)
  const pair = state.cards[state.cards.length - 1]
  assert.ok(pair.frontSource?.id && pair.backSource?.id, 'both sides keep an original photo')
  assert.notEqual(pair.frontSource.id, pair.backSource.id)
  assert.ok(state.images.includes(`src:${pair.frontSource.id}`))
  assert.ok(state.images.includes(`src:${pair.backSource.id}`))
  await openRow(0)
  await dialog.getByRole('button', { name: 'Back', exact: true }).click()
  assert.equal(await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).count(), 1)
  await dialog.getByLabel('Job title', { exact: true }).fill('Back Manual')
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Keep edits', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const backKept = await waitCard(pair.id, (c) => c.title === 'Back Manual')
  assert.equal(backKept.name, 'Amelia Hart', 'front field kept while back refreshed')
  assert.equal(backKept.frontSource.id, pair.frontSource.id, 'front source kept')
  assert.equal(backKept.backSource.id, pair.backSource.id, 'back source kept')
  await openRow(0)
  await dialog.getByRole('button', { name: 'Back', exact: true }).click()
  await dialog.getByLabel('Job title', { exact: true }).fill('Back Replace')
  await dialog.getByRole('button', { name: 'Redo OCR', exact: true }).click()
  await dialog.getByText('Redo OCR?', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Replace all fields', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  const backReplaced = await waitCard(pair.id, (c) => c.title !== 'Back Replace' && c.title !== 'Back Manual')
  assert.equal(backReplaced.title, 'Marketing Director', 'paired back fresh after replace')
  assert.equal(backReplaced.name, 'Amelia Hart', 'unselected front fields kept')
  assert.equal(backReplaced.frontSource.id, pair.frontSource.id)
  assert.equal(backReplaced.backSource.id, pair.backSource.id)
  assert.equal(backReplaced.manualKeys.length, 0)

  console.log(
    'Redo OCR: visible button, no-manual, saved/unsaved Keep vs Replace, duplicate+matchExclude kept, error/empty recovery, paired front/back and 320px passed',
  )
})
