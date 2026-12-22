import { parsePhoneNumberFromString } from 'libphonenumber-js/min'
import { features, predict, role, organization, address, reference, mailLabel } from './features.js'
import { contactReadings } from './contact-lines.js'
import { printedName, storedName } from './printedName.js'
import { inferCountry, localToInternational, detectCountry } from './country.js'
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
  const seenSites = new Set()
  out.website = split(fields.website)
    .map(website)
    .filter((url) => {
      const k = url
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .replace(/\/+$/, '')
      if (!k || seenSites.has(k)) return false
      seenSites.add(k)
      return true
    })
    .join('\n')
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
      if (prop === 'ADR') {
        const joined = parts.filter(Boolean)
        // vCard ADR often repeats the city as the country (Singapore; ...; Singapore).
        if (joined.length > 2 && joined.slice(0, -1).includes(joined.at(-1))) joined.pop()
        fields.address = joined.join(', ')
      }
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
  /公司|集团|集團|科技|工作室|银行|銀行|事务所|事務所|大学|大學|医院|醫院|株式会社|有限会社|合同会社|財団法人|社団法人|研究所|センター|グループ|カンパニー|コーポレーション|商事|工業|製作所|証券|保険|不動産|電気|通信|システム|ソリューション|テクノロジー|주식회사|\(주\)|유한회사|그룹|전자$|은행$|대학교|병원$|사무소$|연구소$/u
const jobCJK =
  /经理|經理|总监|總監|董事|主管|總裁|总裁|工程师|工程師|设计师|設計師|顾问|顧問|创始人|創辦人|社長|取締役|代表|専務|常務|執行役員|部長|課長|係長|主任|室長|マネージャー|マネージャ|エンジニア|研究員|教授|准教授|講師|助手|ディレクター|プロデューサー|デザイナー|アソシエイト|コ(?:ン)?サルタント|アドバイザー|スペシャリスト|リーダー|チーフ|オーナー|創業者|사장|부장|과장|팀장|실장|이사|대표|대리|주임|차장|교수|엔지니어|디자이너|연구원|매니저|개발자/u
const addrCJK =
  /地址|〒\s*\d|(?:東京都|北海道|(?:京都|大阪)府|.{2,3}県).*(?:市|区|町|村).*(?:\d|丁目|番地|号)|[0-9０-９]+(?:号館|号室|階)|(?:丁目|番地)|(?:ビルディング|ビル|タワー|マンション|アパート|オフィス)|[0-9０-９]+(?:호실|호|층)|(?:타워|빌딩|오피스텔|아파트|센터)|[省市区區县縣路街道里号號楼樓]{1}.+([区區市街路道巷号號栋楼樓]|\d)|주소|특별시|광역시|[가-힣]+[시도구군]\s+[가-힣]|[가-힣]+[로길]\s*\d/u
const shortName =
  /^(?:(?:\p{Script=Han}|\p{Script_Extensions=Hiragana}|\p{Script_Extensions=Katakana})\s*){2,10}$|^(?:\p{Script=Hangul}\s*){2,4}$/u
