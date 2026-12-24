import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { site } from './site.js'
import { scenes } from './scenes.js'
import { fixtures } from './field-controls.js'

// Fictional fixtures only. Covers retaining the original photo/frame, editing
// the crop from the full image (corners, Reset, Whole photo, turns), recovering
// text outside the detected card, the old-card "Choose original photo"
// fallback, source cleanup (shared vs last reference) and archive exclusion.
const all = await fixtures()
const amelia = all[0].bytes
await scenes()
const paper = await readFile('test-results/paper.png')

// A full photo with one card on the left and text OUTSIDE the card on the right.
const card = await sharp(amelia).resize({ width: 820 }).png().toBuffer()
const extra = Buffer.from(
  `<svg width="1500" height="900" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="#e8e3d8"/>
  <g font-family="DejaVu Sans, sans-serif" fill="#14243c">
    <text x="960" y="330" font-size="64" font-weight="700">EXTRA NOTE</text>
    <text x="960" y="420" font-size="46">Recovered Co</text>
    <text x="960" y="500" font-size="38">recovered@example.com</text>
    <text x="960" y="580" font-size="36">+1 415 555 0199</text>
  </g></svg>`,
)
const scene = await sharp(extra)
  .composite([{ input: card, left: 60, top: 150 }])
  .png()
  .toBuffer()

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
          raw: c.raw || '',
          pending: !!c.pending,
          source: c.source || null,
          frontSource: c.front?.source || null,
          backSource: c.back?.source || null,
          manualKeys: c.manualKeys || [],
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
      const next = { ...card, ...patch }
      for (const k of remove) delete next[k]
      cards.put(next, id)
      await new Promise((res) => (tx.oncomplete = res))
      db.close()
      return next
    },
    { id, patch, remove },
  )

const imageInfo = (page, key) =>
  page.evaluate(async (key) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const blob = await new Promise((res) => {
      const r = db.transaction('images').objectStore('images').get(key)
      r.onsuccess = () => res(r.result)
    })
    db.close()
    if (!blob) return null
    const bmp = await createImageBitmap(blob)
    const out = { size: blob.size, width: bmp.width, height: bmp.height }
    bmp.close?.()
    return out
  }, key)

const deleteImageKey = (page, key) =>
  page.evaluate(async (key) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('cardflow:' + new URL('.', location.href).pathname)
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const tx = db.transaction('images', 'readwrite')
    tx.objectStore('images').delete(key)
    await new Promise((res) => (tx.oncomplete = res))
    db.close()
  }, key)

