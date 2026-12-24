import { refreshIdentity } from './contacts.js'
import { sideKey, frontOf, readSide, withSides } from './sides.js'
import { photo, fromFile, sourceRef, sourcePhoto } from './capture.js'
import { cropSignature, matchSignatures, classifyMatch } from './crop-match.js'

// Keep thumbnails in the index; larger JPEGs are fetched only on demand.
const key = `cardflow:${new URL('.', location.href).pathname}`
let db,
  worker,
  running = false
let data = {
  cards: [],
  sessions: [],
  settings: { auto: true, vibrate: true, region: '', mode: 'auto' },
  ready: false,
}
let notify, report
export const snapshot = () => data
function publish(next) {
  data = { ...data, ...next }
  notify(data)
}

function request(op) {
  return new Promise((resolve, reject) => {
    op.onsuccess = () => resolve(op.result)
    op.onerror = () => reject(op.error)
  })
}
function commit(stores, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    action((name) => tx.objectStore(name))
  })
}
const uid = () => crypto.randomUUID()
const readAll = (store) => request(db.transaction(store).objectStore(store).getAll())
export const imageFor = (id) => request(db.transaction('images').objectStore('images').get(id))

// Source metadata lives on the card side. Single-side cards keep it at the top
// level; paired cards keep one per side. Old cards simply have none.
export const sideSourceOf = (card, side = 'front') =>
  side === 'back' ? card?.back?.source : card?.front?.source || card?.source

// Original photo/frame for a side, when it was retained. `source:src:<id>` is
// read here; `imageFor` remains the saved crop only.
export async function sourceFor(card, side = 'front') {
  const meta = sideSourceOf(card, side)
  if (!meta?.id) return null
  try {
    const blob = await imageFor(`src:${meta.id}`)
    return blob ? { ...meta, blob } : null
  } catch {
    return null
  }
}
export async function init(update, message) {
  notify = update
  report = message
  const open = indexedDB.open(key, 1)
  open.onupgradeneeded = () => {
    for (const name of ['cards', 'sessions', 'images', 'settings'])
      open.result.createObjectStore(name)
  }
  db = await request(open)
  const [cards, sessions, settings] = await Promise.all(
    ['cards', 'sessions', 'settings'].map(readAll),
  )
  publish({
    cards: cards.map(refreshIdentity).sort((a, b) => b.time - a.time),
    sessions: sessions.sort((a, b) => b.time - a.time),
    settings: { ...data.settings, ...settings[0] },
    ready: true,
  })
  if (!sessions.some((s) => !s.end)) await newSession()
  processNext()
}

