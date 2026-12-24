import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { site } from './site.js'
import { fixtures } from './field-controls.js'

// Fictional fixtures only (tests/field-controls.js). Covers the mark-only crop
// duplicate hint: HIGH -> Duplicate tag, MEDIUM -> Possible duplicate, root
// flattening, originals kept, Review "Keep as separate scan", reload
// persistence, original deletion, archive stripping and 320px fit.
const all = await fixtures()
const amelia = all[0].bytes // layout 0, heading first
const marcus = all[4].bytes // layout 1, different layout and colours

const cardsState = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const cards = await new Promise((res) => {
      const r = db.transaction('cards').objectStore('cards').getAll()
      r.onsuccess = () => res(r.result)
    })
    db.close()
    return cards
      .map((c) => ({
        id: c.id,
        time: c.time,
        name: c.fields?.name || '',
        pending: !!c.pending,
        duplicateOf: c.duplicateOf || null,
        duplicateState: c.duplicateState || null,
        duplicateScore: c.duplicateScore ?? null,
        duplicateReviewed: !!c.duplicateReviewed,
      }))
      .sort((a, b) => a.time - b.time)
  })

const patchCard = (page, name, patch) =>
  page.evaluate(
    async ({ name, patch }) => {
      const db = await new Promise((res, rej) => {
        const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
      const tx = db.transaction('cards', 'readwrite')
      const store = tx.objectStore('cards')
      const cards = await new Promise((res) => {
        const r = store.getAll()
        r.onsuccess = () => res(r.result)
      })
      const card = cards.find((c) => (c.fields?.name || '') === name)
      if (!card) throw new Error(`card not found: ${name}`)
      store.put({ ...card, ...patch }, card.id)
      await new Promise((res) => (tx.oncomplete = res))
      db.close()
      return card.id
    },
    { name, patch },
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
  const rowSummary = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.current .card-row')].map((el) => ({
        text: el.innerText,
        copy: [...el.querySelectorAll('.tag.copy')].map((t) => t.textContent.trim()),
      })),
    )
  const copyCount = (n) =>
    page.waitForFunction((count) => document.querySelectorAll('.current .card-row .tag.copy').length === count, n)
  async function upload(buffer, name) {
    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer })
  }
  async function addOne(buffer, name, count) {
    await upload(buffer, name)
    await readyRows(count)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await ready()
  await page.context().setOffline(true)

  // Same card twice more and one different-layout card. The visual hint is
  // deferred; OCR still runs for every row.
  await click('Card layout')
  await page.getByRole('button', { name: /Auto detect/ }).click()
  await addOne(amelia, 'amelia-1.png', 1)
  await addOne(amelia, 'amelia-2.png', 2)
  await addOne(amelia, 'amelia-3.png', 3)
  await addOne(marcus, 'marcus.png', 4)
  await copyCount(2)

  // Root flattening: copies point at the earliest original, never at a copy.
  const cards = await cardsState(page)
  assert.equal(cards.length, 4)
  const ameliaCards = cards.filter((c) => /Amelia Hart/.test(c.name))
  const marcusCard = cards.find((c) => /Marcus Tan/i.test(c.name))
  assert.equal(ameliaCards.length, 3)
  assert.ok(marcusCard, 'Marcus Tan row saved')
  const [a1, a2, a3] = ameliaCards
  assert.equal(a1.duplicateOf, null, 'first capture stays normal')
  assert.equal(a2.duplicateOf, a1.id, 'second capture points at the original')
  assert.equal(a3.duplicateOf, a1.id, 'third capture points at the original, not the copy')
  assert.equal(a2.duplicateState, 'high')
  assert.equal(a3.duplicateState, 'high')
  assert.ok(a2.duplicateScore > 0.9 && a3.duplicateScore > 0.9, 'HIGH score stored')
  assert.equal(marcusCard.duplicateOf, null, 'different-layout card is not marked')
  assert.ok(cards.every((c) => !c.pending), 'all rows finished reading')

  // UI tags: only the two copies carry Duplicate; Match stays reserved for
  // contact matching, and the original row stays normal.
  const summary = await rowSummary()
  const ameliaRows = summary.filter((r) => /Amelia Hart/.test(r.text))
  assert.equal(ameliaRows.length, 3)
  assert.deepEqual(ameliaRows.map((r) => r.copy).sort(), [[], ['Duplicate'], ['Duplicate']])
  const marcusRow = summary.find((r) => /Marcus Tan/i.test(r.text))
  assert.ok(marcusRow && marcusRow.copy.length === 0, 'distinct card carries no duplicate tag')
  // The three identical uploads also form one contact group, so each row
  // carries the separate blue Match tag; Duplicate is its own amber tag.
  const tagCounts = await page.evaluate(() =>
    [...document.querySelectorAll('.current .card-row')].map((el) => ({
      text: el.innerText,
      match: [...el.querySelectorAll('.tag')].filter((t) => t.textContent.trim() === 'Match').length,
      copy: el.querySelectorAll('.tag.copy').length,
    })),
  )
  assert.equal(tagCounts.reduce((n, r) => n + r.match, 0), 3, 'contact-match tags stay separate')
  assert.equal(
    tagCounts.find((r) => /Marcus Tan/i.test(r.text)).match,
    0,
    'distinct card has no Match tag',
  )
  assert.equal(tagCounts.reduce((n, r) => n + r.copy, 0), 2, 'two Duplicate tags')

  // Narrow phone: the longer "Possible duplicate" label is not present yet,
  // but the Duplicate rows must not push the layout sideways.
  await page.setViewportSize({ width: 320, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `rows overflow at 320px: ${overflow}`)
  await page.setViewportSize({ width: 390, height: 844 })

  // Archive keeps all four originals and strips the visual hint.
  await click('Export')
  const download = page.waitForEvent('download')
  await page.getByText('Full scan archive', { exact: true }).click()
  const out = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(out.contacts.length, 2)
  assert.equal(out.contacts.flatMap((c) => c.sources).length, 4)
  const ameliaSources = out.contacts.find((c) =>
    c.sources.some((s) => /Amelia Hart/.test(s.fields?.name || s.raw || '')),
  )
  assert.ok(ameliaSources, 'archive keeps the Amelia group')
  assert.equal(ameliaSources.sources.length, 3)
  assert.doesNotMatch(
    JSON.stringify(out),
    /duplicateOf|duplicateState|duplicateScore|duplicateReviewed|"source"|src:/,
  )

  // Review the second copy and keep it as a separate scan.
  const firstSummary = await rowSummary()
  // Row order is newest first; pick the older of the two marked copies (A2).
  const marked = firstSummary.map((r, i) => ({ ...r, i })).filter((r) => r.copy.includes('Duplicate'))
  assert.equal(marked.length, 2)
  const a2Row = marked[marked.length - 1].i
  await rows().nth(a2Row).click()
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await dialog.getByText('Duplicate scan', { exact: true }).waitFor()
  await dialog.getByText(/same card side as Amelia Hart/).waitFor()
  await dialog.getByRole('button', { name: 'Keep as separate scan', exact: true }).click()
  await dialog.getByText('Duplicate scan', { exact: true }).waitFor({ state: 'hidden' })
  let after = await cardsState(page)
  const detached = after.find((c) => c.id === a2.id)
  assert.equal(detached.duplicateOf, null)
  assert.equal(detached.duplicateState, null)
  assert.equal(detached.duplicateReviewed, true)
  assert.equal(detached.pending, false)
  await closeDialog()
  await copyCount(1)

  // The dismissal persists after reload and the copy is not re-tagged.
  await page.reload()
  await ready()
  await readyRows(4)
  await copyCount(1)
  const reopened = await cardsState(page)
  assert.equal(reopened.find((c) => c.id === a2.id).duplicateReviewed, true)
  assert.equal(reopened.find((c) => c.id === a3.id).duplicateState, 'high')

  // Deleting the original promotes the remaining copy instead of leaving a
  // dangling pointer; the row and its fields survive.
  // Rows are newest first; find the original by its stored id, not by "first
  // untagged Amelia row" (the detached copy is untagged too).
  const byNewest = (await cardsState(page)).sort((a, b) => b.time - a.time)
  const originalRow = byNewest.findIndex((c) => c.id === a1.id)
  assert.ok(originalRow >= 0)
  await rows().nth(originalRow).click()
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Delete card' }).click()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.current .card-row').length === 3)
  await readyRows(3)
  await copyCount(0)
  after = await cardsState(page)
  assert.equal(after.length, 3)
  assert.equal(after.some((c) => c.id === a1.id), false, 'original deleted')
  const promoted = after.find((c) => c.id === a3.id)
  assert.equal(promoted.duplicateOf, null, 'remaining copy promoted to original')
  assert.equal(promoted.duplicateState, null)
  assert.equal(after.find((c) => c.id === a2.id).duplicateReviewed, true)

  // MEDIUM tier: inject a possible-duplicate hint, check the separate tag and
  // banner, and make sure its longer label still fits a 320px phone.
  await patchCard(page, 'MARCUS TAN', {
    duplicateOf: a2.id,
    duplicateState: 'medium',
    duplicateScore: 0.6,
  })
  await page.reload()
  await ready()
  await readyRows(3)
  await page.waitForFunction(
    () => document.querySelectorAll('.current .card-row .tag.copy.possible').length === 1,
  )
  const mediumSummary = await rowSummary()
  const mediumRow = mediumSummary.find((r) => /Marcus Tan/i.test(r.text))
  assert.deepEqual(mediumRow.copy, ['Possible duplicate'])
  await page.setViewportSize({ width: 320, height: 844 })
  const mediumOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  assert.ok(mediumOverflow <= 1, `Possible duplicate tag overflows at 320px: ${mediumOverflow}`)
  await page.setViewportSize({ width: 390, height: 844 })
  await rows().first().click()
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await dialog.getByText('Possible duplicate', { exact: true }).waitFor()
  await dialog.getByText(/may show the same card side as Amelia Hart/).waitFor()
  await dialog.getByRole('button', { name: 'Keep as separate scan', exact: true }).click()
  await dialog.getByText('Possible duplicate', { exact: true }).waitFor({ state: 'hidden' })
  const finalState = await cardsState(page)
  const marcusAfter = finalState.find((c) => /Marcus Tan/i.test(c.name))
  assert.equal(marcusAfter.duplicateOf, null)
  assert.equal(marcusAfter.duplicateReviewed, true)
  await closeDialog()
  await copyCount(0)

  console.log(
    'Visual duplicates: Duplicate/Possible tags, root flattening, keep separate, reload, original cleanup, archive strip and 320px fit passed',
  )
})
