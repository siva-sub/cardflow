import { extract, qrKind } from './contacts.js'
import { printedName } from './printedName.js'

// Match the historical line benchmark. A rectangle must cover over half the OCR line.
export function coverage({ x, y, w, h }, [a, b, c, d]) {
  const dx = Math.max(0, Math.min(x + w, a + c) - Math.max(x, a))
  const dy = Math.max(0, Math.min(y + h, b + d) - Math.max(y, b))
  return (dx * dy) / (w * h || 1)
}

// One confidence threshold and one matching rule for both detectors. Do not tune on the test data.
export function prediction(line, boxes, prior, mode) {
  if (mode === 'baseline') return prior
  let best = 0,
    label = 0
  for (const box of boxes) {
    const ratio = coverage(line, box.bbox)
    if (ratio <= 0.5 || box.score < 0.25) continue
    const strength = box.score * ratio
    if (strength > best) {
      best = strength
      label = box.category_id
    }
  }
  const oneHot = prior.map((_, i) => +(label === i))
  if (mode === 'boxes') return oneHot
  // Retain text and layout hints even on matches. No detector hit means no change.
  return prior.map((p, i) => p * (1 - best) + best * oneHot[i])
}

// The visual model was trained on business cards, not identity documents or CJK layouts.
export function needsLayout(lines, qr, base) {
  if (lines.length < 2 || (base.name && base.title && base.company && (base.phone || base.email)))
    return false
  // With a split full name, there may be no company printed at all. Don't load
  // the visual model to reassign a surname if every text box is accounted for.
  if (base.name && !base.company) {
    const parts = base.name.split(' ')
    const words = lines.map((l) => l.text.trim())
    if (
      parts.length === 2 &&
      parts.every((part) => words.includes(part)) &&
      words.every(
        (s) =>
          parts.includes(s) || s === base.title || s === base.email || /^[+(). \d-]{7,}$/.test(s),
      )
    )
      return false
  }
  const printed = printedName(lines)
  if (printed.identity || printed.name) return false
  if (qr.some((code) => ['vCard', 'MECARD'].includes(qrKind(code)))) return false
  return !lines.some((l) => /[\p{Script=Han}\p{Script=Hangul}]/u.test(l.text))
}

export function refine(lines, qr, base, priors, boxes) {
  const scores = lines.map((line, i) => prediction(line, boxes, priors[i], 'hybrid'))
  const visual = extract(lines, qr, undefined, scores)
  const fields = { ...base }
  // Only resolve ambiguous labels, not deterministic phone, email, address or URL fields.
  // Keep a value the parser already found: the visual override is most useful when
  // the text model left Name, Company or Title empty (measured 42-side set: no field
  // losses, one more exact contact without address).
  for (const key of ['name', 'company', 'title']) {
    if (!fields[key] && visual[key]) fields[key] = visual[key]
  }
  // Do not duplicate a value into two previously distinct fields when a label moves.
  const before = [base.name, base.company, base.title].filter(Boolean)
  const after = [fields.name, fields.company, fields.title].filter(Boolean)
  return { scores, fields: new Set(after).size < new Set(before).size ? base : fields }
}
