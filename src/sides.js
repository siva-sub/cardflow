import { extract, labels, normalize, parseCode } from './contacts.js'
import { printedName, storedName } from './printedName.js'
import { mergeAlternateFields } from './field-ensemble.js'

export const sideKey = (id, side) => (side === 'back' ? `${id}:back` : id)

// A saved front from earlier releases has only the original OCR and contact fields.
export function frontOf(card) {
  if (card.front) return card.front
  const { thumb, fields, raw, qr, lines, regions, fixed, correctedDegrees, error, identity, source } = card
  return {
    thumb,
    fields,
    raw,
    qr,
    lines,
    regions,
    fixed,
    correctedDegrees,
    error,
    identity: identity ?? storedName(raw).identity,
    ...(source ? { source } : {}),
  }
}

export function readSide(side, result, region) {
  const { lines, qr, error } = result
  if (error && !lines.length && !qr.length && side.raw) return { ...side, error }
  let fields = { ...extract(lines, qr, region), ...result.layout?.fields }
  // Suspicious cards may carry alternate OCR readings (v6s all-lines, negated,
  // 2x upscale). Merge field by field with validation; the primary reading
  // stays unless an alternative fails/passes stronger evidence.
  if (Array.isArray(result.alternates) && result.alternates.length) {
    try {
      const alternates = result.alternates
        .filter((a) => Array.isArray(a.lines) && a.lines.length)
        .map((a) => {
          const altLines = [...a.lines].sort((p, q) => (p.y ?? 0) - (q.y ?? 0) || (p.x ?? 0) - (q.x ?? 0))
          return { kind: a.kind, lines: altLines, fields: extract(altLines, qr, region) }
        })
      if (alternates.length) {
        const merged = mergeAlternateFields({ primary: fields, primaryLines: lines, alternates })
        if (merged?.fields) fields = merged.fields
      }
    } catch {
      /* alternate merge is optional; keep primary fields */
    }
  }
  return {
    ...side,
    ...(result.side
      ? {
          predictedSide: result.side,
          sideConfidence: result.sideConfidence,
          ...(result.sideSource ? { sideSource: result.sideSource } : {}),
        }
      : {}),
    thumb: result.thumb || side.thumb,
    correctedDegrees: result.degrees || side.correctedDegrees,
    fields,
    regions: result.layout?.regions,
    identity: printedName(lines).identity,
    raw: lines.map((l) => l.text).join('\n'),
    qr,
    error,
    // Pixel coordinates relative to the saved, orientation-corrected image.
    lines: lines.map(({ text, x, y, w, h, confidence }) => ({ text, x, y, w, h, confidence })),
  }
}

function combined(front, back, region) {
  // Never turn a date, ID number or unrelated code on a reverse side into a contact field.
  if (front.identity || back.identity)
    return normalize({ name: front.identity ? front.fields.name : back.fields.name })
  const fields = {}
  const contacts = [...front.qr, ...back.qr].map(parseCode)
  for (const key of Object.keys(labels)) {
    const values = [front.fields[key], back.fields[key]].filter(Boolean)
    if (['phone', 'email', 'website', 'notes'].includes(key))
      fields[key] = [...new Set(values)].join('\n')
    else fields[key] = contacts.find((c) => c[key])?.[key] || values[0]
  }
  return normalize(fields, region)
}

export function withSides(card, front, back, region) {
  const suggestions = back?.fields ? combined(front, back, region) : front.fields
  const fields = { ...suggestions }
  // Apply edits per field. Adding a reverse side may still fill a missing phone or URL.
  if (card.edited)
    for (const key of Object.keys(labels)) {
      if (card.manualKeys ? card.manualKeys.includes(key) : card.fields[key])
        fields[key] = card.fields[key]
    }
  return {
    ...card,
    ...front,
    fields,
    fieldVersion: 2,
    front: back ? front : undefined,
    back,
    qr: back ? [...new Set([...front.qr, ...back.qr])] : front.qr,
    raw: back ? [front.raw, back.raw].filter(Boolean).join('\n') : front.raw,
    error: front.error || back?.error,
    identity: front.identity || !!back?.identity,
    pending: false,
    pendingSide: undefined,
  }
}

export function withEdits(card, fields, region) {
  const normalized = normalize(fields, region)
  // Compare against a normalized baseline: OCR/layout values may be missing or
  // unnormalized, and an untouched field must never become "manually edited".
  const baseline = normalize(card.fields || {}, region)
  const prior =
    card.manualKeys || (card.edited ? Object.keys(labels).filter((k) => baseline[k]) : [])
  const updated = Object.keys(labels).filter((k) => (normalized[k] || '') !== (baseline[k] || ''))
  if (!updated.length) return card
  return {
    ...card,
    fields: normalized,
    edited: Date.now(),
    manualKeys: [...new Set([...prior, ...updated])],
  }
}
