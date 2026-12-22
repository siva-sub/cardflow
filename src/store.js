import { refreshIdentity } from './contacts.js'
import { sideKey, frontOf, readSide, withSides } from './sides.js'
import { photo, fromFile } from './capture.js'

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
  await commit(['cards', 'images', 'sessions'], (store) => {
    for (const id of ids) {
      store('cards').delete(id)
      store('images').delete(id)
      store('images').delete(sideKey(id, 'back'))
    }
    if (session) store('sessions').delete(session.id)
  })
  publish({
    cards: data.cards.filter((c) => !ids.has(c.id)),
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
export async function capture(canvas, sid = active().id) {
  const time = Date.now()
  const { blob, thumb } = await photo(canvas)
  if (!data.sessions.some((s) => s.id === sid)) throw new Error('Session closed')
  const card = { id: uid(), sid, time, thumb, fields: {}, qr: [], raw: '', pending: true }
  await commit(['cards', 'images'], (store) => {
    store('cards').put(card, card.id)
    store('images').put(blob, card.id)
  })
  publish({ cards: [card, ...data.cards] })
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
      if (result.image) await replaceImage(next, result.image, key)
      else await save(next)
    }
  } catch (e) {
    console.error(e)
    report('Could not save results. Check storage, then reload to resume.')
  } finally {
    running = false
  }
}

async function replaceImage(card, blob, key) {
  await commit(['cards', 'images'], (store) => {
    store('cards').put(card, card.id)
    store('images').put(blob, key)
  })
  publish({ cards: data.cards.map((c) => (c.id === card.id ? card : c)) })
}

export async function adjust(card, canvas, side = 'front') {
  const { blob, thumb } = await photo(canvas)
  const change = { thumb, fixed: true, correctedDegrees: 0, raw: '', qr: [], lines: [] }
  const next = { ...card, queue: recheck(card), pending: true, pendingSide: side }
  if (side === 'back') next.back = { ...card.back, ...change }
  else if (card.front) next.front = { ...card.front, ...change }
  else Object.assign(next, change)
  await replaceImage(next, blob, sideKey(card.id, side))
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
  const next = {
    ...card,
    queue: recheck(card),
    front: frontOf(card),
    back: { thumb: back.thumb, raw: '', qr: [] },
    pending: true,
    pendingSide: existing ? 'back' : 'front',
  }
  await commit(['cards', 'images'], (store) => {
    store('cards').put(next, card.id)
    if (!existing) store('images').put(front.blob, card.id)
    store('images').put(back.blob, sideKey(card.id, 'back'))
  })
  publish({
    cards: existing ? data.cards.map((c) => (c.id === card.id ? next : c)) : [next, ...data.cards],
  })
  processNext()
}

export async function removeBack(card) {
  const next = withSides(card, card.front, undefined, data.settings.region)
  next.queue = recheck(card)
  await commit(['cards', 'images'], (store) => {
    store('cards').put(next, card.id)
    store('images').delete(sideKey(card.id, 'back'))
  })
  publish({ cards: data.cards.map((c) => (c.id === card.id ? next : c)) })
}