export async function settings(values) {
  const next = { ...data.settings, ...values }
  await commit(['settings'], (store) => store('settings').put(next, 1))
  publish({ settings: next })
}
export const active = () => data.sessions.find((s) => !s.end)
export async function newSession(name, resume) {
  const old = active(),
    time = Date.now()
  const date = new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short' })
  const num =
    data.sessions.filter((s) => new Date(s.time).toDateString() === new Date(time).toDateString())
      .length + 1
  const next = resume
    ? { ...resume, end: null }
    : { id: uid(), name: name?.trim() || `${date} · Session ${num}`, custom: !!name?.trim(), time }
  const keep = old && data.cards.some((c) => c.sid === old.id)
  const ended = keep && { ...old, end: time }
  await commit(['sessions'], (store) => {
    if (old) keep ? store('sessions').put(ended, old.id) : store('sessions').delete(old.id)
    store('sessions').put(next, next.id)
  })
  publish({
    sessions: [
      next,
      ...(keep ? [ended] : []),
      ...data.sessions.filter((s) => s.id !== old?.id && s.id !== next.id),
    ],
  })
}
export async function rename(session, name) {
  const next = { ...session, name: name.trim(), custom: true }
  await commit(['sessions'], (store) => store('sessions').put(next, next.id))
  publish({ sessions: data.sessions.map((s) => (s.id === next.id ? next : s)) })
}
export async function remove(cards, session) {
  const ids = new Set(cards.map((c) => c.id))
  const updated = new Map()
  const dropSources = new Set()
  await commit(['cards', 'images', 'sessions'], (store) => {
    const all = store('cards').getAll()
    all.onsuccess = () => {
      const remaining = all.result.filter((c) => !ids.has(c.id))
      const removedCards = all.result.filter((c) => ids.has(c.id))
      const remainingIds = new Set(remaining.map((c) => c.id))
      // Removing the original of a visual duplicate group: promote the
      // earliest remaining copy to be the new original and point the other
      // copies at it, so no scan is left pointing at a deleted card. Never
      // repoint to an unrelated card.
      for (const removedId of ids) {
        const copies = remaining
          .filter((c) => c.duplicateOf === removedId && !updated.has(c.id))
          .sort((a, b) => a.time - b.time)
        if (!copies.length) continue
        const [root, ...rest] = copies
        const { duplicateOf: _o, duplicateScore: _s, duplicateState: _t, duplicateReviewed: _r, ...rootCard } = root
        updated.set(root.id, rootCard)
        for (const copy of rest) updated.set(copy.id, { ...copy, duplicateOf: root.id })
      }
      // A copy whose original is already gone stays a normal scan, flagged so
      // a later capture cannot silently re-tag it.
      for (const card of remaining) {
        if (updated.has(card.id) || !card.duplicateOf || remainingIds.has(card.duplicateOf)) continue
        const { duplicateOf: _o, duplicateScore: _s, duplicateState: _t, ...rest } = card
        updated.set(card.id, { ...rest, duplicateReviewed: true })
      }
      // Keep a shared original photo/frame while any remaining card still
      // points at it; delete it with the last reference.
      const usedSources = new Set()
      for (const card of remaining) {
        for (const id of [sideSourceOf(card, 'front')?.id, sideSourceOf(card, 'back')?.id])
          if (id) usedSources.add(id)
      }
      for (const card of removedCards) {
        for (const id of [sideSourceOf(card, 'front')?.id, sideSourceOf(card, 'back')?.id])
          if (id && !usedSources.has(id)) dropSources.add(id)
      }
      for (const next of updated.values()) store('cards').put(next, next.id)
      for (const id of ids) {
        store('cards').delete(id)
        store('images').delete(id)
        store('images').delete(sideKey(id, 'back'))
      }
      for (const id of dropSources) store('images').delete(`src:${id}`)
      if (session) store('sessions').delete(session.id)
    }
  })
  for (const id of ids) cropSigs.delete(id)
  for (const id of dropSources) storedSources.delete(id)
  publish({
    cards: data.cards.filter((c) => !ids.has(c.id)).map((c) => updated.get(c.id) || c),
    sessions: data.sessions.filter((s) => s.id !== session?.id),
  })
  if (!active()) await newSession()
}

// Merge only the sorting decision, never a stale copy of an edited scan.
export async function sortCard(card, queue) {
  let next
  await commit(['cards'], (store) => {
    const cards = store('cards')
    const op = cards.get(card.id)
    op.onsuccess = () => {
      const stored = op.result
      if (!stored || stored.pending || stored.queue !== card.queue) return
      next = { ...stored, queue }
      cards.put(next, card.id)
    }
  })
  if (!next) throw new Error('Card changed')
  publish({ cards: data.cards.map((c) => (c.id === card.id ? next : c)) })
}

export async function save(card) {
  await commit(['cards'], (store) => store('cards').put(card, card.id))
  publish({ cards: data.cards.map((c) => (c.id === card.id ? card : c)) })
}

// "Not the same" in Matching scans: keep the card ids this scan must never be
// grouped with. Stored on the clicked card; groups() reads both directions and
// treats a pair as a hard cannot-link. Patch the stored copy so a stale card
// snapshot cannot drop edits made elsewhere.
export async function excludeMatches(cardId, otherIds) {
  const add = [...new Set((otherIds || []).filter((id) => id && id !== cardId))]
  if (!add.length) return
  let next
  await commit(['cards'], (store) => {
    const cards = store('cards')
    const op = cards.get(cardId)
    op.onsuccess = () => {
      const card = op.result
      if (!card) return
      next = { ...card, matchExclude: [...new Set([...(card.matchExclude || []), ...add])] }
      cards.put(next, cardId)
    }
  })
  if (next) publish({ cards: data.cards.map((c) => (c.id === cardId ? next : c)) })
}

