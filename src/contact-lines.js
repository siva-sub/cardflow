import { parsePhoneNumberFromString } from 'libphonenumber-js/min'
import { contactFeatures, mailLabel, phoneLabel, predict, reference, webLabel } from './features.js'
import weights from '../models/contact-lines.json' with { type: 'json' }

const digits = (s) => s.replace(/\D/g, '')
const sign = /^[»«†*±•·‡−-]\s*(?=\d)/
const mailbox = /^[\w%+~-]+(?:\.[\w%+~-]+)*@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}$/i
const domain = /^(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?:\/\S*)?$/i
const compact = (s) =>
  s
    .normalize('NFKC')
    .trim()
    .replace(/\s*@\s*/g, '@')
    .replace(/([\w-])\s*\.\s*(?=[a-z])/gi, '$1.')
const international = (s) => {
  if (!/^\+\d[\d ().-]{6,}\d$/.test(s)) return
  const parsed = parsePhoneNumberFromString(s, { extract: false })
  if (parsed?.isValid()) return parsed
}

// The classifier routes uncertain lines only. Its label is not a license to
// insert missing digits or construct an email from a person’s name and website.
function kind(line, lines) {
  const s = line.text.trim()
  if (!s || reference.test(s)) return
  const [, phone, email, site] = predict(contactFeatures(line, lines), weights)
  if (phone > 0.62 && digits(s).length >= 6) return 'phone'
  if (email > 0.58 && /[@©®&.]/.test(s) && !/^[a-z]\.\s+\p{L}+$/iu.test(s)) return 'email'
  if (site > 0.75 && (webLabel.test(s) || /www/i.test(s))) return 'website'
}

function valid(text, type) {
  if (type === 'phone') {
    const value = text
      .normalize('NFKC')
      .replace(phoneLabel, '')
      .replace(/^\+\s*/, '+')
    return international(value)?.number
  }
  const s = compact(
    text.replace(type === 'email' ? /^(?:e(?:-?mail)?|mail)(?:[|:\s]+|\.\s+)/i : webLabel, ''),
  ).toLowerCase()
  if ((type === 'email' ? mailbox : domain).test(s)) return s
}

export function retryType(line, lines) {
  const type = kind(line, lines)
  if (!type) return
  if (valid(line.text, type) && !(type === 'email' && line.h < 18 && line.confidence < 0.95)) return
  // Local numbers and regular prose should not incur additional inference.
  if (type === 'phone' && !/[+»«†*±•·‡−-]/.test(line.text) && !phoneLabel.test(line.text)) return
  return type
}

// Pick a whole reading from the image, never a character-by-character hybrid.
export function recoveredText(line, type, views, lines = []) {
  const votes = new Map()
  for (const view of views) {
    if (view.confidence < 0.68) continue
    const value = valid(view.text, type)
    if (!value) continue
    const candidate = votes.get(value) || { score: 0, text: view.text }
    candidate.score += view.confidence
    votes.set(value, candidate)
  }
  // Changing a syntactically complete address needs stronger evidence.
  const original = valid(line.text, type)
  if (original) {
    if (type !== 'email') return
    // A second printed web address can break a tie between two actual OCR
    // readings, but a different company domain is never substituted.
    for (const [value, candidate] of votes) {
      if (value === original) continue
      const host = value.split('@')[1].split('.')
      const end = host.slice(-2).join('.')
      const agrees =
        host.at(-2).length > 3 &&
        !original.endsWith('.' + end) &&
        lines.some(
          (l) =>
            l !== line &&
            !l.text.includes('@') &&
            compact(l.text)
              .toLowerCase()
              .endsWith('.' + end),
        )
      if (candidate.score >= 2.55 || (agrees && candidate.score >= 1.55 && !votes.has(original)))
        return candidate.text
    }
    return
  }
  const [best, runner] = [...votes.values()].sort((a, b) => b.score - a.score)
  if (!best || best.score - (runner?.score || 0) < 0.55) return
  if (best.score > 1.3 || (type === 'phone' && digits(best.text) === digits(line.text)))
    return best.text
}

// A detached country code or mailbox delimiter can be a separate OCR box.
// Join only consecutive fragments on one baseline, never across columns.
function joinParts(lines) {
  const values = lines.map((l) => (l.contactText || l.text).normalize('NFKC').trim())
  const order = lines
    .map((_, i) => i)
    .filter((i) => lines[i].h > 0 && lines[i].w > 0)
    .sort((i, j) => lines[i].x - lines[j].x)
  for (const i of order) {
    const a = lines[i]
    if (!values[i]) continue
    let right = a.x + a.w
    for (const j of order) {
      const b = lines[j],
        gap = b.x - right
      if (
        i === j ||
        !values[j] ||
        gap < -0.35 * a.h ||
        gap > 1.6 * a.h ||
        Math.abs(a.y + a.h / 2 - b.y - b.h / 2) > 0.45 * Math.max(a.h, b.h)
      )
        continue
      const left = values[i],
        next = values[j]
      const tel = left.replace(phoneLabel, '')
      const isPhone =
        (phoneLabel.test(left) || /^[+»«*]/.test(tel)) &&
        /^[+»«*]?\s*\d?[\d ()-]*$/.test(tel) &&
        digits(tel).length < 7 &&
        /^\+?\d[\d ().-]*$/.test(next)
      const email =
        left.endsWith('@') ||
        next.startsWith('@') ||
        (left.includes('@') && (left.endsWith('.') || next.startsWith('.')))
      if (!isPhone && !email) break
      values[i] = left + (isPhone ? ' ' : '') + next
      values[j] = ''
      right = b.x + b.w
    }
  }
  return values
}

export function contactReadings(lines, region) {
  const rows = joinParts(lines)
  return rows.map((s, i) => {
    if (!s) return s
    const type = kind({ ...lines[i], text: s }, lines)
    if ((type === 'email' || mailLabel.test(s)) && /[@©®&]|\(at\)|\[at\]/i.test(s)) {
      const cleaned = compact(s.replace(/^(?:e[- ]?mail|mail|e)[.:] +/i, ''))
      if (!cleaned.includes('@') && mailLabel.test(s)) {
        const fixed = cleaned.replace(mailLabel, '').replace(/\s*(?:[®©&]|\(at\)|\[at\])\s*/i, '@')
        if (mailbox.test(fixed)) return fixed
      }
      return cleaned
    }
    if (type === 'website' && !/^[a-z]\.\s+/i.test(s)) return compact(s)
    if (type !== 'phone') return s
    const raw = s
      .replace(phoneLabel, '')
      .trim()
      .replace(/^\+\s*/, '+')
    if (raw.startsWith('+')) return raw
    const marked = sign.test(raw)
    const number = raw.replace(sign, '')
    const parsed = international('+' + number)
    if (!parsed) return s
    const prefix = number.match(/^(\d{1,3})[\s.-]+/)?.[1]
    const explicit = prefix === parsed.countryCallingCode
    // A local prefix can be a valid calling code elsewhere. A grouping alone
    // is insufficient: require a damaged symbol or corroborating country hint.
    const suffix = parsed.country?.toLowerCase()
    const supported = suffix && rows.some((v) => v.toLowerCase().endsWith('.' + suffix))
    if (
      (explicit && (marked || (phoneLabel.test(s) && supported))) ||
      (marked && phoneLabel.test(s) && supported)
    ) {
      if (!marked && region && parsePhoneNumberFromString(number, region)?.isValid()) return s
      return parsed.number
    }
    return s
  })
}