const near = (a, b, tol = 0.003) => Math.abs(a - b) <= tol
const fullQuad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]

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
  const polygon = () =>
    page.evaluate(() =>
      [...document.querySelector('.crop-box polygon').points].map((p) => [p.x, p.y]),
    )
  const boxImage = () =>
    page.evaluate(() => {
      const img = document.querySelector('.crop-box img')
      return { w: img.naturalWidth, h: img.naturalHeight }
    })
  const transform = () => page.evaluate(() => document.querySelector('.crop-box').style.transform)
  const rowIndexFor = async (id) => {
    const cards = (await readState(page)).cards.slice().sort((a, b) => b.time - a.time)
    return cards.findIndex((c) => c.id === id)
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
    throw new Error(`card did not settle: ${id}`)
  }
  async function upload(buffer, name, expected) {
    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer })
    await rowCount(expected)
    await readyRows(expected)
  }
  async function openCrop(rowIndex) {
    await openRow(rowIndex)
    await click('Crop & rotate')
    await dialog.getByText('Straighten card', { exact: true }).waitFor()
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url)
  await ready()
  await page.context().setOffline(true)

  // ---------- 1) Upload keeps the full source and the initial quad ----------
  await page.locator('input[type=file]').setInputFiles({ name: 'scene.png', mimeType: 'image/png', buffer: scene })
  await rowCount(1)
  await readyRows(1)
  await page.waitForFunction(
    () => [...document.querySelectorAll('.current .card-row strong')].some((s) => /Amelia Hart/.test(s.textContent)),
  )
  let state = await readState(page)
  const sceneCard = state.cards[0]
  assert.ok(sceneCard.source, 'upload stores source metadata')
  assert.equal(sceneCard.source.width, 1500)
  assert.equal(sceneCard.source.height, 900)
  assert.equal(sceneCard.source.turns, 0)
  assert.equal(sceneCard.source.quad.length, 4)
  assert.ok(
    !near(sceneCard.source.quad[0][0], 0) || !near(sceneCard.source.quad[2][0], 1),
    'initial quad is the detected card, not the whole photo',
  )
  assert.ok(state.images.includes(`src:${sceneCard.source.id}`), 'source blob stored under src:')
  const sceneSrc = await imageInfo(page, `src:${sceneCard.source.id}`)
  const sceneCrop = await imageInfo(page, sceneCard.id)
  assert.equal(sceneSrc.width, 1500, 'source keeps full photo width')
  assert.equal(sceneSrc.height, 900)
  assert.ok(sceneCrop.width < 1500 || sceneCrop.height < 900, 'saved crop is smaller than the source')
  console.log(
    `scene storage: source=${(sceneSrc.size / 1024).toFixed(0)}KB (${sceneSrc.width}x${sceneSrc.height}), crop=${(sceneCrop.size / 1024).toFixed(0)}KB (${sceneCrop.width}x${sceneCrop.height})`,
  )
  // The initial OCR only covers the card; the outside text is not read yet.
  assert.doesNotMatch(sceneCard.raw, /EXTRA NOTE|Recovered Co/)

  // Source metadata never ships in the archive; sources are not card photos.
  await click('Export')
  const download = page.waitForEvent('download')
  await page.getByText('Full scan archive', { exact: true }).click()
  const archive = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(archive.contacts.length, 1)
  assert.equal(archive.contacts[0].sources.length, 1)
  assert.match(archive.contacts[0].sources[0].image, /^data:image/)
  assert.doesNotMatch(JSON.stringify(archive), /"source"|src:/)

  // ---------- 2) Manual edit survives; crop edits the full photo ----------
  await openRow(0)
  await dialog.getByLabel('Company', { exact: true }).fill('Manual Co')
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await readyRows(1)

  await openCrop(0)
  await dialog.getByText(/Full original photo \(1500 × 900\)/).waitFor()
  await page.waitForFunction(() => document.querySelector('.crop-box img')?.naturalWidth === 1500)
  assert.deepEqual(await boxImage(), { w: 1500, h: 900 }, 'crop editor shows the full source')
  const startPoints = await polygon()
  for (let i = 0; i < 4; i++) {
    assert.ok(near(startPoints[i][0], sceneCard.source.quad[i][0]), `initial corner ${i} x`)
    assert.ok(near(startPoints[i][1], sceneCard.source.quad[i][1]), `initial corner ${i} y`)
  }
  // Keyboard moves a corner outward; Reset returns to the stored region.
  await dialog.getByRole('button', { name: 'Corner 1', exact: true }).focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowLeft')
  const moved = await polygon()
  assert.ok(moved[0][1] < startPoints[0][1] || moved[0][0] < startPoints[0][0], 'corner moved outward')
  await click('Reset')
  const resetPoints = await polygon()
  for (let i = 0; i < 4; i++) {
    assert.ok(near(resetPoints[i][0], startPoints[i][0], 0.004), `reset corner ${i} x`)
    assert.ok(near(resetPoints[i][1], startPoints[i][1], 0.004), `reset corner ${i} y`)
  }
  // Whole photo + 320px fit.
  await click('Whole photo')
  const whole = await polygon()
  for (let i = 0; i < 4; i++) {
    assert.ok(near(whole[i][0], fullQuad[i][0]), `whole corner ${i} x`)
    assert.ok(near(whole[i][1], fullQuad[i][1]), `whole corner ${i} y`)
  }
  await page.setViewportSize({ width: 320, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(overflow <= 1, `crop editor overflows at 320px: ${overflow}`)
  await page.screenshot({ path: 'test-results/crop-source-320.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Apply & reread')
  await dialog.waitFor({ state: 'hidden' })
  const extended = await waitCard(sceneCard.id, (c) => /EXTRA NOTE|Recovered/.test(c.raw))
  assert.match(extended.raw, /EXTRA NOTE|Recovered Co/, 'extending to the whole photo recovers outside text')
  assert.equal(extended.company, 'Manual Co', 'manual field kept across crop reread')
  assert.equal(extended.name, 'Amelia Hart')
  assert.equal(extended.source.id, sceneCard.source.id, 'source id kept')
  assert.equal(extended.source.width, 1500)
  assert.equal(extended.source.height, 900)
  assert.equal(extended.source.turns, 0)
  for (let i = 0; i < 4; i++) {
    assert.ok(near(extended.source.quad[i][0], fullQuad[i][0]), `stored whole corner ${i} x`)
    assert.ok(near(extended.source.quad[i][1], fullQuad[i][1]), `stored whole corner ${i} y`)
  }
  const bigCrop = await imageInfo(page, sceneCard.id)
  assert.ok(bigCrop.width > 1200 && bigCrop.height > 700, 'crop grew with the extended region')

  // ---------- 3) Old card: fallback note, chooser, Cancel stores nothing ----------
  await upload(amelia, 'old-card.png', 2)
  state = await readState(page)
  const oldCard = state.cards[state.cards.length - 1]
  assert.ok(oldCard.source, 'new upload has a source')
  await patchCard(page, oldCard.id, {}, ['source'])
  await deleteImageKey(page, `src:${oldCard.source.id}`)
  await page.reload()
  await ready()
  await readyRows(2)
  state = await readState(page)
  assert.equal(state.cards.find((c) => c.id === oldCard.id).source, null, 'old card lacks source')
  assert.equal(state.images.includes(`src:${oldCard.source.id}`), false)
  const imagesBefore = state.images.length
  await openCrop(await rowIndexFor(oldCard.id))
  await dialog
    .getByText('Showing the saved crop. Choose the original photo to extend the crop.', { exact: true })
    .waitFor()
  assert.equal(await dialog.getByRole('button', { name: 'Whole photo', exact: true }).count(), 0)
  assert.equal(await dialog.getByRole('button', { name: 'Choose original photo', exact: true }).count(), 1)
  await page.screenshot({ path: 'test-results/crop-source-fallback.png' })
  await click('Cancel')
  await dialog.getByText('Review card', { exact: true }).waitFor()
  await closeDialog()
  state = await readState(page)
  assert.equal(state.cards.find((c) => c.id === oldCard.id).source, null, 'Cancel stores no source')
  assert.equal(state.images.length, imagesBefore, 'Cancel adds no source image')

  // Choose the original photo, then Apply unrotated: source + extended crop stored.
  await openCrop(await rowIndexFor(oldCard.id))
  await dialog.getByLabel('Choose original photo').setInputFiles({ name: 'scene-original.png', mimeType: 'image/png', buffer: scene })
  await dialog.getByText(/Full original photo \(1500 × 900\)/).waitFor()
  await page.waitForFunction(() => document.querySelector('.crop-box img')?.naturalWidth === 1500)
  assert.equal(await dialog.getByRole('button', { name: 'Whole photo', exact: true }).count(), 1)
  state = await readState(page)
  assert.equal(state.cards.find((c) => c.id === oldCard.id).source, null, 'source is not stored before Apply')
  await click('Apply & reread')
  await dialog.waitFor({ state: 'hidden' })
  const oldExtended = await waitCard(oldCard.id, (c) => /EXTRA NOTE|Recovered/.test(c.raw) && !!c.source)
  assert.equal(oldExtended.source.width, 1500)
  assert.equal(oldExtended.source.height, 900)
  assert.equal(oldExtended.source.turns, 0)
  for (let i = 0; i < 4; i++) {
    assert.ok(near(oldExtended.source.quad[i][0], fullQuad[i][0]), `chosen corner ${i} x`)
    assert.ok(near(oldExtended.source.quad[i][1], fullQuad[i][1]), `chosen corner ${i} y`)
  }
  const oldSrcKey = `src:${oldExtended.source.id}`
  state = await readState(page)
  assert.ok(state.images.includes(oldSrcKey), 'chosen original stored on Apply')
  assert.match(state.cards.find((c) => c.id === oldCard.id).raw, /EXTRA NOTE|Recovered Co/)
  const oldFlat = await imageInfo(page, oldCard.id)
  assert.ok(oldFlat.width > oldFlat.height, 'whole-photo crop is landscape')
  const oldSrc = await imageInfo(page, oldSrcKey)
  console.log(
    `old-card chooser: source=${(oldSrc.size / 1024).toFixed(0)}KB (${oldSrc.width}x${oldSrc.height}), crop=${(oldFlat.size / 1024).toFixed(0)}KB (${oldFlat.width}x${oldFlat.height})`,
  )

  // Rotation persistence: rotate 90 degrees and Apply. The text is now vertical,
  // so OCR recovery is not asserted here; the source turns and portrait crop are.
  await openCrop(await rowIndexFor(oldCard.id))
  await dialog.getByText(/Full original photo \(1500 × 900\)/).waitFor()
  await click('Rotate')
  assert.match(await transform(), /rotate\(90deg\)/)
  await click('Apply & reread')
  await dialog.waitFor({ state: 'hidden' })
  const turned = await waitCard(oldCard.id, (c) => c.source?.turns === 1 && c.source?.id === oldExtended.source.id)
  assert.equal(turned.source.width, 1500)
  assert.equal(turned.source.height, 900)
  for (let i = 0; i < 4; i++) {
    assert.ok(near(turned.source.quad[i][0], fullQuad[i][0]), `turned corner ${i} x`)
    assert.ok(near(turned.source.quad[i][1], fullQuad[i][1]), `turned corner ${i} y`)
  }
  const rotated = await imageInfo(page, oldCard.id)
  assert.ok(rotated.height > rotated.width, 'rotated crop is portrait')
  state = await readState(page)
  assert.ok(state.images.includes(oldSrcKey), 'source blob kept across rotation')

  // Reopen: turns restored; Reset keeps the initial quad+turns; Whole photo clears turns.
  await openCrop(await rowIndexFor(oldCard.id))
  await dialog.getByText(/Full original photo \(1500 × 900\)/).waitFor()
  assert.match(await transform(), /rotate\(90deg\)/, 'saved turns restored when reopening')
  await click('Reset')
  await page.waitForTimeout(200)
  assert.match(await transform(), /rotate\(90deg\)/, 'Reset keeps the initial turns')
  await click('Whole photo')
  await page.waitForTimeout(200)
  assert.match(await transform(), /rotate\(0deg\)/, 'Whole photo resets turns to 0')
  await click('Apply & reread')
  await dialog.waitFor({ state: 'hidden' })
  const unturned = await waitCard(oldCard.id, (c) => c.source?.turns === 0 && /EXTRA NOTE|Recovered/.test(c.raw))
  assert.equal(unturned.source.turns, 0)
  assert.equal(unturned.source.id, oldExtended.source.id, 'source id kept through Whole photo')
  const flat = await imageInfo(page, oldCard.id)
  assert.ok(flat.width > flat.height, 'Whole photo crop is landscape again')
  assert.match(unturned.raw, /EXTRA NOTE|Recovered Co/)

  // ---------- 4) Shared source: kept while a card remains, removed with the last ----------
  await upload(paper, 'paper.png', 4)
  state = await readState(page)
  const paperCards = state.cards.slice(-2)
  assert.ok(paperCards[0].source && paperCards[1].source, 'both cards from one photo keep a source')
  assert.equal(paperCards[0].source.id, paperCards[1].source.id, 'cards from one photo share the source id')
  const paperId = paperCards[0].source.id
  assert.equal(paperCards[0].source.width, 1800)
  assert.equal(paperCards[0].source.height, 1300)
  assert.equal(state.images.filter((k) => k === `src:${paperId}`).length, 1, 'source written once')
  const paperSrc = await imageInfo(page, `src:${paperId}`)
  console.log(`paper shared source=${(paperSrc.size / 1024).toFixed(0)}KB (${paperSrc.width}x${paperSrc.height}) for 2 cards`)
  await openRow(await rowIndexFor(paperCards[0].id))
  await click('Delete card')
  await click('Delete')
  await dialog.waitFor({ state: 'hidden' })
  await rowCount(3)
  state = await readState(page)
  assert.ok(state.images.includes(`src:${paperId}`), 'shared source kept while the other card remains')
  assert.equal(state.cards.find((c) => c.id === paperCards[1].id).source.id, paperId)
  await openRow(await rowIndexFor(paperCards[1].id))
  await click('Delete card')
  await click('Delete')
  await dialog.waitFor({ state: 'hidden' })
  await rowCount(2)
  state = await readState(page)
  assert.equal(state.images.includes(`src:${paperId}`), false, 'source removed with its last card')

  console.log(
    'Crop from source: full-photo editor, corners/Reset/Whole photo/turns, outside-text recovery, old-card chooser, archive exclusion, shared source cleanup and 320px fit passed',
  )
})
