import { parsePhoneNumberFromString } from 'libphonenumber-js/min'
import { features, predict, role, organization, address, reference, mailLabel } from './features.js'
import { contactReadings } from './contact-lines.js'
import { printedName, storedName } from './printedName.js'
import weights from '../models/card-fields.json' with { type: 'json' }

export const labels = {
  name: 'Full name',
  company: 'Company',
  title: 'Job title',
  email: 'Email',
  phone: 'Phone',
  website: 'Website',
  address: 'Address',
  notes: 'Notes',
}
const clean = (value) => (value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()
const key = (s) =>
  clean(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const split = (value) => (value || '').split(/\n/).map(clean).filter(Boolean)
const unique = (arr) => [...new Set(arr.filter(Boolean))].join('\n')

export function phone(raw, region) {
  const value = clean(raw)
    .replace(/^tel:/i, '')
    .replace(/^00(?=\d)/, '+')
  const parsed = parsePhoneNumberFromString(value, {
    defaultCountry: region || undefined,
    extract: false,
  })
  if (parsed?.isPossible()) return parsed.number + (parsed.ext ? ` ext. ${parsed.ext}` : '')
  return value.replace(/[().\s-]/g, '')
}
function website(raw) {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    if (!url.username && !url.password && url.hostname.includes('.'))
      return url.href.replace(/\/$/, '')
  } catch {
    /* Preserve unrecognized values for correction. */
  }
  return raw
}

export function normalize(fields, region) {
  const out = Object.fromEntries(Object.keys(labels).map((k) => [k, clean(fields[k])]))
  out.email = unique(split(fields.email).map((e) => e.replace(/^mailto:/i, '').toLowerCase()))
  out.phone = unique(split(fields.phone).map((v) => phone(v, region)))
  out.website = unique(split(fields.website).map(website))
  out.notes = (fields.notes || '').trim()
  return out
}

const qrText = (raw) => (typeof raw === 'string' ? raw.replace(/\0/g, '').trim() : '')
export function qrKind(raw) {
  const text = qrText(raw)
  if (/^BEGIN:VCARD(?:\s|$)/i.test(text)) return 'vCard'
  if (/^MECARD:/i.test(text)) return 'MECARD'
  if (/^https?:\/\/\S+$/i.test(text)) return 'Link'
  if (/^mailto:.+$/i.test(text) || /^[^\s@]+@[^\s@]+\.\w+$/.test(text)) return 'Email'
  if (/^tel:.+$/i.test(text) || /^\+?\d[\d ().-]{5,}\d$/.test(text)) return 'Phone'
  return 'Text'
}

// Split before unescaping: an escaped backslash does not escape the next delimiter.
function components(value, delimiter) {
  const parts = []
  let start = 0
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\') i++
    else if (value[i] === delimiter) {
      parts.push(value.slice(start, i))
      start = i + 1
    }
  }
  return [...parts, value.slice(start)]
}

const quotedPrintable = /;(?:ENCODING=)?"?QUOTED-PRINTABLE"?(?:;|$)/i
function unfold(text) {
  const lines = []
  for (const line of text.split(/\r\n?|\n/)) {
    const prev = lines.at(-1)
    if (prev?.endsWith('=') && quotedPrintable.test(prev.split(':', 1)[0])) {
      // vCard 2.1 soft breaks can even divide the bytes of one UTF-8 character.
      lines[lines.length - 1] = prev.slice(0, -1) + line.replace(/^[ \t]/, '')
    } else if (prev && /^[ \t]/.test(line)) lines[lines.length - 1] += line.slice(1)
    else lines.push(line)
  }
  return lines
}

function decodeUri(value) {
  const target = value.replace(/^(tel|mailto):/i, '').split('?', 1)[0]
  try {
    return decodeURIComponent(target)
  } catch {
    return target
  }
}

const unescape = (value) =>
  value.replace(/\\([nN,;:\\])/g, (_, ch) => (/[nN]/.test(ch) ? '\n' : ch))
