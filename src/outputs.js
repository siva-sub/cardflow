import { csvRows, labels, qrKind, vCards } from './contacts.js'
import { sideKey } from './sides.js'

export function fileStem(value) {
  return (
    value
      .normalize('NFKC')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
      .slice(0, 64)
      .replace(/^-+|-+$/g, '') || 'contacts'
  )
}

export function download(data, type, filename) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(
    data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' }),
  )
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

export function recipients(list) {
  const addresses = list
    .flatMap((g) => g.fields.email.split('\n'))
    .filter((email) => /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/u.test(email))
  return [...new Set(addresses)]
}

// Sharing a business card should never include personal notes, original QR payloads or session names.
export function publicVCard({ fields }) {
  return vCards([{ fields: { ...fields, notes: '' }, qr: [] }])
}

export function followUp(list, sessions) {
  const names = new Map(sessions.map((s) => [s.id, s.name]))
  const keys = ['name', 'company', 'title', 'email', 'phone', 'website', 'notes']
  return csvRows([
    [...keys.map((k) => labels[k]), 'Session', 'Owner', 'Next step', 'Follow up on', 'Status'],
    ...list.map(({ fields, members }) => [
      ...keys.map((k) => fields[k]),
      [...new Set(members.map((m) => names.get(m.sid)))].join('\n'),
      '',
      '',
      '',
      '',
    ]),
  ])
}

export function scanLog(list, sessions) {
  const names = new Map(sessions.map((s) => [s.id, s.name]))
  const scans = list.flatMap(({ members }, i) => members.map((m) => ({ m, group: i + 1 })))
  scans.sort((a, b) => a.m.time - b.m.time)
  return csvRows([
    [
      'Session',
      'Scanned at (UTC)',
      'Contact #',
      ...Object.values(labels),
      'QR type',
      'QR data',
      'Original OCR text',
      'Back OCR text',
      'Error',
    ],
    ...scans.map(({ m, group }) => [
      names.get(m.sid) || '',
      new Date(m.time).toISOString(),
      String(group),
      ...Object.keys(labels).map((k) => m.fields[k]),
      m.qr.map(qrKind).join('\n'),
      m.qr.join('\n'),
      (m.front || m).raw || '',
      m.back?.raw || '',
      m.error || '',
    ]),
  ])
}

function readURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function archive(list, sessions, imageFor) {
  const parts = ['{"format":"cardflow/1","sessions":', JSON.stringify(sessions), ',"contacts":[']
  for (const [i, { members, evidence: _evidence, reasons: _reasons, ...contact }] of list.entries()) {
    const sources = []
    for (const {
      id,
      thumb,
      matchExclude: _excluded,
      duplicateOf: _duplicateOf,
      duplicateScore: _duplicateScore,
      duplicateState: _duplicateState,
      duplicateReviewed: _duplicateReviewed,
      source: _source,
      ...card
    } of members) {
      if (card.back) {
        const { thumb: frontThumb, source: frontSource, ...front } = card.front
        const { thumb: backThumb, source: backSource, ...back } = card.back
        card.front = front
        card.back = { ...back, image: await readURL(await imageFor(sideKey(id, 'back'))) }
      }
      sources.push({ id, ...card, image: await readURL(await imageFor(id)) })
    }
    parts.push(new Blob([i ? ',' : '', JSON.stringify({ ...contact, sources })]))
  }
  parts.push(']}')
  return new Blob(parts, { type: 'application/json' })
}