// Undo "Not the same" for this scan: clear its own exclusions and remove its id
// from every other card's list, so the pair constraint is gone from both sides.
export async function allowMatching(cardId) {
  const updated = new Map()
  await commit(['cards'], (store) => {
    const cards = store('cards')
    const all = cards.getAll()
    all.onsuccess = () => {
      for (const card of all.result) {
        const list = Array.isArray(card.matchExclude) ? card.matchExclude : []
        if (card.id === cardId) {
          if (!list.length) continue
          const { matchExclude: _removed, ...rest } = card
          cards.put(rest, card.id)
          updated.set(card.id, rest)
        } else if (list.includes(cardId)) {
          const rest = list.filter((id) => id !== cardId)
          const next = { ...card, matchExclude: rest }
          if (!rest.length) delete next.matchExclude
          cards.put(next, card.id)
          updated.set(card.id, next)
        }
      }
    }
  })
  if (updated.size) publish({ cards: data.cards.map((c) => updated.get(c.id) || c) })
}

// "Keep as separate scan" in Review: forget the visual hint and remember that
// this card was deliberately kept apart, so a later capture never re-tags it.
export async function detachDuplicate(cardId) {
  let next
  await commit(['cards'], (store) => {
    const cards = store('cards')
    const op = cards.get(cardId)
    op.onsuccess = () => {
      const card = op.result
      if (!card || !card.duplicateOf) return
      const { duplicateOf: _o, duplicateScore: _s, duplicateState: _t, ...rest } = card
      next = { ...rest, duplicateReviewed: true }
      cards.put(next, cardId)
    }
  })
  if (next) publish({ cards: data.cards.map((c) => (c.id === cardId ? next : c)) })
}

// ---- visual duplicate hints (crop-level, mark-only) ------------------------
// Moving piles re-capture the same card side a few seconds later. A compact
// signature lets the new row point at the earliest original with the same
// visual identity. This is only a hint: rows and images are always kept, OCR
// still runs, and nothing is folded or copied. Signatures stay in memory (one
// per crop captured this page load, roughly 100 KB each) and never enter the
// database or exports.
const cropSigs = new Map()
// Source ids already written to the images store this page load. A shared
// photo/frame blob is written once, not once per card cut from it.
const storedSources = new Set()
const COPY_LIMIT = 60
const COPY_CANDIDATES = 40
const COPY_WINDOW_MS = 10 * 60 * 1000

function signatureFor(canvas) {
  try {
    const w0 = canvas.width,
      h0 = canvas.height
    if (!w0 || !h0) return null
    const s = 320 / Math.max(w0, h0)
    const w = Math.max(1, Math.round(w0 * s)),
      h = Math.max(1, Math.round(h0 * s))
    const small = document.createElement('canvas')
    small.width = w
    small.height = h
    const ctx = small.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(canvas, 0, 0, w, h)
    return cropSignature(ctx.getImageData(0, 0, w, h))
  } catch {
    return null
  }
}

function rememberCrop(cardId, sid, time, sig) {
  if (!sig) return
  cropSigs.set(cardId, { sid, time, sig })
  if (cropSigs.size <= COPY_LIMIT) return
  const old = [...cropSigs.entries()].sort((a, b) => a[1].time - b[1].time)
  for (const [id] of old.slice(0, cropSigs.size - COPY_LIMIT)) cropSigs.delete(id)
}