const fieldFor = { TITLE: 'title', NOTE: 'notes', TEL: 'phone', EMAIL: 'email', URL: 'website' }
const decoder = new TextDecoder()
function decodeCode(raw) {
  const fields = {}
  const source = { fields, phones: [] }
  const text = qrText(raw)
  const kind = qrKind(text)
  const me = kind === 'MECARD'
  if (!me && kind !== 'vCard') {
    if (kind === 'Link') fields.website = text
    if (kind === 'Email') fields.email = decodeUri(text).replace(/,/g, '\n')
    if (kind === 'Phone') fields.phone = decodeUri(text)
    return source
  }
  const lines = me ? components(text.slice(7), ';') : unfold(text)
  for (const line of lines) {
    if (/^END:VCARD\s*$/i.test(line)) break
    const match = line.match(/^((?:[^:"]|"[^"]*")+):([\s\S]*)$/)
    if (!match) continue
    const [, header, value] = match
    const [key, ...params] = header.toUpperCase().split(';')
    const prop = key.split('.').at(-1)
    const decode = (v) => {
      if (quotedPrintable.test(header)) {
        v = v.replace(/(?:=[0-9a-f]{2})+/gi, (hex) =>
          decoder.decode(Uint8Array.from(hex.slice(1).split('='), (byte) => parseInt(byte, 16))),
        )
      }
      return unescape(v).replace(/\r\n?/g, '\n').trim()
    }
    if (['N', 'ORG', 'ADR'].includes(prop)) {
      const parts = components(value, me ? ',' : ';').map(decode)
      if (prop === 'N') source.name = parts.slice(0, 5)
      if (prop === 'ORG') fields.company = parts.filter(Boolean).join(' · ')
      if (prop === 'ADR') fields.address = parts.filter(Boolean).join(', ')
      continue
    }
    let v = decode(value)
    if (!v) continue
    if (prop === 'FN') fields.name = v
    const field = fieldFor[prop]
    if (!field) continue
    if (prop === 'EMAIL' && /^mailto:/i.test(v)) v = decodeUri(v).replace(/,/g, '\n')
    if (prop === 'TEL') {
      if (/^tel:/i.test(v)) v = decodeUri(v)
      const types = params
        .flatMap((p) => p.replace(/^TYPE=|"/g, '').split(','))
        .filter((p) =>
          /^(HOME|WORK|CELL|VOICE|FAX|PAGER|PREF|MSG|BBS|MODEM|CAR|ISDN|VIDEO|PCS)$/.test(p),
        )
      if (types.length) source.phones.push({ value: v, types })
    }
    fields[field] = unique([fields[field], v])
  }
  if (!fields.name && source.name) {
    const [family, given, middle, prefix, suffix] = source.name
    fields.name = [prefix, given, middle, family, suffix].filter(Boolean).join(' ')
  }
  return source
}

export function parseCode(raw) {
  return decodeCode(raw).fields
}

const emailRe = /[\w.+%~-]+@[\w.-]+\.[a-z]{2,}/gi
const siteRe = /(?:https?:\/\/|www\.)[^\s|,]+|(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s|,]*)?/gi
const phoneRe = /(?:\+|\()?\d[\d ()–.-]{5,}\d(?:\s*(?:ext\.?|x)\s*\d+)?/gi

// These role and address patterns supplement the Latin training set. Do not
// infer a country for a local phone number from the script of nearby text.
const orgCJK =
  /公司|集团|集團|科技|工作室|银行|銀行|事务所|事務所|大学|大學|医院|醫院|주식회사|\(주\)|유한회사|그룹|전자$|은행$|대학교|병원$|사무소$|연구소$/u
const jobCJK =
  /经理|經理|总监|總監|董事|主管|總裁|总裁|工程师|工程師|设计师|設計師|顾问|顧問|创始人|創辦人|사장|부장|과장|팀장|실장|이사|대표|대리|주임|차장|교수|엔지니어|디자이너|연구원|매니저|개발자/u
const addrCJK =
  /地址|[省市区區县縣路街道里号號楼樓]{1}.+([区區市街路道巷号號栋楼樓]|\d)|주소|특별시|광역시|[가-힣]+[시도구군]\s+[가-힣]|[가-힣]+[로길]\s*\d/u
const shortName = /^(?:\p{Script=Han}\s*){2,4}$|^(?:\p{Script=Hangul}\s*){2,4}$/u
export function scriptNames(text) {
  const names = []
  if (/\p{Script=Hangul}/u.test(text)) names.push('Korean')
  if (/\p{Script=Han}/u.test(text)) names.push('Han')
  if (/\p{Script=Latin}/u.test(text)) names.push('Latin')
  return names.join(' + ')
}

export function lineScores(lines) {
  return lines.every((l) => l.h && l.w && isFinite(l.x) && isFinite(l.y))
    ? features(lines).map((v) => predict(v, weights))
    : []
}

// A surname isn't a company just because the detector put it in a separate box.
// Re-score a plausible pair as a whole, leaving OCR text and regions unchanged.
function nameParts(lines, candidates, first, mail) {
  const word = (c) => !c.company && /^\p{Script=Latin}[\p{Script=Latin}\p{M}’'-]+$/u.test(c.value)
  if (!first || !word(first)) return []
  const a = lines[first.index]
  const local = key(mail)
  const matches = []
  for (const next of candidates) {
    if (Math.abs(first.index - next.index) !== 1 || !word(next)) continue
    const b = lines[next.index]
    const paired = local === key(a.text + b.text) || local === key(b.text + a.text)
    if (!a.w || !b.w || !a.h || !b.h) {
      if (paired) matches.push([first, next].sort((p, q) => p.index - q.index))
      continue
    }
    const h = Math.max(a.h, b.h)
    if (Math.min(a.h, b.h) < 0.72 * h) continue
    const dy = Math.abs(a.y + a.h / 2 - b.y - b.h / 2)
    const gap = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)
    const beside = dy < 0.45 * h && gap >= -0.3 * h && gap <= (paired ? 3.5 : 2) * h
    const aligned = Math.min(Math.abs(a.x - b.x), Math.abs(a.x + a.w / 2 - b.x - b.w / 2)) < 0.8 * h
    const stacked = aligned && dy >= 0.72 * h && dy <= 1.75 * h
    if (!beside && !stacked) continue
    const parts = (beside ? a.x < b.x : a.y < b.y) ? [first, next] : [next, first]
    if (paired) return parts
    // Different font treatments or a strong visual brand prediction can mean a logo.
    const casing = (s) =>
      s === s.toUpperCase() ? 'caps' : s === s.toLowerCase() ? 'lower' : 'mixed'
    if (casing(first.value) !== casing(next.value) || first.org > 0.85 || next.org > 0.85)
      continue
    const joined = {
      // Don't let all-caps printing turn both parts into logos. Only the
      // classifier sees this version; save the original spelling and case.
      text: parts.map(({ value }) => value[0].toUpperCase() + value.slice(1).toLowerCase()).join(' '),
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      h,
      w: beside ? a.w + gap + b.w : Math.max(a.w, b.w),
    }
    const rest = lines.filter((l) => l !== a && l !== b)
    const [, org, , person] = lineScores([joined, ...rest])[0] || []
    if (rest.length && !(person > org && person > 0.4)) continue
    matches.push(parts)
  }
  return matches.length === 1 ? matches[0] : []
}

// Printed line geometry and email/domain hints help distinguish names from brands.
export function extract(lines, qr = [], region, fieldScores) {
  const printed = printedName(lines)
  // ID numbers and dates are not phone numbers. Do not infer business fields
  // from identity labels, demographic details or machine-readable ID codes.
  if (printed.identity) return normalize({ name: printed.name })
  const f = {},
    candidates = [],
    codes = qr.map(parseCode)
  const predictions = fieldScores ?? lineScores(lines)
  const rows = contactReadings(lines, region)
  for (const [i, { h = 1 }] of lines.entries()) {
    if (i === printed.label || i === printed.index) continue
    const [other, org, title, name, addr, , tel] = predictions[i] || Array(8).fill(0)
    const value = clean(rows[i])
      .replace(/\s*@\s*/g, '@')
      .replace(/^[•|:–—]+\s*/, '')
      .replace(/(\d{3})[,.](\d{3}),(\d{4})\b/g, '$1.$2.$3')
    if (!value) continue
    if (/^(zoom|meeting|registration|gst|tax)\s*(id|no)/i.test(value)) continue
    const emails = value.match(emailRe) || []
    const rest = value.replace(emailRe, ' ')
    // A labelled email with a missing @ is not a website. A failed retry
    // should keep the raw text for review, not create a misleading link.
    if (!emails.length && mailLabel.test(value) && /^\S+\s+[^\s@]+\.[a-z]{2,}$/i.test(value)) continue
    const sites = (rest.match(siteRe) || []).map((url) => url.replace(/[.)]+$/, ''))
    const isReference = reference.test(value)
    if (isReference && !emails.length && !sites.length) continue
    const phones = isReference ? [] : (rest.replace(siteRe, ' ').match(phoneRe) || []).filter(
      (s) => s.replace(/\D/g, '').length >= 7,
    )
    f.email = unique([f.email, ...emails])
    f.phone = unique([f.phone, ...phones])
    f.website = unique([f.website, ...sites])
    if (emails.length || phones.length || sites.length) {
      const restTitle = rest.replace(siteRe, '').trim()
      if (role.test(restTitle)) f.title ||= restTitle
      continue
    }
    if (/[\p{Script=Hangul}\p{Script=Han}]/u.test(value)) {
      if (addrCJK.test(value)) f.address = [f.address?.replace(/,+$/, ''), value].filter(Boolean).join(', ')
      else if (orgCJK.test(value)) f.company ||= value
      else if (jobCJK.test(value)) f.title ||= value
      else candidates.push({ value, h, other: 0, org: 0, name: shortName.test(value) ? 1.4 : 0 })
      continue
    }
    if (
      address.test(value) ||
      (f.address && /(?:@|#\d|\b(?:tower|quay|suite|unit|block)\b)/i.test(value)) ||
      /^\d+[, ]/.test(value) ||
      /^[\p{L} .-]+, [A-Z]{2}(?: \d{5})?$/u.test(value) ||
      addr > 0.72
    ) {
      f.address = [f.address?.replace(/,+$/, ''), value].filter(Boolean).join(', ')
      continue
    }
    if (
      (role.test(value) && (!organization.test(value) || /co-founder/i.test(value))) ||
      title > 0.6
    ) {
      f.title ||= value
      continue
    }
    if (
      value.length > 1 &&
      /\p{L}/u.test(value) &&
      !/^(tel|phone|email|mobile|fax|address|web|contact|www|office)[:.]?$/i.test(value) &&
      tel < 0.65
    ) {
      candidates.push({ value, h, other, org, name, index: i })
    }
  }
  const [mail, domain] = (split(f.email)[0] || '').split('@')
  const host = domain || split(f.website)[0]?.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '')
  const brand = key(host?.split('.')[0])
  const max = Math.max(1, ...candidates.map((c) => c.h))
  for (const c of candidates) {
    const words = c.value.split(' '),
      id = key(c.value)
    c.company = organization.test(c.value) || (brand.length > 2 && id.includes(brand))
    c.score =
      (c.h / max) * 2 +
      (words.length >= 2 && words.length <= 4 ? 2 : 0) +
      5 * c.name -
      3 * c.org -
      2 * c.other +
      (words.some((s) => s.length > 2 && key(mail).includes(key(s))) ? 4 : 0) -
      (c.company ? 7 : 0) -
      (/\d/.test(c.value) || words.length > 6 ? 4 : 0)
  }
  const best = candidates.sort((a, b) => b.score - a.score)[0]
  const parts = printed.name ? [] : nameParts(lines, candidates, best, mail)
  if (printed.name) f.name = printed.name
  else if (parts.length) f.name = parts.map((part) => part.value).join(' ')
  else if (best?.score > 0) f.name = best.value
  const other = candidates.filter((c) => !parts.includes(c) && c.value !== f.name)
  f.company ||= (
    other.find((c) => c.company) ||
    other.filter((c) => c.other < 0.6).sort((a, b) => b.org - a.org || b.h - a.h)[0]
  )?.value
  for (const k of Object.keys(labels)) {
    const values = codes.map((c) => c[k]).filter(Boolean)
    if (['website', 'phone', 'email'].includes(k)) f[k] = unique([...values, f[k]])
    else if (values.length) f[k] = values[0]
  }
  return normalize(f, region)
}

// Correct only legacy, unedited suggestions with an unambiguous labelled ID.
// Keep this a derived view: never rewrite existing cards or their original OCR on load.
export function refreshIdentity(card) {
  if (!card.raw || card.pending || card.fieldVersion) return card
  const { identity, name } = storedName(card.raw)
  if (!identity) return card
  // Leave previously saved edits intact, even if the user cleared a field.
  return { ...card, identity, fields: card.edited || !name ? card.fields : normalize({ name }) }
}

// No destructive merging. Every group can be recomputed from its editable sources.
export function groups(cards, region) {
  const list = [],
    index = new Map()
  for (const card of cards) {
    const f = normalize(card.fields, region)
    const name = key(f.name)
    const keys = split(f.email)
      .filter((s) => s.includes('@'))
      .map((e) =>
        /^(info|office|support|sales|hello|contact|admin|team)@/i.test(e)
          ? name && `shared:${name}:${e}`
          : `email:${e}`,
      )
    if (name) {
      for (const tel of split(f.phone)) if (tel.length >= 7) keys.push(`phone:${name}:${tel}`)
    }
    // QR-only cards often encode a profile URL rather than a contact record.
    if (!card.identity && !keys.some(Boolean) && card.qr?.length && !f.email && !f.phone) {
      keys.push(`qr:${name}:${JSON.stringify([...card.qr].sort())}`)
    }
    const matches = [...new Set(keys.map((k) => index.get(k)).filter(Boolean))]
    const group = matches[0] || { members: [], keys: [] }
    if (!matches.length) list.push(group)
    for (const other of matches.slice(1)) {
      group.members.push(...other.members)
      group.keys.push(...other.keys)
      list.splice(list.indexOf(other), 1)
    }
    group.members.push({ ...card, fields: f })
    group.keys.push(...keys.filter(Boolean))
    for (const k of group.keys) index.set(k, group)
  }
  return list.map(({ members }) => {
    members.sort((a, b) => (b.edited || b.time) - (a.edited || a.time))
    const fields = {}
    for (const k of Object.keys(labels)) {
      const values = members.map((c) => c.fields[k]).filter(Boolean)
      if (k === 'notes') fields[k] = unique(values)
      else if (['phone', 'email', 'website'].includes(k)) fields[k] = unique(values.flatMap(split))
      else fields[k] = values[0] || ''
    }
    // Keep ID QR payloads in the source only, never in VCF notes or CRM exports.
    return { members, fields, qr: [...new Set(members.flatMap((c) => (c.identity ? [] : c.qr)))] }
  })
}

const escapeVC = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n')
function fold(line) {
  const enc = new TextEncoder()
  let n = 0,
    result = ''
  for (const ch of line) {
    const bytes = enc.encode(ch).length
    if (n + bytes > 75) {
      result += '\r\n '
      n = 1
    }
    result += ch
    n += bytes
  }
  return result
}
export function vCards(list) {
  return list
    .map(({ fields: f, qr = [] }) => {
      const sources = qr.map(decodeCode)
      const name = f.name || f.company || split(f.email)[0] || split(f.phone)[0] || 'Scanned card'
      // Only reuse structure when it describes the edited value. Never copy raw properties.
      const parts = sources.find((s) => s.name && f.name && clean(s.fields.name) === f.name)?.name
      const n = parts || ['', f.name]
      const rows = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:' + escapeVC(name),
        'N:' + Array.from({ length: 5 }, (_, i) => escapeVC(n[i] || '')).join(';'),
      ]
      if (f.company) rows.push('ORG:' + escapeVC(f.company))
      if (f.title) rows.push('TITLE:' + escapeVC(f.title))
      if (f.address) rows.push('ADR;TYPE=WORK:;;' + escapeVC(f.address) + ';;;;')
      const phones = sources.flatMap((s) => s.phones)
      for (const [field, tag] of [
        ['email', 'EMAIL'],
        ['phone', 'TEL'],
        ['website', 'URL'],
      ]) {
        for (const value of split(f[field])) {
          let type = ''
          if (tag === 'TEL' && phones.length) {
            const region = parsePhoneNumberFromString(value)?.country
            const match = phones.find((p) => phone(p.value, region) === value)
            if (match) type = ';TYPE=' + match.types.join(',')
          }
          rows.push(tag + type + ':' + escapeVC(value))
        }
      }
      const notes = [f.notes, ...qr.filter((_, i) => !Object.keys(sources[i].fields).length)]
        .filter(Boolean)
        .join('\n')
      if (notes) rows.push('NOTE:' + escapeVC(notes))
      return [...rows, 'END:VCARD'].map(fold).join('\r\n') + '\r\n'
    })
    .join('')
}

function cell(s) {
  // Keep untrusted values inert when opened in a spreadsheet.
  s = String(s ?? '')
  const safe = /^[\s]*[=+@-]/.test(s) ? "'" + s : s
  return `"${safe.replace(/"/g, '""')}"`
}
export function csvRows(rows) {
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
export function csv(list, sessions) {
  return csvRows(contactRows(list, sessions))
}
export function contactRows(list, sessions) {
  const rows = [
    [...Object.values(labels), 'QR data', 'Sessions', 'Scanned at (UTC)', 'Source count'],
  ]
  for (const { fields, members, qr } of list) {
    rows.push([
      ...Object.keys(labels).map((k) => fields[k]),
      qr.join('\n'),
      unique(members.map((m) => sessions.find((s) => s.id === m.sid)?.name)),
      new Date(members[0].time).toISOString(),
      String(members.length),
    ])
  }
  return rows
}
