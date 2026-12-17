import { extract } from './contacts.js'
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
    for (const name of ['cards', 'sessions', 'images', 'settings']) open.result.createObjectStore(name)
  }
  db = await request(open)
  const [cards, sessions, settings] = await Promise.all(['cards', 'sessions', 'settings'].map(readAll))
  publish({
    cards: cards.sort((a, b) => b.time - a.time),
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
    }
    if (session) store('sessions').delete(session.id)
  })
  publish({
    cards: data.cards.filter((c) => !ids.has(c.id)),
    sessions: data.sessions.filter((s) => s.id !== session?.id),
  })
  if (!active()) await newSession()
}

export async function save(card) {
  await commit(['cards'], (store) => store('cards').put(card, card.id))
  publish({ cards: data.cards.map((c) => (c.id === card.id ? card : c)) })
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
export async function importFiles(files, layout) {
  const sid = active().id
  for (const file of files) {
    try {
      const crops = await fromFile(file, layout)
      if (!crops.length)
        report('This looks like a document. Crop closer or choose Card layout to split a sheet.')
      for (const c of crops) await capture(c, sid)
    } catch (e) {
      console.error(e)
      report('Could not save this image. Check its format and device storage.')
    }
  }
}
export async function retry(card) {
  await save({ ...card, pending: true })
  processNext()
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
    worker.postMessage({ blob, fixed, mode: data.settings.mode })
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
      let result
      try {
        result = await run(await imageFor(card.id), card.fixed)
      } catch (e) {
        console.error(e)
        result = { error: 'Recognition', qr: [], lines: [] }
      }
      if (result.error) {
        worker?.terminate()
        worker = null
      }
      if (!data.cards.some((c) => c.id === card.id)) continue
      const { lines, qr, error } = result
      const fields = extract(lines, qr, data.settings.region)
      const retained = card.edited ? card.fields : fields
      const next = {
        ...card,
        thumb: result.thumb || card.thumb,
        correctedDegrees: result.degrees || card.correctedDegrees,
        fields: retained,
        raw: lines.map((l) => l.text).join('\n') || card.raw,
        qr: qr.length ? qr : card.qr,
        error,
        pending: false,
      }
      if (result.image) await replaceImage(next, result.image)
      else await save(next)
    }
  } catch (e) {
    console.error(e)
    report('Could not save results. Check storage, then reload to resume.')
  } finally {
    running = false
  }
}

async function replaceImage(card, blob) {
  await commit(['cards', 'images'], (store) => {
    store('cards').put(card, card.id)
    store('images').put(blob, card.id)
  })
  publish({ cards: data.cards.map((c) => (c.id === card.id ? card : c)) })
}

export async function adjust(card, canvas) {
  const { blob, thumb } = await photo(canvas)
  await replaceImage({ ...card, thumb, fixed: true, pending: true }, blob)
  processNext()
}