// One signature per duplicate root: rows that already point at an original
// must not become the runner-up and shrink the HIGH-tier margin.
function rootCandidates(sid, excludeId, time) {
  const out = []
  for (const [cardId, entry] of cropSigs) {
    if (cardId === excludeId || entry.sid !== sid || time - entry.time > COPY_WINDOW_MS) continue
    const card = data.cards.find((c) => c.id === cardId)
    if (!card || card.duplicateOf) continue
    out.push({ cardId, time: entry.time, sig: entry.sig })
  }
  out.sort((a, b) => a.time - b.time)
  return out.slice(-COPY_CANDIDATES)
}

let copyQueue = Promise.resolve()
function queueDuplicateCheck(cardId, sid, time, sig) {
  if (!sig) return
  const run = () => {
    copyQueue = copyQueue
      .then(() => markDuplicate(cardId, sid, time))
      .catch((e) => console.warn('Duplicate check unavailable', e))
  }
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1500 })
  else setTimeout(run, 40)
}

async function markDuplicate(cardId, sid, time) {
  const entry = cropSigs.get(cardId)
  if (!entry) return
  const card = data.cards.find((c) => c.id === cardId)
  if (!card || card.duplicateOf || card.duplicateReviewed) return
  const candidates = rootCandidates(sid, cardId, time)
  if (!candidates.length) return
  let result
  try {
    result = await bestCropMatch(candidates, entry.sig)
  } catch {
    return
  }
  if (!result || !result.tier || result.tier === 'none') return
  const target = candidates[result.index]
  if (!target || target.cardId === cardId) return
  let next
  await commit(['cards'], (store) => {
    const cards = store('cards')
    const op = cards.get(cardId)
    op.onsuccess = () => {
      const stored = op.result
      if (!stored || stored.duplicateOf || stored.duplicateReviewed) return
      next = {
        ...stored,
        duplicateOf: target.cardId,
        duplicateState: result.tier,
        duplicateScore: Math.round((result.score || 0) * 1000) / 1000,
      }
      cards.put(next, cardId)
    }
  })
  if (next) publish({ cards: data.cards.map((c) => (c.id === cardId ? next : c)) })
}

// Mirror findCropMatch's ordering and margin, but yield between candidates so
// a background duplicate check never blocks a live frame or a capture scan
// for a whole comparison (up to ~0.25s once the root cache is warm).
const yieldSlice = () => new Promise((resolve) => setTimeout(resolve, 0))

async function bestCropMatch(candidates, candidate) {
  const hits = []
  let sliceStart = performance.now()
  for (let i = 0; i < candidates.length; i++) {
    if (performance.now() - sliceStart > 8) {
      await yieldSlice()
      sliceStart = performance.now()
    }
    const match = matchSignatures(candidate, candidates[i].sig)
    if (match.match) hits.push({ index: i, match, score: match.ncc })
  }
  if (!hits.length) return null
  hits.sort(
    (a, b) =>
      b.score - a.score || b.match.inliers - a.match.inliers || b.match.inlierRatio - a.match.inlierRatio,
  )
  const best = hits[0]
  const second = hits[1] || null
  const margin = second ? best.score - second.score : Infinity
  return {
    index: best.index,
    score: best.score,
    margin,
    match: best.match,
    tier: classifyMatch({ ...best.match, margin }),
  }
}