export function scriptNames(text) {
  const names = []
  if (/\p{Script=Hangul}/u.test(text)) names.push('Korean')
  if (/[\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u.test(text)) names.push('Japanese')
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
    if (!word(next)) continue
    const b = lines[next.index]
    const paired = local === key(a.text + b.text) || local === key(b.text + a.text)
    if (!a.w || !b.w || !a.h || !b.h) {
      if (paired && Math.abs(first.index - next.index) === 1)
        matches.push([first, next].sort((p, q) => p.index - q.index))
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
    // Interleaved columns can put other text between the two name lines; an
    // aligned stacked pair is still adjacent for name purposes.
    if (!beside && Math.abs(first.index - next.index) !== 1) {
      const between = lines
        .slice(Math.min(first.index, next.index) + 1, Math.max(first.index, next.index))
        .filter((l) => l.x < Math.max(a.x + a.w, b.x + b.w) && l.x + l.w > Math.min(a.x, b.x))
      if (between.length) continue
    }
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
    // Two stacked single-word headings such as "Soojeong" / "Hyun" are a name
    // even when department lines elsewhere pull the classifier toward company.
    const strongStack =
      stacked &&
      parts.every(
        (p) =>
          /^[A-Z][a-z]{2,}$/.test(p.value) &&
          !titleWord.test(p.value) &&
          !organization.test(p.value) &&
          !orgHint.test(p.value) &&
          !affiliation.test(p.value),
      )
    if (rest.length && !(person > org && person > 0.4) && !strongStack) continue
    matches.push(parts)
  }
  return matches.length === 1 ? matches[0] : []
}

// Department/office/school lines are affiliations or notes, not street
// addresses or person names. Org hints are kept local to the parser so the
// shipped field-classifier features and weights stay unchanged.
const affiliation =
  /\b(?:office of|department of|division of|bureau|school of|graduate school|faculty of|institute of|center for|centre for|college of|academy of|office|department|division|institute|laboratory)\b/i
const orgHint =
  /\b(?:office|department|bureau|school|faculty|institute|center|centre|division|college|academy|council|association|federation|authority|ministry|government|graduate|laboratory|laboratories|research|polytechnic|commission|society|union|cooperative)\b/i
// Registration and tax identifiers can look like long phone numbers. The
// identifier must contain a digit run, so ordinary words after "business" or
// "company" are not treated as IDs.
const referenceHint =
  /\b(?:uen|acra|abn|acn|crn|ssn|ein|vat|tin|trn|cvr|kvk|siren|siret|gstin|ntn|cin)\b[^\n]{0,16}\d(?:[\s.-]?\d){4,}|\b(?:co\.?|company|business|comp(?:any)?)\b(?:\s*(?:reg(?:istration)?|no|number|id|uen)){0,3}[.:#\s-]{0,6}\d{5,}[A-Z]?|\breg(?:istration)?\b(?:\s*(?:no|number|id))?[.:#\s-]{0,6}\d{5,}[A-Z]?|\b(?:dealer\s+|armourer\s+)?lic(?:en[cs]e)?\b[^\n]{0,12}\d{4,}[A-Z]?/i
// Legal-form suffixes are stronger company evidence than a logo word.
const legalForm =
  /\b(?:pte\.?\s*ltd|pty\.?\s*ltd|sdn\.?\s*bhd|ltd|limited|llc|inc\.?|incorporated|corp\.?|corporation|gmbh|plc|llp|co\.?,?\s*ltd|company|co\.(?=\s|,|$)|s\.a\.|b\.v\.|k\.k\.|bhd)\b/i
// Additional role phrases for the title branch; role in features.js is unchanged.
const roleHint =
  /\b(?:business development|partnerships?|vice president|svp|evp|public health resident|resident|solution architect|account executive|head of|program manager|project manager|product manager|marketing manager|sales manager|chief executive|managing director|general manager|pm|gtm|go-to-market)\b/i
// Words that mark a phrase as a title/role rather than a person name.
const titleWord =
  /\b(?:business|development|sales|marketing|strategy|strategic|partnerships?|partnership|research|engineering|product|project|program|operations|finance|financial|technology|technical|design|creative|digital|growth|people|talent|legal|compliance|risk|data|security|solutions?|services?|consulting|advisory|account|client|customer|success|communications?|public|health|medical|clinical|scientific|principal|senior|junior|associate|assistant|deputy|vice|chief|executive|managing|general|global|regional|head|lead|co-?founder|founder|director|manager|engineer|officer|president|chairman|ceo|cto|cfo|coo|cmo|svp|evp|vp|architect|analyst|designer|developer|consultant|specialist|advisor|strategist|scientist|partner|owner|professor|resident|coordinator|representative|accountant|attorney|photographer|editor|writer|pm|gtm|specially|appointed|project-specific|interim|acting|group)\b/i
const credentialLine = /\b(?:M\.?D\.?|Ph\.?D\.?|MBBS|MPH|B\.?Sc|M\.?Sc|MBA|B\.?A\.?|CPA|CFA|D\.?D\.?S\.?|J\.?D\.?)\b/i
const functionWords = /\b(?:to|the|for|of|and|with|your|you|we|our|is|are|be|by|at|in|on|a|an|even|make|makes)\b/i
// Degree and professional suffixes such as M.D., Ph.D. or B.Sc. look like short
// domains to the website pattern. Strip them only from the contact search text,
// never from the stored name/title text.
const credentials =
  /\b(?:M\.?\s?D\.?|Ph\.?\s?D\.?|D\.?\s?Phil\.?|B\.?\s?A\.?|B\.?\s?Sc\.?|M\.?\s?Sc\.?|M\.?\s?B\.?A\.?|LL\.?\s?M\.?|LL\.?\s?B\.?|J\.?\s?D\.?|D\.?\s?D\.?\s?S\.?|D\.?\s?M\.?\s?D\.?|D\.?\s?V\.?\s?M\.?|M\.?\s?S\.?|M\.?\s?A\.?|B\.?\s?S\.?|B\.?\s?E\.?|M\.?\s?E\.?|P\.?\s?E\.?|CPA|CFA|CFP|PMP|CISSP|FCCA|ACCA|CIMA|MCIPS|PhD|MD|MSc|BSc|MBA|BBA|EdD|PsyD)(?=[\s,;]|$)/g
// Address evidence beyond the street-keyword list: postal codes, country names
// and numbered street lines. Kept separate from the classifier so a company or
// department line is not turned into an address by a stray number.
const addressWord =
  /\b(?:road|rd|street|st|avenue|ave|building|floor|suite|drive|boulevard|blvd|plaza|lane|block|parkway|highway|p[.]?o[.]? box|cho|machi|dori|chome|banchi|prefecture|province|district|ward|city|level|unit|daero|beon-gil|gil|ro|gu|si|dong)\b/i
export function addressHint(value) {
  const s = clean(value)
  if (!s) return false
  if (address.test(s)) return true
  if (/^(?:P\.?O\.?\s*Box|Post Office Box)\b/i.test(s)) return true
  if (/^[A-Z]{2,3}\s+\d{3,5}$/.test(s)) return true
  if (/^\d+[, ]/.test(s)) return true
  if (/^[\p{L} .-]+, [A-Z]{2}(?: \d{5})?$/u.test(s)) return true
  const hasDigit = /\d/.test(s)
  const hasComma = /,/.test(s)
  if (!hasDigit) return false
  // A department or office line without a street number is an affiliation.
  const country = detectCountry(s)
  // Postal codes never overlap a longer hyphenated phone number.
  const postal = /(?<![\d-])(?:\d{3}[-‐−–—]\d{4}|\d{5}-\d{4})(?![\d-])/.test(s)
  if (
    country &&
    (postal ||
      hasComma ||
      addressWord.test(s) ||
      /^\d/.test(s) ||
      /\b[A-Z]{2}\s*\d{4,}\b/.test(s) ||
      /\b\d{5,6}\b/.test(s))
  )
    return !(affiliation.test(s) && !postal && !addressWord.test(s) && !hasComma)
  if (/\bS\d{6}\b/.test(s)) return true
  if (addressWord.test(s) && hasDigit) return !(affiliation.test(s) && !postal && !hasComma)
  if (postal && /\p{L}/u.test(s)) return true
  if (/^\d[\d\-–—\s]+\p{L}/u.test(s) && hasComma) return true
  if (/\b\d+\s+[A-Za-z][A-Za-z .'-]*\b(?:way|place|court|square|terrace|close|row)\b/i.test(s)) return true
  return false
}

// Remove postal codes from the phone search only on address-like lines, so a
// Japanese 123-4567 postcode, OCR's テ123-4567 or a US ZIP+4 is never read as a
// phone number. Ordinary phone lines are left untouched.
function phoneSearchText(value) {
  const s = clean(value)
  const jpAddress = /〒|[0-9０-９]+(?:号館|号室|階)|(?:丁目|番地|京都|東京|大阪|北海道|県|府|市|区|町|村).*\d/.test(s)
  if (!jpAddress && !addressHint(s)) return s
  return s
    .replace(/〒\s*\d{3}[-‐−–—ー]?\s*\d{4}/g, ' ')
    .replace(/(?:^|\s)[〒テ]?\s*\d{3}[-‑]\s*\d{4}/g, ' ')
    .replace(/(?<![\d-])\d{3}[-‐−–—]\d{4}(?![\d-])/g, ' ')
    .replace(/(?<![\d-])\d{5}[-‐−–—]\d{4}(?![\d-])/g, ' ')
    .replace(/\(\s*\d{5,6}\s*\)/g, ' ')
}

const nonNameWord =
  /\b(?:business|development|sales|marketing|strategy|strategic|partnerships?|partnership|research|engineering|product|project|program|operations|finance|financial|technology|technical|design|creative|digital|growth|people|talent|legal|compliance|risk|data|security|solutions?|services?|consulting|advisory|account|client|customer|success|communications?|public|health|medical|clinical|scientific|principal|senior|junior|associate|assistant|deputy|vice|chief|executive|managing|general|global|regional|international|national|head|lead|co-?founder|founder|director|manager|engineer|officer|president|chairman|ceo|cto|cfo|coo|cmo|svp|evp|vp|architect|analyst|designer|developer|consultant|specialist|advisor|strategist|scientist|partner|owner|professor|resident|coordinator|representative|accountant|attorney|photographer|editor|writer|pm|gtm|specially|appointed|interim|acting|group|forward|deployed|special|corporate|independent|project-specific|laborator(?:y|ies)|iaboratory|labs?)\b/i
function nameWords(text) {
  const ws = clean(text).split(/\s+/).filter(Boolean)
  if (ws.length < 2 || ws.length > 4) return false
  if (/\d/.test(text) || organization.test(text) || affiliation.test(text) || addressHint(text))
    return false
  return (
    ws.every((w) => /^(?:\p{Lu}[\p{L}'’.-]*|[\p{Lu}.]+)$/u.test(w.replace(/[,;:]+$/, ''))) &&
    ws.every((w) => !nonNameWord.test(w.replace(/[,;:]+$/, '')))
  )
}
// A heading can combine a person name and a role: "Himadri Majumdar, CEO" or
// "Beom Jin Kim Business Development Director". Return both parts, or null.
function splitNameTitle(value) {
  // A legal or organisation heading is a company, never "name + title".
  if (legalForm.test(value) || organization.test(value)) return null
  const comma = value.match(/^(.+?),\s*(.+)$/)
  if (comma && (role.test(comma[2]) || roleHint.test(comma[2])) && nameWords(comma[1]))
    return { name: comma[1].trim(), title: comma[2].trim() }
  const ws = value.split(/\s+/).filter(Boolean)
  if (ws.length < 3) return null
  for (let i = 2; i < ws.length; i++) {
    const w = ws[i].replace(/[,;:]+$/, '')
    if (!titleWord.test(w)) continue
    const suffix = ws.slice(i).join(' ')
    if (legalForm.test(suffix) || organization.test(suffix)) continue
    if (!(role.test(suffix) || roleHint.test(suffix))) continue
    const prefix = ws.slice(0, i).join(' ')
    if (nameWords(prefix)) return { name: prefix, title: suffix }
    break
  }
  return null
}
const marketingStart =
  /^(?:best|your|we|our|a|an|the|be|welcome|trusted|leading|let'?s|discover|unlock|empower|innovative|smart|safe|simply|always|every|more|better|world)\b/i
const mixedName =
  /^(?:[A-Z][A-Za-z'’.-]*\s*){1,4}(?:[\p{Script=Hangul}\p{Script=Han}]{2,5}\s*){1,2}$/u
const taglineLike = (text) =>
  clean(text).split(/\s+/).length >= 2 &&
  ((functionWords.test(text) && clean(text).split(/\s+/).length >= 3) ||
    (marketingStart.test(text) && !roleHint.test(text)))

// Printed line geometry and email/domain hints help distinguish names from brands.
export function extract(lines, qr = [], region, fieldScores) {
  const printed = printedName(lines)
  // ID numbers and dates are not phone numbers. Do not infer business fields
  // from identity labels, demographic details or machine-readable ID codes.
  if (printed.identity) return normalize({ name: printed.name })
  const f = {},
    candidates = [],
    extras = [],
    codes = qr.map(parseCode)
  const predictions = fieldScores ?? lineScores(lines)
  const rows = contactReadings(lines, region)
  // A separate "FAX"/"F" label line belongs to the adjacent number line.
  const faxOnlyLabel = /^(?:f|fax|facsimile)[.:]?$/i
  const faxStartsValue = /^(?:f|fax|facsimile)\s*[:.]?\s*(?=[+(]?\d)/i
  const faxLines = new Set()
  for (let i = 0; i < lines.length; i++) {
    const raw = clean(lines[i].text ?? rows[i] ?? '')
    // contactReadings strips a leading "Fax." label, so inspect the raw line.
    if (faxStartsValue.test(raw)) {
      faxLines.add(i)
      continue
    }
    if (!faxOnlyLabel.test(clean(rows[i]))) continue
    const prev = clean(rows[i - 1] ?? '')
    const next = clean(rows[i + 1] ?? '')
    const numeric = /^[+(]?\d[\d ()+.\-–—]{5,}\d$/
    if (numeric.test(prev)) faxLines.add(i - 1)
    else if (numeric.test(next)) faxLines.add(i + 1)
  }
  for (const [i, { h = 1 }] of lines.entries()) {
    if (i === printed.label || i === printed.index) continue
    const [other, org, title, name, addr, , tel] = predictions[i] || Array(8).fill(0)
    // OCR often reads the Japanese postal mark 〒 as テ or 亍 at line start.
    // Restore it only when a 3-4 postcode follows, so ordinary text is untouched.
    const value = clean(rows[i])
      .replace(/^[テ亍](?=\d{3}[-‑]\d{4})/, '〒')
      .replace(/^T(?=\s*\d{3}[-‑]\d{4})/, '〒')
      .replace(/\s*@\s*/g, '@')
      .replace(/^[•|:–—]+\s*/, '')
      .replace(/(\d{3})[,.](\d{3}),(\d{4})\b/g, '$1.$2.$3')
    if (!value) continue
    if (/^(zoom|meeting|registration|gst|tax)\s*(id|no)/i.test(value)) continue
    // Contact search text: drop a glued label (E.simonmoon@, W_www.), repair a
    // comma that OCR put where the email domain dot belongs, and remove degree
    // suffixes so M.D. / Ph.D. is never mistaken for a short domain.
    const contactValue = value
      // Only an upper-case glued label (E.simonmoon@) is stripped; e.lee@ is a
      // normal mailbox local part and must stay intact.
      .replace(/\b(?:E|Mail|Email|MAIL|EMAIL)[.:]\s*(?=[\w.+%~-]+@)/g, '')
      .replace(/(?:^|\s)[A-Za-z][_:]\s*(?=www\.|https?:)/gi, ' ')
      .replace(/@([\w-]+(?:\.[\w-]+)*),([a-z]{2,})\b/gi, '@$1.$2')
      .replace(credentials, ' ')
    const emails = contactValue.match(emailRe) || []
    // A Japanese postal code (〒100-0001) is an address, never a phone number.
    const rest = contactValue
      .replace(emailRe, ' ')
      .replace(/〒\s*\d{3}[-‐−–—ー]\s*\d{4}/g, ' ')
    // A labelled email with a missing @ is not a website. A failed retry
    // should keep the raw text for review, not create a misleading link.
    if (!emails.length && mailLabel.test(value) && /^\S+\s+[^\s@]+\.[a-z]{2,}$/i.test(value)) continue
    // A degree string such as "M.D.Ph.D." can match a short domain. A site match
    // followed by ".<letter>." is part of a credential, not a web address.
    const siteMatches = [...rest.matchAll(siteRe)].filter(
      (m) =>
        !/^\.\p{L}\./u.test(rest.slice(m.index + m[0].length)) &&
        !/^e\.mail$/i.test(m[0].replace(/[.,]+$/, '')),
    )
    const sites = siteMatches.map((m) => m[0].replace(/[.)]+$/, ''))
    const isReference = reference.test(value) || referenceHint.test(value)
    if (isReference && !emails.length && !sites.length) {
      // Registration, licence and reference lines are real card information:
      // keep them for notes instead of dropping them or reading them as phones.
      if (/[A-Za-z]{3,}/.test(value) && !/^(?:zoom|meeting)\b/i.test(value) && !/^ref\.?\s*[\d/-]+$/i.test(value))
        extras.push({ value, index: i, h })
      continue
    }
    // Fax numbers are card information, but not phone numbers: keep them in
    // notes as printed ("FAX ...") and out of the phone field. Inline "Tel: ..
    // Fax: .." and a separate "FAX" label line after the number are both seen.
    const faxLabel = /(?:^|[\s;|/•])(?:fax|facsimile)\s*[:.]?\s*/i
    const singleF = /(?:^|[\s;|/•])f\s*[:.]?\s*(?=[+(]?\d)/i
    const faxMatch = rest.match(faxLabel) ?? rest.match(singleF)
    const telText = faxMatch ? rest.slice(0, faxMatch.index) : rest
    const faxText = faxMatch ? rest.slice(faxMatch.index + faxMatch[0].length) : ''
    // A Japanese postal code (〒100-0001, or OCR's テ100-0001 on an address
    // line), a Korean parenthesised postcode or a postcode on an English address
    // line can look like a phone number. Remove it before scanning for phones;
    // the address text stays intact.
    const numRe = /(?:\+|\()?\d[\d ()+.\-–—]{5,}\d/g
    const scanNumbers = (text) =>
      (text.replace(siteRe, ' ').match(numRe) || []).filter(
        (s) =>
          s.replace(/\D/g, '').length >= 7 &&
          !/^(?:19|20)\d\d\s*[-–—/]\s*(?:(?:19|20)?\d\d)$/.test(s.trim()),
      )
    let phones = isReference ? [] : scanNumbers(phoneSearchText(telText))
    let faxNumbers = faxText ? scanNumbers(phoneSearchText(faxText)) : []
    if (faxLines.has(i)) {
      faxNumbers = [...faxNumbers, ...phones]
      phones = []
    }
    f.email = unique([f.email, ...emails])
    f.phone = unique([f.phone, ...phones])
    f.website = unique([f.website, ...sites])
    for (const number of faxNumbers) extras.push({ value: `FAX ${number}`, index: i, h })
    if (emails.length || phones.length || sites.length || faxNumbers.length) {
      const restTitle = rest.replace(siteRe, '').trim()
      if (role.test(restTitle) || roleHint.test(restTitle)) f.title ||= restTitle
      continue
    }
    if (/[\p{Script=Hangul}\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u.test(value)) {
      if (addrCJK.test(value)) {
        const addressValue = value.replace(/^(?:address|addr\.?|a[.:])\s*/i, '').trim() || value
        f.address = [f.address?.replace(/,+$/, ''), addressValue].filter(Boolean).join(', ')
      } else if (orgCJK.test(value) && /事业部|事業部|业务部|業務部|部门|部門|division/i.test(value)) {
        // A division or business unit is printed information, not the legal
        // company heading; a Latin company/logo candidate can still win.
        extras.push({ value, index: i, h })
      } else if (orgCJK.test(value)) f.company ||= value
      else if (jobCJK.test(value)) {
        // A composite CJK heading such as "Name Title/degree/licence/role"
        // keeps the role as title; the name and remaining segments are notes.
        const segs = value.split(/\s*[/|｜]\s*/).filter(Boolean)
        const roleSegs = segs.filter((seg) => jobCJK.test(seg))
        if (segs.length >= 3 && jobCJK.test(segs[0])) {
          let titleSeg = segs[0]
          const lead = titleSeg.match(/^([\p{Script=Hangul}]{2,4})\s+(.+)$/u)
          if (lead) {
            extras.push({ value: lead[1], index: i, h })
            titleSeg = lead[2]
          }
          f.title ||= titleSeg
          for (const seg of segs) if (seg !== segs[0]) extras.push({ value: seg, index: i, h })
        } else if (f.title && clean(f.title) !== clean(value)) {
          // A second CJK role/function line is a department or scope note.
          extras.push({ value, index: i, h })
        } else f.title ||= value
      }
      else {
        // A service line using a middle dot, slash or wide spacing is usually a
        // tagline or business description, not a person or company heading.
        const tagline = /[・|｜／]| {2,}/.test(value)
        const scriptName = mixedName.test(value) ? 1.4 : shortName.test(value) ? 0.9 : 0
        candidates.push({
          value,
          h,
          other: tagline ? 1 : 0,
          org: 0,
          name: scriptName,
          scriptName,
          index: i,
        })
      }
      continue
    }
    // An address line that was OCR'd with its field label (A. / Address) keeps
    // only the address text in the field.
    let addressValue =
      value.replace(/^(?:address|addr\.?|a[.:])\s*(?=\d|[#(]|[\p{L}])/iu, '').trim() || value
    let nextAddressish = false
    if (f.address && i + 1 < lines.length) {
      const next = clean(rows[i + 1] || lines[i + 1]?.text || '')
      nextAddressish =
        !!next &&
        (addressHint(next) ||
          !!detectCountry(next) ||
          /^\d/.test(next) ||
          /(?:#\d|\b(?:tower|quay|suite|unit|block)\b)/i.test(next))
    }
    const cityContinuation =
      !!f.address &&
      /^[A-Z][a-z]{2,}(?:[- ][A-Z][a-z]+){0,2}$/.test(value) &&
      (nextAddressish || /\b(?:road|rd|street|st|ave|avenue|drive|boulevard|blvd|lane|way)\b/i.test(value))
    if (
      addressHint(value) ||
      cityContinuation ||
      (f.address &&
        (detectCountry(value) ||
          addressWord.test(value) ||
          /(?:@\w+\.\w+|#\d|\b(?:tower|quay|suite|unit|block)\b)/i.test(value))) ||
      (addr > 0.72 &&
        !(/@/.test(value) && !addressHint(value) && !/\w+@\w+\.\w+/.test(value)) &&
        !(affiliation.test(value) && !/\d/.test(value)) &&
        !(organization.test(value) && !addressHint(value)))
    ) {
      // A building or venue name printed directly above the street line belongs
      // to the address (e.g. "Certis Paya Lebar Green").
      if (!f.address) {
        const prev = candidates.find((c) => c.index === i - 1)
        if (
          prev &&
          !/[\d@]/.test(prev.value) &&
          prev.value.split(/\s+/).length <= 5 &&
          !organization.test(prev.value) &&
          !orgHint.test(prev.value) &&
          !affiliation.test(prev.value) &&
          !role.test(prev.value) &&
          !roleHint.test(prev.value) &&
          !taglineLike(prev.value) &&
          !credentialLine.test(prev.value) &&
          !addressHint(prev.value) &&
          /^(?:\d|#)/.test(addressValue)
        ) {
          addressValue = prev.value + ', ' + addressValue
          candidates.splice(candidates.indexOf(prev), 1)
        }
      }
      f.address = [f.address?.replace(/,+$/, ''), addressValue].filter(Boolean).join(', ')
      continue
    }
    // Name and role printed on one heading line: "Himadri Majumdar, CEO",
    // "Beom Jin Kim Business Development Director", "Heeyeon Kim PM".
    const split = splitNameTitle(value)
    if (split) {
      f.name ||= split.name
      f.title ||= split.title
      continue
    }
    // Job title. A second role line directly under the first is part of the
    // same title block; department/office lines are not.
    const roleWord = role.test(value)
    const rolePhrase = roleHint.test(value)
    const titlePhrase = /[|｜]/.test(value) && titleWord.test(value) && !organization.test(value) && !taglineLike(value)
    const titled = rolePhrase || titlePhrase || (roleWord && !marketingStart.test(value))
    // A single-word role such as "Design Director" can contain an organisation
    // word (design); a multi-word role phrase with an organisation word such as
    // "Business Development Agency" is a company heading, not a title.
    const strongRole = roleWord && !marketingStart.test(value)
    const orgBlocks = organization.test(value) && !strongRole
    const titleLikely =
      !credentialLine.test(value) &&
      !orgBlocks &&
      !legalForm.test(value) &&
      (titled ||
        (title > 0.6 &&
          !orgHint.test(value) &&
          !addressHint(value) &&
          !taglineLike(value) &&
          !marketingStart.test(value) &&
          value !== value.toUpperCase() &&
          value.split(/\s+/).length >= 2))
    if (titleLikely) {
      let appended = false
      if (
        f.title &&
        (roleWord || rolePhrase) &&
        value.split(/\s+/).length <= 5 &&
        !affiliation.test(value) &&
        !organization.test(value) &&
        !orgHint.test(value) &&
        !taglineLike(value) &&
        f.title !== value &&
        !f.title.includes(value)
      ) {
        // Only a role line directly stacked with the current title belongs to it.
        const ti = lines.findIndex((l) => clean(l.text) === clean(f.title))
        if (ti >= 0) {
          const tl = lines[ti]
          const th = tl.h || 1
          const ch = h || th
          const hh = Math.max(th, ch)
          const aligned =
            Math.abs(lines[i].x - tl.x) < 1.4 * hh ||
            Math.abs(lines[i].x + (lines[i].w || 0) / 2 - tl.x - (tl.w || 0) / 2) < 1.4 * hh
          const gap = lines[i].y >= tl.y ? lines[i].y - (tl.y + th) : tl.y - (lines[i].y + ch)
          if (aligned && gap >= -0.8 * hh && gap <= 1.4 * hh) {
            f.title = lines[i].y >= tl.y ? f.title + ', ' + value : value + ' ' + f.title
            appended = true
          }
        }
      }
      if (!appended) {
        if (f.title && value !== f.title && !f.title.includes(value) && !taglineLike(value))
          extras.push({ value, index: i, h })
        else if (!f.title) f.title = value
      }
      continue
    }
    if (
      value.length > 1 &&
      /\p{L}/u.test(value) &&
      !/^(tel|phone|email|mobile|fax|address|web|contact|www|office)[:.]?$/i.test(value) &&
      tel < 0.65
    ) {
      // OCR occasionally prefixes a two-word Latin name with a stray "I".
      const named = value.replace(/^I\s+(?=[A-Z][a-z]+\s+[A-Z][a-z]+$)/, '')
      candidates.push({ value: named, h, other, org, name, index: i })
    }
  }
  const [mail, domain] = (split(f.email)[0] || '').split('@')
  const host = domain || split(f.website)[0]?.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '')
  const brand = key(host?.split('.')[0])
  // A card may print a website whose brand differs from the email domain
  // (e.g. email @bigpond.com but www.interdiction.com.au). Consider both.
  const siteHost = split(f.website)[0]?.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '')
  const siteBrand = key(siteHost?.split('.')[0])
  const max = Math.max(1, ...candidates.map((c) => c.h))
  const geometry = (c) => lines[c.index] || { x: 0, y: 0, w: 0, h: c.h || 1 }

  for (const c of candidates) {
    const words = c.value.split(' '),
      id = key(c.value)
    c.brandMatch =
      (brand.length > 2 && id.includes(brand)) || (siteBrand.length > 2 && id.includes(siteBrand))
    c.legal = legalForm.test(c.value)
    c.company = organization.test(c.value) || orgHint.test(c.value) || c.brandMatch
    c.nameLike =
      words.length >= 2 &&
      words.length <= 4 &&
      words.every((w) => /^(?:\p{Lu}[\p{L}'’.-]*|[\p{Lu}.]+)$/u.test(w.replace(/[,;:]+$/, ''))) &&
      !/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c.value) &&
      !legalForm.test(c.value) &&
      !organization.test(c.value) &&
      !affiliation.test(c.value) &&
      !orgHint.test(c.value) &&
      !addressHint(c.value) &&
      !words.some((w) => titleWord.test(w.replace(/[,;:]+$/, '')))
    const nameLike = c.nameLike
    c.tagline = !c.company && taglineLike(c.value)
    c.score =
      (c.h / max) * 2 +
      (words.length >= 2 && words.length <= 4 ? 2 : 0) +
      (nameLike ? 3 : 0) +
      5 * c.name -
      3 * c.org -
      2 * c.other +
      (words.some((s) => s.length > 2 && key(mail).includes(key(s))) ? 4 : 0) -
      (c.company ? 7 : 0) -
      (/\d/.test(c.value) || words.length > 6 ? 4 : 0) -
      (/[,;]$/.test(c.value) ? 3 : 0) -
      (c.tagline ? 3 : 0)
  }
  candidates.sort((a, b) => b.score - a.score)
  // A legal company heading ("... PTY LTD", "... Pte. Ltd.") is a company, not
  // a person name, even when it is the largest heading on the card.
  const nameCandidates = candidates.filter((c) => !c.legal)
  let best = nameCandidates[0]
  // Bilingual cards often print a Latin and a CJK form of the same name. The
  // larger heading is primary; when they are close, the Latin form wins (it is
  // also the one matching the email address). A much larger CJK heading wins.
  const latinName = nameCandidates.filter((c) => c.nameLike).sort((a, b) => b.h - a.h)[0]
  const scriptNameCand = nameCandidates
    .filter((c) => c.scriptName > 0)
    .sort((a, b) => b.score - a.score)[0]
  if (latinName && scriptNameCand && !latinName.scriptName) {
    if (scriptNameCand.h > 1.25 * latinName.h) best = scriptNameCand
    else if (latinName.h >= 0.85 * scriptNameCand.h) best = latinName
  }
  // A name already set by a label, QR or one-line split is not a candidate.
  const nameSetBeforeCandidates = !!(printed.name || f.name)
  const parts = nameSetBeforeCandidates ? [] : nameParts(lines, candidates, best, mail)
  if (printed.name) f.name = printed.name
  else if (!f.name && parts.length) f.name = parts.map((part) => part.value).join(' ')
  else if (!f.name && best?.score > 0) f.name = best.value
  const usedNames = new Set([...(nameSetBeforeCandidates ? [] : [best]), ...parts].filter(Boolean))
  // Join a title block split over two lines (e.g. "Robot Business" /
  // "Business Development", "Vice President, Head of Strategic" / "Partnership,
  // Robotics"). Runs after the name is chosen so a name line is never absorbed.
  if (f.title) {
    const ti = lines.findIndex((l) => clean(l.text) === clean(f.title))
    if (ti >= 0) {
      const tl = lines[ti]
      const th = tl.h || 1
      const near = candidates.filter((c) => {
        if (usedNames.has(c) || c.value === f.name) return false
        if (taglineLike(c.value) || affiliation.test(c.value) || orgHint.test(c.value)) return false
        if (organization.test(c.value) || legalForm.test(c.value) || credentialLine.test(c.value))
          return false
        if (/^dr\.?$/i.test(c.value) || addressHint(c.value) || /[\d@]/.test(c.value)) return false
        if (c.value.split(/\s+/).length > 4) return false
        const g = geometry(c)
        const ch = g.h || th
        if (ch < 0.6 * th || ch > 1.5 * th) return false
        const h = Math.max(th, ch)
        const aligned = Math.abs(g.x - tl.x) < 1.2 * h || Math.abs(g.x + g.w / 2 - tl.x - tl.w / 2) < 1.2 * h
        const above = tl.y - (g.y + ch)
        const below = g.y - (tl.y + th)
        return aligned && ((above >= -0.6 * h && above <= 1.2 * h) || (below >= -0.6 * h && below <= 1.2 * h))
      })
      near.sort((a, b) => geometry(a).y - geometry(b).y)
      for (const c of near) {
        if (!/^[\x20-\x7e]+$/.test(c.value)) continue
        if (geometry(c).y < tl.y) f.title = c.value + ' ' + f.title
        else {
          // A line below the title is only a continuation when it reads like a
          // role phrase, not a department or marketing line.
          if (!roleHint.test(c.value) && !role.test(c.value)) continue
          f.title = f.title + ' ' + c.value
        }
        candidates.splice(candidates.indexOf(c), 1)
      }
    }
  }
  const other = candidates.filter((c) => !parts.includes(c) && c.value !== f.name && !usedNames.has(c))

  // Company: prefer a legal-form or organisation heading over a logo word or
  // division; join one aligned heading line above or below; repeat the join for
  // a CJK company heading built by orgCJK.
  let companyPick = null
  const companyPool = other.filter(
    (c) =>
      !c.tagline &&
      !(c.value.split(' ').length === 1 &&
        c.value.replace(/[^A-Za-z0-9]/g, '').length < 3 &&
        !/[&0-9]/.test(c.value)) &&
      !(c.nameLike && c.value !== f.name && !(c.org > 0.5)) &&
      !(c.scriptName > 0 && c.value !== f.name && !/[A-Za-z]{2,}/.test(c.value)) &&
      (c.other < 0.6 ||
        c.company ||
        legalForm.test(c.value) ||
        (c.value.split(' ').length === 1 &&
          c.h >= 0.6 * max &&
          (c.value.replace(/[^A-Za-z]/g, '').length >= 3 || /&/.test(c.value)))),
  )
  if (!f.company) {
    const legal = companyPool.filter((c) => legalForm.test(c.value))
    const orgs = companyPool.filter((c) => organization.test(c.value))
    const hinted = companyPool.filter((c) => c.company)
    const pool = legal.length ? legal : orgs.length ? orgs : hinted.length ? hinted : companyPool
    companyPick = pool.sort((a, b) => b.h - a.h || b.org - a.org)[0] || null
    if (companyPick) f.company = companyPick.value
  }
  // A separate brand word printed away from the legal heading can be the first
  // word of the company name (e.g. "INTERDICTION" + "LOGISTICS PTY LTD").
  if (companyPick && legalForm.test(companyPick.value)) {
    const companyKey = key(companyPick.value)
    const brandCand = candidates.find(
      (c) =>
        c.brandMatch &&
        !c.legal &&
        c !== companyPick &&
        c.value !== f.name &&
        !usedNames.has(c) &&
        c.value.split(' ').length === 1 &&
        key(c.value).length >= 3 &&
        !companyKey.includes(key(c.value)) &&
        !key(c.value).includes(companyKey),
    )
    if (brandCand) {
      f.company =
        brandCand.index < companyPick.index
          ? brandCand.value + ' ' + f.company
          : f.company + ' ' + brandCand.value
    }
  }
  const joinCompany = (base, pick) => {
    if (!base || !pick) return base
    const bl = lines.findIndex((l) => clean(l.text) === clean(pick.value))
    if (bl < 0) return base
    const a = lines[bl]
    const ah = a.h || 1
    const fits = other
      .filter((c) => {
        if (c === pick || c.value === base || c.tagline || affiliation.test(c.value)) return false
        if (organization.test(c.value) || legalForm.test(c.value) || credentialLine.test(c.value))
          return false
        if (addressHint(c.value) || /[\d@]/.test(c.value) || /^dr\.?$/i.test(c.value)) return false
        if (c.value.split(/\s+/).length > 5) return false
        const g = geometry(c)
        const ch = g.h || ah
        const h = Math.max(ah, ch)
        const aligned =
          Math.abs(g.x - a.x) < 1.4 * h || Math.abs(g.x + g.w / 2 - a.x - a.w / 2) < 1.4 * h
        const above = a.y - (g.y + ch)
        const below = g.y - (a.y + ah)
        return aligned && ((above >= -0.8 * h && above <= 1.4 * h) || (below >= -0.8 * h && below <= 1.4 * h))
      })
      .sort((x, y) => geometry(x).y - geometry(y).y)
    const above = fits.filter((c) => geometry(c).y < a.y)[0]
    const below = fits.filter((c) => geometry(c).y >= a.y)[0]
    const join = above || below
    if (!join) return base
    if (join === above) {
      // Prefix lines already included in the base (e.g. "OSAKA" + "OSAKA BUSINESS") are not repeated.
      if (base.toLowerCase().includes(join.value.toLowerCase())) return base
      return join.value + ' ' + base
    }
    if (base.toLowerCase().includes(join.value.toLowerCase())) return base
    return base + ' ' + join.value
  }
  if (companyPick) {
    const joined = joinCompany(f.company, companyPick)
    if (joined !== f.company) f.company = joined
  } else if (f.company) {
    // Company heading set by a CJK rule: find its candidate line and join one heading line above/below.
    const fake = { value: f.company }
    const cand = candidates.find((c) => !c.tagline && clean(c.value) === clean(f.company))
    if (cand) f.company = joinCompany(f.company, cand)
    else {
      // Still allow joining a candidate above a CJK heading line even when the
      // heading came from orgCJK rather than candidates.
      const cl = lines.find((l) => clean(l.text) === clean(f.company))
      if (cl) {
        const cands = candidates
          .filter(
            (c) =>
              !c.tagline &&
              /[\p{Script=Hangul}\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u.test(c.value) &&
              !/[\d@]/.test(c.value) &&
              c.value.split(/\s+/).length <= 4,
          )
          .filter((c) => {
            const g = geometry(c)
            const h = Math.max(cl.h || 1, g.h || 1)
            const aligned = Math.abs(g.x - cl.x) < 1.4 * h
            const above = cl.y - (g.y + (g.h || 0))
            return aligned && above >= -0.8 * h && above <= 1.4 * h
          })
          .sort((x, y) => geometry(y).y - geometry(x).y)
        const join = cands[0]
        if (join && !f.company.toLowerCase().includes(join.value.toLowerCase())) {
          f.company = join.value + ' ' + f.company
          candidates.splice(candidates.indexOf(join), 1)
        }
      }
    }
  }

  // Notes: collect meaningful printed lines that are not contact fields. This
  // is conservative: no contact/address/company/name/title text, no single
  // Latin logo words, no field labels, no field values, no duplicates.
  {
    const fieldKeys = ['name', 'title', 'company', 'address', 'email', 'website', 'phone']
      .flatMap((k) => split(f[k] || ''))
      .map((v) => key(v))
      .filter((k) => k.length > 1)
    const hostKey = key(host || '')
    const noteLines = []
    const seen = new Set()
    const consider = (item, isCandidate) => {
      const value = clean(item.value)
      if (!value || value.length < 2 || value.length > 140) return
      const letters = (value.match(/\p{L}/gu) || []).length
      if (letters < 2) return
      if (/^(?:tel|phone|mobile|fax|email|mail|address|web|website|url|contact|office|main office|head office|member of|www)[:.]?$/i.test(value))
        return
      if (/^(?:t|e|m|f|a|w)[.:]?\s*(?:直线|电邮)?$/i.test(value)) return
      if (/\w+@\w+\.\w+|https?:\/\/|www\./i.test(value)) return
      if (/^[\d\s()+.-]{7,}$/.test(value)) return
      const k = key(value)
      if (k.length < 2 || seen.has(k)) return
      // Drop text already carried by another field or the brand/domain.
      if (fieldKeys.some((fk) => fk.length > 2 && (fk === k || fk.includes(k)))) return
      const tokens = value.toLowerCase().replace(/&/g, ' and ').split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1)
      if (tokens.length) {
        const fieldTokens = new Set(
          fieldKeys.flatMap((fk) => fk.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 1)),
        )
        const fuzzyHit = tokens.filter((t) => fieldTokens.has(t)).length
        // A near-duplicate of the name or company (e.g. a logo line with one
        // letter dropped by OCR) is not new information.
        if (tokens.length >= 2 && fuzzyHit / tokens.length >= 0.85) return
        if (tokens.length >= 2 && tokens.filter((t) => fieldTokens.has(t) || [...fieldTokens].some((f) => f.startsWith(t) || t.startsWith(f))).length / tokens.length >= 0.85)
          return
      }
      // Letterspaced logo text such as "I N N O V A T I O N"; CJK names and
      // terms are short by nature and are not letterspaced logos.
      if (
        !/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value) &&
        value.split(/\s+/).every((w) => w.length <= 2)
      )
        return
      if (hostKey && hostKey.includes(k) && k.length > 2) return
      if (isCandidate) {
        const c = item
        if ((c.brandMatch && !affiliation.test(value) && !orgHint.test(value)) || legalForm.test(value)) return
        if (c.company && !affiliation.test(value) && !orgHint.test(value)) return
      }
      // Single Latin words are almost always logo/brand marks, not notes.
      // Honorifics and credentials (Dr., Mr., Prof.) are the exception.
      if (
        !/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value) &&
        value.split(/\s+/).length === 1 &&
        !/^(?:dr|mr|mrs|ms|prof|eng|ir|ing)\.?$/i.test(value)
      )
        return
      seen.add(k)
      noteLines.push({ index: item.index ?? 0, value })
    }
    // A stack of single-word heading lines ("OSAKA" / "INNOVATION" / "HUB")
    // belongs together as one printed heading, not as lone logo words.
    const singleLatin = (v) =>
      !/[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(v) &&
      v.split(/\s+/).length === 1
    const stackedRaw = new Set()
    for (let i = 0; i < lines.length; i++) {
      if (stackedRaw.has(i)) continue
      const va = clean(rows[i])
      if (!va || va.length < 2 || !singleLatin(va)) continue
      const ga = lines[i]
      const group = [{ i, v: va, g: ga }]
      for (let j = i + 1; j < lines.length; j++) {
        const vb = clean(rows[j])
        if (!vb || vb.length < 2 || !singleLatin(vb)) continue
        const gb = lines[j]
        const prev = group[group.length - 1].g
        const h = Math.max(prev.h || 1, gb.h || 1)
        const xdiff = Math.abs(prev.x - gb.x)
        const centre = Math.abs(prev.x + (prev.w || 0) / 2 - (gb.x + (gb.w || 0) / 2))
        const overlap = Math.min(prev.x + (prev.w || 0), gb.x + (gb.w || 0)) - Math.max(prev.x, gb.x)
        const aligned = xdiff <= 1.4 * h || centre <= 1.4 * h || overlap >= 0.3 * Math.min(prev.w || 0, gb.w || 0)
        const gap = gb.y - (prev.y + (prev.h || 0))
        if (aligned && gap >= -0.8 * h && gap <= 1.8 * h) group.push({ i: j, v: vb, g: gb })
        else break
      }
      if (group.length >= 2) {
        group.sort((p, q) => (p.g.y || 0) - (q.g.y || 0))
        for (const g of group) stackedRaw.add(g.i)
        consider({ value: group.map((g) => g.v).join(' '), index: i, h: ga.h }, false)
      }
    }
    for (const c of candidates) {
      if (c === companyPick || c.value === f.name || c.value === f.company || c.value === f.title) continue
      consider(c, true)
    }
    for (const e of extras) consider(e, false)
    // Rescue meaningful printed lines that no field consumed (organisation,
    // department, credential, role, CJK name or tagline lines). This is the
    // "all information" safety net; contact and reference lines are excluded.
    const usedFieldKeys = new Set(
      ['name', 'title', 'company', 'address', 'email', 'website', 'phone']
        .flatMap((k) => split(f[k] || ''))
        .map((v) => key(v)),
    )
    const usedNoteKeys = new Set(noteLines.map((n) => key(n.value)))
    // A line already covered by a field value, or identical to a note, is not
    // reprinted; sharing a phrase with another note (e.g. "The University of
    // Osaka" inside "Co-Creation Bureau, The University of Osaka") is fine.
    const used = (k) =>
      usedNoteKeys.has(k) ||
      [...usedFieldKeys].some((u) => u && (u === k || u.includes(k) || (k.length > 4 && k.includes(u))))
    for (const [i, rawLine] of lines.entries()) {
      if (stackedRaw.has(i)) continue
      const value = clean(rows[i])
      if (!value || value.length < 2 || value.length > 140) continue
      if (/\w+@\w+\.\w+|https?:\/\/|www\./i.test(value)) continue
      if (/^(?:zoom|meeting|registration|gst|tax)\s*(?:id|no)/i.test(value)) continue
      if (reference.test(value) || referenceHint.test(value)) continue
      if (/^(?:tel|phone|mobile|fax|email|mail|address|web|website|url|contact|office|main office|head office|member of|www)[:.]?$/i.test(value)) continue
      if (/^(?:t|e|m|f|a|w)[.:]?\s*(?:直线|电邮)?$/i.test(value)) continue
      if (/^[\d\s()+.-]{7,}$/.test(value)) continue
      const k = key(value)
      if (!k || k.length < 2 || used(k)) continue
      const meaningful =
        /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value) ||
        organization.test(value) ||
        orgHint.test(value) ||
        affiliation.test(value) ||
        credentialLine.test(value) ||
        jobCJK.test(value) ||
        orgCJK.test(value) ||
        /^(?:dr|mr|mrs|ms|prof|eng|ir|ing)\.?$/i.test(value) ||
        taglineLike(value)
      if (meaningful) consider({ value, index: i, h: 1 }, false)
    }
    noteLines.sort((a, b) => a.index - b.index)
    let total = 0
    const kept = []
    for (const line of noteLines) {
      if (kept.length >= 8 || total + line.value.length > 360) break
      kept.push(line.value)
      total += line.value.length
    }
    if (kept.length) f.notes = kept.join('\n')
  }
  for (const k of Object.keys(labels)) {
    const values = codes.map((c) => c[k]).filter(Boolean)
    if (['website', 'phone', 'email'].includes(k)) f[k] = unique([...values, f[k]])
    else if (values.length) f[k] = values[0]
  }
  // Local-format numbers inherit a country only from card evidence: printed
  // address, one explicit international number, a printed ccTLD or (last) a
  // distinctive NANP 3-3-4 local grouping. The user's Default country setting
  // always wins; explicit numbers are never rewritten.
  if (!region) {
    const hint = inferCountry(lines, f)
    if (hint?.country) f.phone = localToInternational(f.phone, hint.country)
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
