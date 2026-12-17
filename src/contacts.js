import { parsePhoneNumberFromString } from 'libphonenumber-js/min'
import { features, predict, role, organization, address } from './features.js'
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
    if (!url.username && !url.password && url.hostname.includes('.')) return url.href.replace(/\/$/, '')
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

const unescape = (value) => value.replace(/\\([nN,;:\\])/g, (_, ch) => (/[nN]/.test(ch) ? '\n' : ch))
function parseCode(raw) {
  const result = {}
  const text = raw.trim()
  const me = /^MECARD:/i.test(text)
  if (me || /^BEGIN:VCARD/i.test(text)) {
    const lines = me ? text.slice(7).split(/(?<!\\);/) : text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
    for (const line of lines) {
      const i = line.indexOf(':')
      if (i < 1) continue
      const prop = line.slice(0, i).split(';')[0].split('.').at(-1).toUpperCase()
      const v = line.slice(i + 1)
      const parts = v.split(me ? /(?<!\\),/ : /(?<!\\);/).map(unescape)
      if (prop === 'FN') result.name = unescape(v)
      if (prop === 'N' && !result.name)
        result.name = [parts[3], parts[1], parts[2], parts[0], parts[4]].filter(Boolean).join(' ')
      if (prop === 'ORG') result.company = parts.filter(Boolean).join(' · ')
      if (prop === 'ADR') result.address = parts.filter(Boolean).join(', ')
      const field = { TITLE: 'title', NOTE: 'notes', TEL: 'phone', EMAIL: 'email', URL: 'website' }[prop]
      if (field) result[field] = unique([result[field], unescape(v)])
    }
  } else if (/^https?:\/\/[^\s]+$/i.test(text)) result.website = text
  else if (/^mailto:/i.test(text)) result.email = text.slice(7).split('?')[0]
  else if (/^tel:/i.test(text)) result.phone = text.slice(4)
  else if (/^[^\s@]+@[^\s@]+\.\w+$/.test(text)) result.email = text
  return result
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

// Printed line geometry and email/domain hints help distinguish names from brands.
export function extract(lines, qr = [], region) {
  const f = {},
    candidates = [],
    codes = qr.map(parseCode)
  const predictions = lines.every((l) => l.h && l.w && isFinite(l.x) && isFinite(l.y))
    ? features(lines).map((v) => predict(v, weights))
    : []
  for (const [i, { text, h = 1 }] of lines.entries()) {
    const [other, org, title, name, addr, , tel] = predictions[i] || Array(8).fill(0)
    const value = clean(text)
      .replace(/\s*@\s*/g, '@')
      .replace(/^[•|:–—]+\s*/, '')
      .replace(/(\d{3})[,.](\d{3}),(\d{4})\b/g, '$1.$2.$3')
    if (!value) continue
    if (/^(zoom|meeting|registration|gst|tax)\s*(id|no)/i.test(value)) continue
    const emails = value.match(emailRe) || []
    const rest = value.replace(emailRe, ' ')
    const sites = (rest.match(siteRe) || []).map((url) => url.replace(/[.)]+$/, ''))
    const phones = (rest.replace(siteRe, ' ').match(phoneRe) || []).filter(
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
      if (addrCJK.test(value)) f.address = [f.address, value].filter(Boolean).join(', ')
      else if (orgCJK.test(value)) f.company ||= value
      else if (jobCJK.test(value)) f.title ||= value
      else candidates.push({ value, h, other: 0, org: 0, name: shortName.test(value) ? 1.4 : 0 })
      continue
    }
    if (
      address.test(value) ||
      /^\d+[, ]/.test(value) ||
      /^[\p{L} .-]+, [A-Z]{2}(?: \d{5})?$/u.test(value) ||
      addr > 0.72
    ) {
      f.address = [f.address, value].filter(Boolean).join(', ')
      continue
    }
    if ((role.test(value) && (!organization.test(value) || /co-founder/i.test(value))) || title > 0.6) {
      f.title ||= value
      continue
    }
    if (
      value.length > 1 &&
      /\p{L}/u.test(value) &&
      !/^(tel|phone|email|mobile|fax|address|web|contact|www|office)[:.]?$/i.test(value) &&
      tel < 0.65
    ) {
      candidates.push({ value, h, other, org, name })
    }
  }
  const [mail, domain] = (split(f.email)[0] || '').split('@')
  const brand = key(domain?.split('.')[0])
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
  if (best?.score > 0) f.name = best.value
  const other = candidates.filter((c) => c.value !== f.name)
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
    if (!keys.some(Boolean) && card.qr?.length && !f.email && !f.phone) {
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
      fields[k] = ['phone', 'email', 'website', 'notes'].includes(k)
        ? unique(values.flatMap(split))
        : values[0] || ''
    }
    return { members, fields, qr: [...new Set(members.flatMap((c) => c.qr))] }
  })
}

const escapeVC = (s) =>
  s
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r?\n/g, '\\n')
    .replace(/\r/g, '')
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
    .map(({ fields: f, qr }) => {
      const name = f.name || f.company || split(f.email)[0] || split(f.phone)[0] || 'Scanned card'
      const rows = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + escapeVC(name), 'N:;' + escapeVC(name) + ';;;']
      if (f.company) rows.push('ORG:' + escapeVC(f.company))
      if (f.title) rows.push('TITLE:' + escapeVC(f.title))
      if (f.address) rows.push('ADR;TYPE=WORK:;;' + escapeVC(f.address) + ';;;;')
      for (const [field, tag] of [
        ['email', 'EMAIL'],
        ['phone', 'TEL'],
        ['website', 'URL'],
      ]) {
        for (const value of split(f[field])) rows.push(tag + ':' + escapeVC(value))
      }
      const notes = [f.notes, ...qr.filter((q) => !Object.keys(parseCode(q)).length)]
        .filter(Boolean)
        .join('\n')
      if (notes) rows.push('NOTE:' + escapeVC(notes))
      return [...rows, 'END:VCARD'].map(fold).join('\r\n') + '\r\n'
    })
    .join('')
}

function cell(s) {
  // Keep untrusted values inert when opened in a spreadsheet.
  const safe = /^[\s]*[=+@-]/.test(s) ? "'" + s : s
  return `"${safe.replace(/"/g, '""')}"`
}
export function csv(list, sessions) {
  const rows = [[...Object.values(labels), 'QR data', 'Sessions', 'Scanned at (UTC)', 'Source count']]
  for (const { fields, members, qr } of list) {
    rows.push([
      ...Object.keys(labels).map((k) => fields[k]),
      qr.join('\n'),
      unique(members.map((m) => sessions.find((s) => s.id === m.sid)?.name)),
      new Date(members[0].time).toISOString(),
      String(members.length),
    ])
  }
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