export async function capture(input, sid = active().id) {
  // Accept `{ canvas, source, quad }` from uploads/camera, or a bare canvas.
  const item = input && input.canvas ? input : { canvas: input }
  const source = item.source || null
  const time = Date.now()
  const sourceMeta = source ? sourceRef(source, item.quad) : null
  const [{ blob, thumb }, sourceBlob] = await Promise.all([
    photo(item.canvas),
    source ? sourcePhoto(source) : null,
  ])
  if (!data.sessions.some((s) => s.id === sid)) throw new Error('Session closed')
  // Signature extraction is cheap (~15 ms); the candidate comparison runs
  // after the row is saved so capture and OCR timing stay unchanged.
  const sig = signatureFor(item.canvas)
  const card = {
    id: uid(),
    sid,
    time,
    thumb,
    fields: {},
    qr: [],
    raw: '',
    pending: true,
    ...(sourceMeta ? { source: sourceMeta } : {}),
  }
  const write = (withSource) =>
    commit(['cards', 'images'], (store) => {
      store('cards').put(card, card.id)
      store('images').put(blob, card.id)
      if (withSource && sourceMeta && sourceBlob) store('images').put(sourceBlob, `src:${sourceMeta.id}`)
    })
  const freshSource = !!(sourceMeta && sourceBlob && !storedSources.has(sourceMeta.id))
  if (freshSource) {
    try {
      await write(true)
      storedSources.add(sourceMeta.id)
    } catch {
      // Quota or any storage failure: the card and crop must still be saved.
      delete card.source
      await write(false)
    }
  } else {
    await write(false)
  }
  publish({ cards: [card, ...data.cards] })
  rememberCrop(card.id, sid, time, sig)
  queueDuplicateCheck(card.id, sid, time, sig)
  processNext()
  return card.id
}
// Decode one photo at a time. Save each crop before starting the next photo,
// so large selections do not retain a gallery of decoded bitmaps in memory.
export async function importFiles(files, layout, skipped = 0) {
  if (data.importing) return report('Finish adding this batch before choosing more photos.')
  const sid = active().id
  prepareReader()
  let added = 0
  let documents = 0
  try {
    for (const [index, file] of files.entries()) {
      publish({ importing: { index: index + 1, total: files.length } })
      try {
        const crops = await fromFile(file, layout)
        if (!crops.length) documents++
        for (const c of crops) {
          await capture(c, sid)
          added++
        }
      } catch {
        skipped++
      }
    }
  } finally {
    publish({ importing: null })
  }
  if (!added && documents && !skipped)
    return report('This looks like a document. Crop closer or choose Card layout to split a sheet.')
  if (!added) return report('Could not add photos. Try a JPG or PNG and check device storage.')
  const summary = `Added ${added} ${added === 1 ? 'card' : 'cards'}`
  const missed = skipped + documents
  if (missed) report(`${summary}. Skipped ${missed} ${missed === 1 ? 'file' : 'files'}.`)
  else if (files.length > 1) report(`${summary} from ${files.length} photos.`)
}
export async function retry(card, pendingSide = 'front') {
  await save({ ...card, queue: recheck(card), pending: true, pendingSide })
  processNext()
}

// A new image or OCR pass can invalidate a previous check.
const recheck = (card) => (card.queue === 'correct' ? 'review' : card.queue)
// Start WASM while the user frames the first card or a photo is being decoded.
// Never start inference or change the queue until the crop is saved.
export function prepareReader() {
  if (worker) return
  try {
    worker = new Worker('./reader.js', { type: 'module' })
    worker.onerror = () => {
      worker?.terminate()
      worker = null
    }
    worker.postMessage({ warmup: true })
  } catch {
    worker?.terminate()
    worker = null // The regular scan path handles errors and retries.
  }
}

function run(blob, fixed) {
  return new Promise((resolve, reject) => {
    worker ??= new Worker('./reader.js', { type: 'module' })
    const timer = setTimeout(() => reject(new Error('Recognition timed out')), 45000)
    worker.onmessage = ({ data }) => {
      clearTimeout(timer)
      resolve(data)
    }
    worker.onerror = (e) => {
      clearTimeout(timer)
      reject(e)
    }
    worker.postMessage({
      blob,
      fixed,
      mode: data.settings.mode,
      visual: data.settings.visual !== false,
    })
  })
}

// One reusable WASM worker, with the queue persisted before inference begins.
// Relaunching after closing the PWA will pick up any interrupted scans.
async function processNext() {
  if (running) return
  running = true
  try {
    while (data.cards.some((c) => c.pending)) {
      const card = data.cards.findLast((c) => c.pending)
      const side = card.pendingSide || 'front'
      const front = frontOf(card)
      const input = side === 'back' ? card.back : front
      const key = sideKey(card.id, side)
      let result
      try {
        result = await run(await imageFor(key), input.fixed)
      } catch (e) {
        console.error(e)
        result = { error: 'Recognition', qr: [], lines: [] }
      }
      if (result.error) {
        worker?.terminate()
        worker = null
      }
      if (!data.cards.some((c) => c.id === card.id)) continue
      const read = readSide(input, result, data.settings.region)
      const next = withSides(
        card,
        side === 'front' ? read : front,
        side === 'back' ? read : card.back,
        data.settings.region,
      )
      if (side === 'front' && card.back && !card.back.fields) {
        next.pending = true
        next.pendingSide = 'back'
      }
      await persistRead(next, result.image, key)
    }
  } catch (e) {
    console.error(e)
    report('Could not save results. Check storage, then reload to resume.')
  } finally {
    running = false
  }
}

// Persist an OCR result without dropping a visual-duplicate hint that landed
// while recognition was running: merge duplicate metadata from the stored
// copy inside the same write transaction.
async function persistRead(next, image, key) {
  let saved
  await commit(image ? ['cards', 'images'] : ['cards'], (store) => {
    const cards = store('cards')
    const op = cards.get(next.id)
    op.onsuccess = () => {
      const stored = op.result
      if (!stored) return
      const out = { ...next }
      if (stored.duplicateOf) {
        out.duplicateOf = stored.duplicateOf
        out.duplicateState = stored.duplicateState
        if (stored.duplicateScore != null) out.duplicateScore = stored.duplicateScore
      } else {
        delete out.duplicateOf
        delete out.duplicateState
        delete out.duplicateScore
      }
      if (stored.duplicateReviewed) out.duplicateReviewed = true
      saved = out
      cards.put(out, out.id)
      if (image) store('images').put(image, key)
    }
  })
  if (saved) publish({ cards: data.cards.map((c) => (c.id === next.id ? saved : c)) })
}

async function replaceImage(card, blob, key) {
  await commit(['cards', 'images'], (store) => {
    store('cards').put(card, card.id)
    store('images').put(blob, key)
  })
  publish({ cards: data.cards.map((c) => (c.id === card.id ? card : c)) })
}

// Put (or clear) the source metadata on the side being changed. Single-side
// cards keep it at the top level, paired cards under front/back.
function setSideSource(next, side, meta) {
  if (side === 'back') {
    if (!next.back) return
    if (meta) next.back = { ...next.back, source: meta }
    else if (next.back.source) {
      const { source: _s, ...rest } = next.back
      next.back = rest
    }
  } else if (next.front) {
    if (meta) next.front = { ...next.front, source: meta }
    else if (next.front.source) {
      const { source: _s, ...rest } = next.front
      next.front = rest
    }
  } else if (meta) next.source = meta
  else delete next.source
}

// Apply a new crop for one side. `sourceUpdate` is
// `{ id, quad (normalized), width, height, turns, blob? }`: an existing source
// only updates its quad/turns; a freshly chosen original photo carries its
// blob and is written with the card. Manual field edits are preserved by the
// normal reread; the pending flag is what re-runs OCR.
export async function adjust(card, canvas, side = 'front', sourceUpdate = null) {
  const { blob, thumb } = await photo(canvas)
  const change = { thumb, fixed: true, correctedDegrees: 0, raw: '', qr: [], lines: [] }
  const next = { ...card, queue: recheck(card), pending: true, pendingSide: side }
  if (side === 'back') next.back = { ...card.back, ...change }
  else if (card.front) next.front = { ...card.front, ...change }
  else Object.assign(next, change)
  const meta = sourceUpdate?.id
    ? {
        id: sourceUpdate.id,
        quad: sourceUpdate.quad,
        width: sourceUpdate.width,
        height: sourceUpdate.height,
        turns: sourceUpdate.turns || 0,
      }
    : null
  if (meta) setSideSource(next, side, meta)
  const target = sideKey(card.id, side)
  const write = (withSource) =>
    commit(['cards', 'images'], (store) => {
      store('cards').put(next, card.id)
      store('images').put(blob, target)
      if (withSource && meta && sourceUpdate?.blob) store('images').put(sourceUpdate.blob, `src:${meta.id}`)
    })
  const freshSource = !!(meta && sourceUpdate?.blob && !storedSources.has(meta.id))
  if (freshSource) {
    try {
      await write(true)
      storedSources.add(meta.id)
    } catch {
      // The chosen original could not be stored (quota); keep the new crop.
      setSideSource(next, side, null)
      await write(false)
    }
  } else {
    await write(false)
  }
  publish({ cards: data.cards.map((c) => (c.id === card.id ? next : c)) })
  processNext()
}

export async function saveBoth(front, back, existing) {
  const card = existing || {
    id: uid(),
    sid: active().id,
    time: Date.now(),
    thumb: front.thumb,
    fields: {},
    raw: '',
    qr: [],
  }
  if (existing && !data.cards.some((c) => c.id === card.id)) throw new Error('Card removed')
  // Per-side originals: a new front shot carries its source; an existing front
  // keeps the source already on the card. The back normally arrives from the
  // camera/uploader with its own source.
  const frontRef = !existing && front.source ? sourceRef(front.source, front.quad) : null
  const backRef = back.source ? sourceRef(back.source, back.quad) : null
  const frontMeta = frontRef || sideSourceOf(card, 'front') || null
  const backMeta = backRef || sideSourceOf(card, 'back') || null
  const [frontSourceBlob, backSourceBlob] = await Promise.all([
    frontRef ? sourcePhoto(front.source) : null,
    backRef ? sourcePhoto(back.source) : null,
  ])
  const frontSide = { ...frontOf(card), ...(frontMeta ? { source: frontMeta } : {}) }
  const backSide = { thumb: back.thumb, raw: '', qr: [], ...(backMeta ? { source: backMeta } : {}) }
  const next = {
    ...card,
    queue: recheck(card),
    front: frontSide,
    back: backSide,
    pending: true,
    pendingSide: existing ? 'back' : 'front',
  }
  const fresh = []
  if (frontRef && frontSourceBlob && !storedSources.has(frontRef.id)) fresh.push([frontRef.id, frontSourceBlob])
  if (backRef && backSourceBlob && !storedSources.has(backRef.id)) fresh.push([backRef.id, backSourceBlob])
  const write = (withSources) =>
    commit(['cards', 'images'], (store) => {
      store('cards').put(next, card.id)
      if (!existing) store('images').put(front.blob, card.id)
      store('images').put(back.blob, sideKey(card.id, 'back'))
      if (withSources) for (const [id, blob] of fresh) store('images').put(blob, `src:${id}`)
    })
  if (fresh.length) {
    try {
      await write(true)
      for (const [id] of fresh) storedSources.add(id)
    } catch {
      // Keep the pair; drop only the sources that could not be stored.
      for (const [id] of fresh) {
        if (frontSide.source?.id === id) delete frontSide.source
        if (backSide.source?.id === id) delete backSide.source
        if (next.source?.id === id) delete next.source
      }
      await write(false)
    }
  } else {
    await write(false)
  }
  publish({
    cards: existing ? data.cards.map((c) => (c.id === card.id ? next : c)) : [next, ...data.cards],
  })
  processNext()
}

export async function removeBack(card) {
  const next = withSides(card, card.front, undefined, data.settings.region)
  next.queue = recheck(card)
  const backSource = card.back?.source?.id
  // The back's source is removed only when nothing else still references it.
  const used = new Set()
  const keepFront = card.front?.source?.id || card.source?.id || next.front?.source?.id || next.source?.id
  if (keepFront) used.add(keepFront)
  for (const c of data.cards) {
    if (c.id === card.id) continue
    for (const id of [sideSourceOf(c, 'front')?.id, sideSourceOf(c, 'back')?.id]) if (id) used.add(id)
  }
  const dropSource = backSource && !used.has(backSource)
  await commit(['cards', 'images'], (store) => {
    store('cards').put(next, card.id)
    store('images').delete(sideKey(card.id, 'back'))
    if (dropSource) store('images').delete(`src:${backSource}`)
  })
  if (dropSource) storedSources.delete(backSource)
  publish({ cards: data.cards.map((c) => (c.id === card.id ? next : c)) })
}
