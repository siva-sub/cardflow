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

// A symbol-prefixed or very short all-caps logo fragment (" >VEGA", "•VEGA",
// "ON") is never a company heading or a person name; a clean organisation line
// elsewhere on the card wins. A bare short all-caps word is only demoted, not
// discarded, so a card whose only printed name is "IBM" still keeps it.
const logoFragment = (value) => {
  const t = clean(value)
  if (!t) return true
  // CJK names/companies are short by nature (e.g. a two-character Han name);
  // logo rules only apply to Latin-script fragments.
  if (/[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t)) return false
  const letters = (t.match(/\p{L}/gu) || []).length
  if (letters < 3) return true
  // A symbol-prefixed logo is a fragment when short/all-caps (">VEGA", "•VEGA");
  // a symbol-prefixed real name ("→Quest") stays usable.
  if (/^[^\p{L}\p{N}]/u.test(t) && (letters <= 3 || !/[a-z]/.test(t))) return true
  if (/[|•·>»«]/.test(t)) return true
  // OCR garble of a logo: several capitals glued to a lowercase tail in one
  // token ("BISHnovation", "ZEDXnovation"). Normal camel-case brands ("iRobot",
  // "SoraMaterials") do not have two or more leading capitals.
  if (!/\s/.test(t) && t.length > 6 && /[A-Z]{2,}[a-z]/.test(t)) return true
  return false
}
const shortLogo = (value) => {
  const t = clean(value)
  return /^[A-Z0-9&]{1,4}$/.test(t) && !/&/.test(t)
}
// Acronym + title-case words ("VEGA Innovation Hub"): a common organisation
// heading that generic org keywords alone miss (hub/innovation are not suffixes).
const acronymOrg = (value) =>
  /^[A-Z]{2,5}\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}$/.test(clean(value))
// OCR mangles printed unit numbers ("#02-01" -> "02.01", "a02-01", "802-01",
// "g03-46/49/33"). Normalise only 2+2-digit unit tokens at separators; street
// ranges ("1-2-32"), postcodes ("552-0007", "466-0064"), PO BOX numbers and
// existing "#01-02" are left untouched (or stay identical).
export const normalizeUnits = (text) =>
  clean(text).replace(
    /(^|[\s,(])(?:#|[ag8](?=\d{2}[.\-]))?(\d{2})[.\-](\d{2})((?:\/\d{2,3})*)(?=$|[\s,)])/g,
    (_m, pre, a, b, rest) => `${pre}#${a}-${b}${rest}`,
  )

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
  let lastAddress = null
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
    const nextRawLine = i + 1 < lines.length ? clean(rows[i + 1] || lines[i + 1]?.text || '') : ''
    if (f.address && nextRawLine) {
      nextAddressish =
        addressHint(nextRawLine) ||
        !!detectCountry(nextRawLine) ||
        /^\d/.test(nextRawLine) ||
        /(?:#\d|\b(?:tower|quay|suite|unit|block)\b)/i.test(nextRawLine)
    }
    // A building/venue or organisation line inside a contiguous address block
    // (street, building, organisation, office suite, city/postcode) belongs to
    // the address, not to notes. Multi-column cards interleave the contact
    // column, so contiguity is judged within the same column (x overlap) and
    // the next address evidence is found in that column too.
    const gl = lines[i]
    const gh = gl.h || 1
    const sameColumn = (g, ref) => {
      if (!ref) return false
      const overlap = Math.min((g.x || 0) + (g.w || 0), ref.x + ref.w) - Math.max(g.x || 0, ref.x)
      return Math.abs((g.x || 0) - ref.x) <= 1.2 * Math.max(gh, ref.h) || overlap >= 0.5 * Math.min(g.w || 0, ref.w)
    }
    const afterLast =
      !!lastAddress &&
      sameColumn(gl, lastAddress) &&
      gl.y - (lastAddress.y + lastAddress.h) >= -0.8 * Math.max(gh, lastAddress.h) &&
      gl.y - (lastAddress.y + lastAddress.h) <= 2.2 * Math.max(gh, lastAddress.h)
    // Next non-contact line in this column (skipping the other column).
    let nextBlockRaw = ''
    if (afterLast) {
      for (let j = i + 1; j < lines.length; j++) {
        const gj = lines[j]
        const oh = gj.h || 1
        const colOverlap = Math.min((gj.x || 0) + (gj.w || 0), (gl.x || 0) + (gl.w || 0)) - Math.max(gj.x || 0, gl.x || 0)
        if (
          Math.abs((gj.x || 0) - (gl.x || 0)) <= 1.2 * Math.max(gh, oh) ||
          colOverlap >= 0.5 * Math.min(gj.w || 0, gl.w || 0)
        ) {
          nextBlockRaw = clean(rows[j] || gj.text || '')
          break
        }
      }
    }
    const nextBlockish =
      !!nextBlockRaw &&
      (addressHint(nextBlockRaw) ||
        !!detectCountry(nextBlockRaw) ||
        /^\d/.test(nextBlockRaw) ||
        /^\(/.test(nextBlockRaw) ||
        /(?:#\d|\b(?:tower|quay|suite|unit|block|floor|level|office|hub|commons|centre|center|building)\b)/i.test(
          nextBlockRaw,
        ) ||
        orgHint.test(nextBlockRaw) ||
        organization.test(nextBlockRaw) ||
        acronymOrg(nextBlockRaw))
    const blockContinuation =
      afterLast &&
      /^[A-Z][A-Za-z0-9.&'’\-]*(?:\s+[A-Z][A-Za-z0-9.&'’\-]*){1,4}$/.test(value) &&
      !/[\d@]/.test(value) &&
      !role.test(value) &&
      !roleHint.test(value) &&
      !credentialLine.test(value) &&
      !titleWord.test(value) &&
      nextBlockish
    const cityContinuation =
      !!f.address &&
      /^[A-Z][a-z]{2,}(?:[- ][A-Z][a-z]+){0,2}$/.test(value) &&
      (nextAddressish || /\b(?:road|rd|street|st|ave|avenue|drive|boulevard|blvd|lane|way)\b/i.test(value))
    if (
      addressHint(value) ||
      cityContinuation ||
      blockContinuation ||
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
      lastAddress = { x: gl.x || 0, y: gl.y || 0, w: gl.w || 0, h: gl.h || 1 }
      // An organisation line inside the address block can still be the company
      // heading (e.g. "VEGA Innovation Hub" printed in both).
      if (
        blockContinuation &&
        (orgHint.test(value) || organization.test(value) || acronymOrg(value))
      )
        candidates.push({ value, h, other: 0, org: 1, name: 0, index: i, fromAddress: true })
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
    c.logo = logoFragment(c.value)
    c.company = organization.test(c.value) || orgHint.test(c.value) || c.brandMatch
    c.nameLike =
      !c.logo &&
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
  const nameCandidates = candidates.filter((c) => !c.legal && !c.logo)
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
      !c.logo &&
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
    const orgHeads = companyPool.filter(
      (c) =>
        !organization.test(c.value) &&
        (orgHint.test(c.value) || acronymOrg(c.value) || c.org > 0.5),
    )
    const hinted = companyPool.filter((c) => c.company && !shortLogo(c.value))
    const shortLogos = companyPool.filter((c) => shortLogo(c.value))
    const pool = legal.length
      ? legal
      : orgs.length
        ? orgs
        : orgHeads.length
          ? orgHeads
          : hinted.length
            ? hinted
            : shortLogos.length
              ? shortLogos
              : companyPool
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
  if (f.address) f.address = normalizeUnits(f.address)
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

// ---------------------------------------------------------------------------
// Duplicate matching. Precision first: every merge needs a shared evidence key
// (email, phone, QR or a shared mailbox plus a compatible name); names alone
// never match; clearly different names never merge; shared office lines cannot
// join different people; and the union is conflict-aware so a chain of keys
// cannot pull incompatible names into one group. All groups stay derived from
// the editable source records and can be recomputed at any time.
const ROLE_WORDS = new Set(
  `info information office support sales hello hi contact contacts contactus admin administrator
  team hr humanresources people careers career jobs job hiring recruiting recruitment recruit
  talent talents enquiries enquiry inquiries inquiry events event marketing press media
  communications comms pr reception frontdesk frontoffice general mail email billing accounts
  accounting invoices invoice finance legal compliance privacy security it tech techsupport
  help helpdesk service services customer customers customercare customerservice care feedback
  complaints partners partnership partnerships business businessdevelopment bd ir investor
  investors news newsletter updates webmaster postmaster noreply donotreply notifications
  alerts orders booking bookings reservations operations ops procurement purchasing vendor
  vendors supplier suppliers staff welcome ask questions admissions registrar faq faqs clients
  client customersuccess success alumni community members membership volunteer volunteers
  grants giving foundation pressoffice mediaoffice corp corporate investorrelations personnel
  payroll payments payment receipts tax treasury risk audit quality qa rd research lab labs
  studio design product projects project program programmes programs dept department division
  unit branch hq headquarters main singapore tokyo seoul korea japan china asia global apac
  emea americas europe london ny nyc sf sydney melbourne dubai india australia usa uk sg hk tw
  shanghai beijing bangalore taipei osaka kyoto reply`
    .split(/\s+/)
    .filter(Boolean),
)

function roleCollapsed(value) {
  if (!value) return false
  const ok = new Array(value.length + 1).fill(false)
  ok[0] = true
  for (let i = 1; i <= value.length; i++) {
    for (let j = 0; j < i; j++) {
      if (ok[j] && ROLE_WORDS.has(value.slice(j, i))) {
        ok[i] = true
        break
      }
    }
  }
  return ok[value.length]
}

// Role or functional mailbox: info@, hr@, careers@, events@, singapore@, faq@,
// frontdesk.orbit@, hr.sg@, info2@, customerservice@ and similar. A role word
// makes the mailbox weak evidence even when it sits beside a person's name.
function mailboxRole(email) {
  const value = clean(email).toLowerCase()
  const at = value.lastIndexOf('@')
  if (at <= 0) return false
  const local = value.slice(0, at).replace(/\+.*$/, '')
  const parts = local.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (!parts.length) return false
  const norm = parts.map((p) => p.replace(/\d+$/u, '')).filter(Boolean)
  if (!norm.length) return false
  if (norm.some((p) => ROLE_WORDS.has(p))) return true
  return roleCollapsed(norm.join(''))
}

const NAME_SUFFIX =
  /\b(?:ph\.?\s*d|m\.?\s*d|m\.?\s*b\.?\s*a|d\.?\s*d\.?\s*s|ed\.?\s*d|j\.?\s*r|s\.?\s*r|ii|iii|iv|esq|cpa|pmp|cfa)\.?(?=\s|$)/gi
const NAME_HONORIFIC = /^(?:dr|mr|mrs|ms|miss|prof|sir|madam|rev)\.?\s+/i
// Common traditional to simplified pairs for personal/company names. Not a full
// conversion table: it only lets the same printed name match across card styles.
const TRAD_SIMP = new Map(
  (
    '偉伟 國国 華华 東东 陳陈 張张 劉刘 楊杨 黃黄 趙赵 吳吴 鄭郑 許许 傑杰 軒轩 瑋玮 碩硕 聖圣 穎颖 鳳凤 鴻鸿 鵬鹏 麗丽 龍龙 強强 慶庆 豐丰 貴贵 榮荣 興兴 達达 遠远 進进 運运 連连 愛爱 樂乐 書书 雲云 電电 話话 網网 資资 訊讯 數数 據据 軟软 體体 醫医 藥药 學学 術术 專专 師师 會会 計计 財财 務务 銀银 產产 實实 寶宝 時时 間间 門门 問问 題题 開开 關关 發发 現现 場场 機机 構构 權权 條条 約约 簽签 證证 號号 樓楼 層层 區区 縣县 鄉乡 鎮镇 莊庄 園园 藝艺 創创 設设 廣广 傳传 聞闻 報报 導导 編编 輯辑 記记 訪访 談谈 說说 講讲 議议 論论 覽览 動动 獎奖 贊赞 贈赠 誌志 願愿 義义 護护 檢检 驗验 測测 試试 療疗 診诊 險险 債债 託托 賃赁 買买 賣卖 購购 銷销 價价 費费 稅税 賬账 戶户 單单 審审 對对 總总 經经 長长 監监 執执 濟济 顧顾 夥伙 檔档 員员 辦办 項项 營营 採采 環环 衛卫 質质 製制 應应 鏈链 輸输 倉仓 儲储 車车 綠绿 轉转 農农 飲饮 遊游 飯饭 貨货 築筑 內内 裝装 養养 潔洁 訓训 練练 兒儿 補补 習习 課课 畢毕 憑凭 績绩 雜杂 圖图 館馆 庫库 視视 覺觉 儀仪 統统 聯联 絡络 詢询 註注 冊册 帳账 碼码 訂订 閱阅 結结 匯汇 續续 細细 額额 優优 惠惠 禮礼 欄栏 郵邮 絲丝 頁页 組组 團团 隊队 協协 係系 處处 業业 葉叶 賴赖 謝谢 蘇苏 盧卢 蕭萧 羅罗 呂吕 孫孙 鍾钟 馬马 鄧邓 馮冯 韓韩 陸陆 龍龙 龔龚 譚谭 賈贾 賀贺 顧顾'
      .split(/\s+/)
      .filter((pair) => pair.length === 2 && pair[0] !== pair[1])
      .map((pair) => [pair[0], pair[1]])
  ),
)

const KANA_START = 0x30a1
const KANA_END = 0x30f6
const KANA_SHIFT = 0x60

function nameSig(raw, nearEmails) {
  let text = clean(raw).normalize('NFKC')
  if (!text) {
    return { tokens: [], concat: '', sortedKey: '', latin: [], buckets: {}, alias: [], aliasKeys: [], key: '' }
  }
  text = text.replace(NAME_HONORIFIC, '').replace(NAME_SUFFIX, ' ')
  text = text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  let out = ''
  for (const ch of text) {
    const mapped = TRAD_SIMP.get(ch)
    out += mapped || ch
  }
  out = out.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - KANA_SHIFT))
  const tokens = out.split(/\s+/).filter(Boolean)
  const buckets = {}
  for (const token of tokens) {
    let bucket = 'Other'
    if (/^\p{Script=Latin}+$/u.test(token)) bucket = 'Latin'
    else if (/^\p{Script=Han}+$/u.test(token)) bucket = 'Han'
    else if (/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(token)) bucket = 'Kana'
    else if (/^\p{Script=Hangul}+$/u.test(token)) bucket = 'Hangul'
    else if (/^\p{Script=Cyrillic}+$/u.test(token)) bucket = 'Cyrillic'
    ;(buckets[bucket] ||= []).push(token)
  }
  const alias = []
  for (const email of nearEmails) {
    const at = email.lastIndexOf('@')
    if (at <= 0) continue
    const local = email
      .slice(0, at)
      .replace(/\+.*$/, '')
      .normalize('NFD')
      .replace(/\p{M}+/gu, '')
      .normalize('NFC')
      .toLowerCase()
    const parts = local
      .split(/[^\p{L}\p{N}]+/u)
      .map((p) => p.replace(/\d+$/u, ''))
      .filter(Boolean)
    if (!parts.length) continue
    alias.push({ parts, concat: parts.join(''), latin: parts.every((p) => /^\p{Script=Latin}+$/u.test(p)) })
  }
  const sorted = [...tokens].sort()
  return {
    raw: clean(raw),
    tokens,
    concat: tokens.join(''),
    sorted,
    sortedKey: sorted.join('\u0001'),
    latin: buckets.Latin || [],
    buckets,
    alias,
    key: `${out}|${tokens.join('\u0001')}|${alias.map((a) => a.concat).join('\u0001')}`,
  }
}

function permutations(arr) {
  if (arr.length <= 1) return [arr]
  if (arr.length > 4) return [arr, [...arr].reverse()]
  const out = []
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)]
    for (const tail of permutations(rest)) out.push([arr[i], ...tail])
  }
  return out
}

function isInsertion(a, b) {
  // true when deleting one character from b gives a (b is longer)
  if (b.length !== a.length + 1) return false
  for (let i = 0; i < b.length; i++) if (b.slice(0, i) + b.slice(i + 1) === a) return true
  return false
}

function isTransposition(a, b) {
  if (a.length !== b.length || a.length < 5) return false
  const diff = []
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff.push(i)
  return (
    diff.length === 2 &&
    diff[1] === diff[0] + 1 &&
    a[diff[0]] === b[diff[1]] &&
    a[diff[1]] === b[diff[0]]
  )
}

function tokenPair(a, b) {
  if (a === b) return { kind: 'exact', anchor: true, weak: false }
  const short = a.length <= b.length ? a : b
  const long = a.length <= b.length ? b : a
  if (short.length === 1 && long.length > 1 && long.startsWith(short))
    return { kind: 'initial', anchor: false, weak: false }
  if (short.length >= 3 && long.length > short.length && long.startsWith(short))
    return { kind: 'prefix', anchor: short.length >= 4, weak: short.length < 4 }
  if (isInsertion(short, long) && long.length >= 5)
    return { kind: 'fuzzy', anchor: true, weak: long.length < 6 }
  if (short.length === long.length && short.length >= 6 && short[0] === long[0]) {
    const diff = []
    for (let i = 0; i < short.length; i++) if (short[i] !== long[i]) diff.push(i)
    if (diff.length === 1) return { kind: 'fuzzy', anchor: true, weak: false }
  }
  if (isTransposition(short, long)) return { kind: 'fuzzy', anchor: true, weak: short.length < 6 }
  return null
}

const KIND_RANK = { exact: 6, fuzzy: 5, prefix: 4, initial: 3, subset: 2 }
const KIND_ORDER = ['exact', 'fuzzy', 'prefix', 'initial', 'subset']

function betterState(a, b) {
  if (!a) return b
  if (!b) return a
  if (a.anchors !== b.anchors) return a.anchors > b.anchors ? a : b
  if (a.rank !== b.rank) return a.rank > b.rank ? a : b
  if (a.weak !== b.weak) return !a.weak ? a : b
  if (a.nonexact !== b.nonexact) return a.nonexact < b.nonexact ? a : b
  return a
}

function alignTokens(shortArr, longArr) {
  const n = shortArr.length
  const m = longArr.length
  if (!n || n > m) return null
  // states for first i short tokens using first j long tokens
  let row = new Array(m + 1).fill(null)
  row[0] = { ok: true, anchors: 0, kinds: [], rank: 0, nonexact: 0, weak: false }
  for (let j = 1; j <= m; j++) row[j] = row[j - 1] // skip long token
  for (let i = 1; i <= n; i++) {
    const next = new Array(m + 1).fill(null)
    for (let j = 1; j <= m; j++) {
      let best = next[j - 1] // skip long[j-1]
      const prev = row[j - 1]
      if (prev?.ok) {
        const pair = tokenPair(shortArr[i - 1], longArr[j - 1])
        if (pair) {
          const kinds = pair.kind === 'exact' ? prev.kinds : [...prev.kinds, pair.kind]
          const cand = {
            ok: true,
            anchors: prev.anchors + (pair.anchor ? 1 : 0),
            kinds,
            rank: Math.max(prev.rank, KIND_RANK[pair.kind] || 0),
            nonexact: prev.nonexact + (pair.kind === 'exact' ? 0 : 1),
            weak: prev.weak || pair.weak,
          }
          best = betterState(best, cand)
        }
      }
      next[j] = best
    }
    row = next
  }
  const state = row[m]
  // Two partial forms ("Alex L" and "A Lee") can both be initial-only; allow
  // that when every token matched and there are at least two tokens, but never
  // accept a lone initial ("A") as compatible with a full name.
  if (!state?.ok || (!state.anchors && n < 2)) return null
  // If every short token matched exactly and the short list is shorter, the
  // relation is a token subset; otherwise the strongest non-exact kind decides.
  const nonExact = state.kinds.filter((k) => k !== 'exact')
  let kind
  if (!nonExact.length) kind = n < m ? 'subset' : 'exact'
  else if (nonExact.includes('fuzzy')) kind = 'fuzzy'
  else if (nonExact.includes('prefix')) kind = 'prefix'
  else if (nonExact.includes('initial')) kind = 'initial'
  else kind = 'subset'
  return { kind, anchor: state.anchors > 0, weak: state.weak }
}

function compareLatin(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return null
  if (aTokens.join('') === bTokens.join('')) return { level: 'same', kind: 'exact' }
  if ([...aTokens].sort().join('\u0001') === [...bTokens].sort().join('\u0001'))
    return { level: 'same', kind: 'exact' }
  let best = null
  const aOrders = permutations(aTokens)
  const bOrders = permutations(bTokens)
  for (const A of aOrders) {
    for (const B of bOrders) {
      for (const [first, second] of [
        [A, B],
        [B, A],
      ]) {
        const state = alignTokens(first, second)
        if (!state) continue
        if (
          !best ||
          KIND_RANK[state.kind] > KIND_RANK[best.kind] ||
          (KIND_RANK[state.kind] === KIND_RANK[best.kind] && (!state.weak ? 1 : 0) > (!best.weak ? 1 : 0)) ||
          (KIND_RANK[state.kind] === KIND_RANK[best.kind] && state.weak === best.weak && first.length < best.first.length)
        ) {
          best = { kind: state.kind, weak: state.weak, first }
        }
      }
    }
  }
  if (!best) return { level: 'different', kind: 'different' }
  return { level: 'compatible', kind: best.kind, weak: Boolean(best.weak) }
}

function compareCJK(aTokens, bTokens) {
  const a = aTokens.join('')
  const b = bTokens.join('')
  if (!a || !b) return null
  if (a === b) return { level: 'same', kind: 'exact' }
  const short = a.length <= b.length ? a : b
  const long = a.length <= b.length ? b : a
  if (short.length >= 2 && (long.startsWith(short) || long.endsWith(short)))
    return { level: 'compatible', kind: 'prefix' }
  return { level: 'different', kind: 'different' }
}

function compareScript(script, aTokens, bTokens) {
  if (script === 'Latin') return compareLatin(aTokens, bTokens)
  if (script === 'Han' || script === 'Kana' || script === 'Hangul') return compareCJK(aTokens, bTokens)
  const a = aTokens.join('')
  const b = bTokens.join('')
  return a === b ? { level: 'same', kind: 'exact' } : { level: 'different', kind: 'different' }
}

function aliasConcats(alias) {
  if (!alias.latin) return []
  return permutations(alias.parts).map((parts) => parts.join(''))
}

function aliasMatch(aSig, bSig) {
  // Does a's own email localpart spell b's full printed name (or vice versa)?
  // This bridges cross-script cards and nicknames when the localpart is a full
  // name; a single matching given name is only a partial signal.
  let partial = false
  for (const [from, to] of [
    [aSig, bSig],
    [bSig, aSig],
  ]) {
    if (!to.latin.length) continue
    const nameVariants = new Set(permutations(to.latin).map((t) => t.join('')))
    const toTokens = new Set(to.latin)
    for (const alias of from.alias) {
      if (!alias.latin) continue
      const concat = alias.concat
      let full = false
      for (const variant of nameVariants) {
        if (variant === concat) {
          full = true
          break
        }
      }
      if (!full && alias.parts.length >= 2) {
        // "qiaowei.tan" against "Tan Qiao Wei": every alias part must be a
        // concatenation of consecutive name tokens (order-insensitive).
        const joined = alias.parts.join('')
        if (nameVariants.has(joined)) full = true
      }
      if (full) return 'strong'
      if (alias.parts.some((p) => toTokens.has(p))) partial = true
    }
  }
  return partial ? 'partial' : null
}

const SCRIPT_ORDER = ['Latin', 'Han', 'Kana', 'Hangul', 'Cyrillic', 'Other']

function rawRelation(aSig, bSig) {
  if (!aSig.tokens.length || !bSig.tokens.length)
    return { level: 'unknown', kind: 'missing', counts: [aSig.tokens.length, bSig.tokens.length] }
  const counts = [aSig.tokens.length, bSig.tokens.length]
  if (aSig.concat === bSig.concat || aSig.sortedKey === bSig.sortedKey)
    return { level: 'same', kind: 'exact', counts }
  let direct = null
  const shared = []
  for (const script of SCRIPT_ORDER) {
    if (aSig.buckets[script]?.length && bSig.buckets[script]?.length) shared.push(script)
  }
  if (shared.length) {
    const results = shared.map((s) => compareScript(s, aSig.buckets[s], bSig.buckets[s]))
    if (results.some((r) => r.level === 'different')) direct = { level: 'different', kind: 'different', counts }
    else if (results.every((r) => r.level === 'same')) direct = { level: 'same', kind: 'exact', counts }
    else {
      const kinds = results.filter((r) => r.level !== 'same').map((r) => r.kind)
      const kind =
        kinds.find((k) => k === 'fuzzy') ||
        kinds.find((k) => k === 'prefix') ||
        kinds.find((k) => k === 'initial') ||
        'subset'
      direct = {
        level: 'compatible',
        kind,
        counts,
        weak: results.some((r) => r.weak && (r.kind === 'prefix' || r.kind === 'fuzzy')),
      }
    }
  } else {
    direct = { level: 'maybe', kind: 'script', counts }
  }
  const alias = aliasMatch(aSig, bSig)
  if (alias === 'strong' && direct.level !== 'same') return { level: 'compatible', kind: 'alias', counts }
  if (direct.level === 'different') return direct
  if (direct.level === 'maybe') {
    if (alias === 'partial') return { level: 'compatible', kind: 'alias-partial', counts }
    return direct
  }
  return direct
}

function companyTokens(raw) {
  const legal = new Set(
    'inc incorporated ltd limited llc llp plc pty pte co company corp corporation gmbh kk k sa bv ag group holdings holding the and'.split(
      ' ',
    ),
  )
  const text = clean(raw)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  if (!text) return []
  return [...new Set(text.split(/\s+/).filter((t) => t.length >= 2 && !legal.has(t)))]
}

function titleInfo(raw) {
  const text = clean(raw)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  if (!text) return { tokens: [], latin: false }
  const tokens = [...new Set(text.split(/\s+/).filter((t) => t.length >= 2))]
  const latin = tokens.some((t) => /^\p{Script=Latin}+$/u.test(t))
  return { tokens, latin }
}

function titleConflict(a, b) {
  if (!a.tokens.length || !b.tokens.length || !a.latin || !b.latin) return false
  for (const x of a.tokens) {
    for (const y of b.tokens) {
      if (x === y) return false
      const short = x.length <= y.length ? x : y
      const long = x.length <= y.length ? y : x
      if (short.length >= 3 && long.startsWith(short)) return false
      if (short.length >= 6 && long.length >= 6 && isTransposition(short, long)) return false
    }
  }
  return true
}

function companyConflict(a, b) {
  if (!a.length || !b.length) return false
  return !a.some((t) => b.includes(t))
}

function sharedNameClusters(indices, info, relate) {
  const reps = []
  const seen = new Set()
  for (const i of indices) {
    if (!info[i].sig.tokens.length) continue
    const k = info[i].sig.key
    if (seen.has(k)) continue
    seen.add(k)
    reps.push(i)
  }
  for (let x = 0; x < reps.length; x++) {
    for (let y = x + 1; y < reps.length; y++) {
      if (relate(info[reps[x]].sig, info[reps[y]].sig).level === 'different') return true
    }
  }
  return false
}

// Candidate pair generator for a block of cards that share an evidence key.
// Exact names chain directly; different spellings meet through token, prefix,
// script and structural buckets so cost stays near linear on large blocks.
function candidatePairs(indices, info, n) {
  const pairs = new Set()
  const add = (i, j) => {
    if (i === j) return
    pairs.add(i < j ? i * n + j : j * n + i)
  }
  const buckets = new Map()
  const bucket = (key, i) => {
    let arr = buckets.get(key)
    if (!arr) buckets.set(key, (arr = []))
    arr.push(i)
  }
  const exact = new Map()
  for (const i of indices) {
    const sig = info[i].sig
    if (!sig.tokens.length) continue
    let arr = exact.get(sig.concat)
    if (!arr) exact.set(sig.concat, (arr = []))
    arr.push(i)
    for (const t of sig.tokens) {
      bucket('t:' + t, i)
      if (t.length >= 4) bucket('p:' + t.slice(0, 4), i)
    }
    for (const alias of sig.alias) {
      for (const p of alias.parts) {
        bucket('t:' + p, i)
        if (p.length >= 4) bucket('p:' + p.slice(0, 4), i)
      }
    }
    const L = sig.latin
    if (L.length) {
      bucket('lf:' + L[0][0] + '|' + L[L.length - 1], i)
      bucket('fl:' + L[0] + '|' + L[L.length - 1][0], i)
      bucket('fi:' + L[0][0] + '|' + L[L.length - 1].slice(0, 2), i)
      bucket('li:' + L[L.length - 1][0] + '|' + L[0].slice(0, 2), i)
    }
    for (const script of ['Han', 'Kana', 'Hangul']) {
      const T = sig.buckets[script]
      if (T?.length) {
        const c = T.join('')
        bucket('c:' + script + ':' + c.slice(0, 2), i)
        bucket('c2:' + script + ':' + c.slice(-2), i)
      }
    }
  }
  for (const arr of exact.values()) for (let k = 1; k < arr.length; k++) add(arr[k - 1], arr[k])
  for (const arr of buckets.values()) {
    if (arr.length < 2) continue
    // Very wide buckets (hundreds of cards sharing a first name) are bounded;
    // exact names and other keys still connect the pairs that matter.
    const list = arr.length > 80 ? arr.slice(0, 80) : arr
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) add(list[x], list[y])
  }
  return pairs
}

function phonePairAllowed(ca, cb, rel, phoneShared) {
  const namedA = ca.sig.tokens.length > 0
  const namedB = cb.sig.tokens.length > 0
  if (!namedA && !namedB) return { ok: false }
  if (!namedA || !namedB) {
    if (phoneShared) return { ok: false }
    return { ok: true, missingName: true }
  }
  if (rel.level === 'different' || rel.level === 'maybe' || rel.level === 'unknown') return { ok: false }
  const personal = ca.nonRoleEmails.length + cb.nonRoleEmails.length
  const sharedRole = ca.roleEmails.some((e) => cb.roleEmails.includes(e))
  if (phoneShared) {
    if (rel.level === 'compatible') {
      // Initial/OCR/alias variants may follow the person's other cards on an
      // office line when a personal or shared-role mailbox anchors them; a
      // bare token subset or partial alias is not enough.
      if (['subset', 'alias-partial'].includes(rel.kind)) return { ok: false }
      if (!personal && !sharedRole) return { ok: false }
    } else if (rel.level === 'same') {
      // Same-name colleagues on a shared office line need one personal or
      // shared-role signal; otherwise a nameless duplicate is ambiguous.
      if (!personal && !sharedRole) return { ok: false }
    } else return { ok: false }
  }
  return { ok: true, missingName: false }
}

function rolePairAllowed(rel) {
  if (rel.level === 'same') return true
  if (rel.level !== 'compatible') return false
  if (rel.kind === 'alias-partial') return false
  // A shared mailbox cannot rely on a weak nickname/OCR connection such as
  // "Ben" vs "Benedict" or "Lena" vs "Elena": different people may share it.
  if ((rel.kind === 'prefix' || rel.kind === 'fuzzy') && rel.weak) return false
  if (rel.kind === 'subset') return Math.min(...rel.counts) >= 2
  return true
}

function emailPairAllowed(rel, shared) {
  if (rel.level === 'different') return false
  if (shared) return rel.level === 'same' || rel.level === 'compatible'
  return true
}

function qrPairAllowed(rel, bothNamed) {
  if (!bothNamed) return true
  return rel.level === 'same' || rel.level === 'compatible'
}

function collectExclusions(cards, options) {
  const map = new Map()
  const add = (a, b) => {
    if (a === undefined || a === null || b === undefined || b === null || String(a) === String(b)) return
    const x = String(a)
    const y = String(b)
    let set = map.get(x)
    if (!set) map.set(x, (set = new Set()))
    set.add(y)
    set = map.get(y)
    if (!set) map.set(y, (set = new Set()))
    set.add(x)
  }
  for (const card of cards) {
    const ex = card.matchExclude
    if (ex == null) continue
    if (Array.isArray(ex) || ex instanceof Set) for (const other of ex) add(card.id, other)
    else add(card.id, ex)
  }
  const extra = options?.exclude
  if (extra) {
    for (const pair of extra) {
      if (Array.isArray(pair)) add(pair[0], pair[1])
      else if (pair && typeof pair === 'object') add(pair.a ?? pair[0], pair.b ?? pair[1])
    }
  }
  return map
}

// No destructive merging. Every group can be recomputed from its editable sources.
export function groups(cards, region, options) {
  const n = cards.length
  if (!n) return []
  const excludeMap = collectExclusions(cards, options)
  const emailRoles = new Map()
  const isRole = (email) => {
    let flag = emailRoles.get(email)
    if (flag === undefined) {
      flag = mailboxRole(email)
      emailRoles.set(email, flag)
    }
    return flag
  }
  const sharedEmails = new Set()
  const sharedPhones = new Set()
  const info = cards.map((card, index) => {
    const f = normalize(card.fields, region)
    const emails = split(f.email).filter((e) => e.includes('@'))
    const phones = split(f.phone).filter((tel) => tel.length >= 7)
    const nearEmails = emails.filter((e) => !isRole(e))
    const rawName = f.name
    return {
      index,
      card,
      fields: f,
      rawName,
      sig: nameSig(rawName, nearEmails),
      emails,
      roleEmails: [],
      nonRoleEmails: nearEmails,
      phones,
      qrPayloads: [...new Set(card.qr || [])].sort(),
      qrEligible: !card.identity && Boolean(card.qr?.length) && !emails.length && !phones.length,
      companyTokens: companyTokens(f.company),
      title: titleInfo(f.title),
    }
  })
  for (const c of info) c.roleEmails = c.emails.filter((e) => isRole(e))

  const relCache = new Map()
  const relate = (aSig, bSig) => {
    const k = aSig.key < bSig.key ? `${aSig.key}\u0000${bSig.key}` : `${bSig.key}\u0000${aSig.key}`
    let r = relCache.get(k)
    if (!r) {
      r = rawRelation(aSig, bSig)
      relCache.set(k, r)
    }
    return r
  }

  // ---- evidence blocks and candidate edges ---------------------------------
  const edges = []
  const addEdge = (a, b, kind, value, score, shared, rel, phoneShared = false, missingName = false) => {
    if (a === b) return
    edges.push({ a, b, kind, value, score, shared, rel, phoneShared, missingName })
  }
  const blocksBy = (keyOf) => {
    const blocks = new Map()
    for (const c of info) {
      for (const key of keyOf(c)) {
        let arr = blocks.get(key)
        if (!arr) blocks.set(key, (arr = []))
        arr.push(c.index)
      }
    }
    return blocks
  }

  // Email blocks: personal mail is strong; role mail needs a compatible name.
  for (const [email, indices] of blocksBy((c) => c.emails)) {
    if (indices.length < 2) continue
    const role = isRole(email)
    const named = indices.filter((i) => info[i].sig.tokens.length)
    let shared = false
    if (!role) {
      shared = sharedNameClusters(indices, info, relate)
      if (shared) sharedEmails.add(email)
    }
    const pairs = candidatePairs(named, info, n)
    const consider = (i, j) => {
      const a = info[i]
      const b = info[j]
      const rel = relate(a.sig, b.sig)
      if (role) {
        if (!rolePairAllowed(rel)) return
        addEdge(i, j, 'role-email', email, rel.level === 'same' ? 72 : 68, true, rel)
      } else {
        if (!emailPairAllowed(rel, shared)) return
        addEdge(i, j, 'email', email, shared ? 52 : 100, shared, rel)
      }
    }
    for (const p of pairs) consider(Math.floor(p / n), p % n)
    if (!role) {
      const missing = indices.filter((i) => !info[i].sig.tokens.length)
      if (missing.length) {
        if (!shared) {
          // One personal mailbox can absorb a card whose name OCR missed; an
          // alias seen with different names cannot identify a nameless card.
          const reps = []
          const seen = new Set()
          for (const i of named) {
            const k = info[i].sig.key
            if (!seen.has(k)) {
              seen.add(k)
              reps.push(i)
            }
          }
          for (const m of missing) {
            if (reps.length) {
              for (const r of reps) {
                const rel = relate(info[m].sig, info[r].sig)
                addEdge(m, r, 'email', email, 100, false, rel)
              }
            }
            for (const m2 of missing) if (m2 > m) addEdge(m, m2, 'email', email, 100, false, { level: 'unknown', kind: 'missing', counts: [0, 0] })
          }
        }
      }
    }
  }

  // Phone blocks: a line seen with clearly different names is a shared office
  // line and never merges those names; compatible names may still match.
  for (const [tel, indices] of blocksBy((c) => c.phones)) {
    if (indices.length < 2) continue
    const phoneShared = sharedNameClusters(indices, info, relate)
    if (phoneShared) sharedPhones.add(tel)
    const named = indices.filter((i) => info[i].sig.tokens.length)
    const missing = indices.filter((i) => !info[i].sig.tokens.length)
    const pairs = candidatePairs(named, info, n)
    for (const p of pairs) {
      const i = Math.floor(p / n)
      const j = p % n
      const a = info[i]
      const b = info[j]
      const rel = relate(a.sig, b.sig)
      const allowed = phonePairAllowed(a, b, rel, phoneShared)
      if (!allowed.ok) continue
      let score
      if (rel.level === 'same') score = phoneShared ? 62 : 90
      else score = phoneShared ? 58 : 86
      addEdge(i, j, 'phone', tel, score, phoneShared, rel, phoneShared, allowed.missingName)
    }
    if (!phoneShared && missing.length && named.length) {
      // A nameless rescan may follow the single name cluster on this line,
      // unless the block already holds ambiguous cross-script names.
      let ambiguous = false
      const reps = []
      const seen = new Set()
      for (const i of named) {
        const k = info[i].sig.key
        if (!seen.has(k)) {
          seen.add(k)
          reps.push(i)
        }
      }
      for (let x = 0; x < reps.length && !ambiguous; x++) {
        for (let y = x + 1; y < reps.length; y++) {
          const r = relate(info[reps[x]].sig, info[reps[y]].sig)
          if (r.level === 'maybe' || r.level === 'different') {
            ambiguous = true
            break
          }
        }
      }
      if (!ambiguous) {
        for (const m of missing) {
          for (const r of reps) {
            const rel = relate(info[m].sig, info[r].sig)
            addEdge(m, r, 'phone', tel, 80, false, rel, false, true)
          }
        }
      }
    }
  }

  // QR-only blocks: the payload must match; compatible names may vary (OCR),
  // while different names on a shared profile/company QR stay apart. Nameless
  // cards join only an unambiguous single-name block.
  const qrBlocks = new Map()
  for (const c of info) {
    if (!c.qrEligible || !c.qrPayloads.length) continue
    const key = JSON.stringify(c.qrPayloads)
    let arr = qrBlocks.get(key)
    if (!arr) qrBlocks.set(key, (arr = []))
    arr.push(c.index)
  }
  for (const [key, indices] of qrBlocks) {
    if (indices.length < 2) continue
    const payloads = JSON.parse(key)
    const value = payloads.length === 1 ? payloads[0] : payloads.join('\n')
    const named = indices.filter((i) => info[i].sig.tokens.length)
    const missing = indices.filter((i) => !info[i].sig.tokens.length)
    const pairs = candidatePairs(named, info, n)
    let multiCluster = false
    for (const p of pairs) {
      const i = Math.floor(p / n)
      const j = p % n
      const a = info[i]
      const b = info[j]
      const rel = relate(a.sig, b.sig)
      if (!qrPairAllowed(rel, true)) {
        if (rel.level === 'different' || rel.level === 'maybe') multiCluster = true
        continue
      }
      addEdge(i, j, 'qr', value, 95, false, rel)
    }
    if (!named.length) {
      for (let k = 1; k < missing.length; k++) addEdge(missing[k - 1], missing[k], 'qr', value, 95, false, { level: 'unknown', kind: 'missing', counts: [0, 0] })
    } else if (!multiCluster && missing.length) {
      // Attach nameless scans only when every named card in the block agrees.
      const reps = named.filter((i, k) => named.findIndex((j) => info[j].sig.key === info[i].sig.key) === k)
      let ambiguous = false
      for (let x = 0; x < reps.length && !ambiguous; x++) {
        for (let y = x + 1; y < reps.length; y++) {
          const r = relate(info[reps[x]].sig, info[reps[y]].sig)
          if (r.level === 'different' || r.level === 'maybe') ambiguous = true
        }
      }
      if (!ambiguous) for (const m of missing) addEdge(m, reps[0], 'qr', value, 95, false, { level: 'unknown', kind: 'missing', counts: [0, 0] })
    }
  }

  // ---- conflict-aware union -------------------------------------------------
  // Process strongest evidence first. Before unioning two clusters, verify that
  // every cross-pair is allowed: no exclusion, no clearly different names, no
  // conflicting personal emails, and (for mailboxes/phones) no conflicting
  // titles or companies. This stops A-B, B-C chains from merging A and C when
  // their names or employers disagree.
  info.forEach((c) => {
    c.idKey = c.card.id === undefined || c.card.id === null ? null : String(c.card.id)
    c.conflictEmails = c.nonRoleEmails.filter((e) => !sharedEmails.has(e))
  })
  const parent = info.map((c) => c.index)
  const comps = info.map((c) => ({
    root: c.index,
    members: [c.index],
    ids: new Set(c.idKey === null ? [] : [c.idKey]),
    names: new Map(c.sig.tokens.length ? [[c.sig.key, c.sig]] : []),
    conflictEmails: new Set(c.conflictEmails),
    titles: new Map(c.title.tokens.length ? [[c.title.tokens.join('\u0001'), c.title]] : []),
    companies: new Map(c.companyTokens.length ? [[c.companyTokens.join('\u0001'), c.companyTokens]] : []),
  }))
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const accepted = []
  const excludedCross = (A, B) => {
    if (!excludeMap.size) return false
    const [small, big] = A.ids.size <= B.ids.size ? [A, B] : [B, A]
    for (const id of small.ids) {
      const ex = excludeMap.get(id)
      if (!ex) continue
      for (const other of ex) if (big.ids.has(other)) return true
    }
    return false
  }
  const tryMerge = (edge) => {
    const ra = find(edge.a)
    const rb = find(edge.b)
    if (ra === rb) return
    const A = comps[ra]
    const B = comps[rb]
    if (excludedCross(A, B)) return
    // Hard name conflicts across the whole merged cluster.
    for (const sa of A.names.values()) {
      for (const sb of B.names.values()) {
        if (relate(sa, sb).level === 'different') return
      }
    }
    // Conflicting personal emails: two people who each have a different
    // personal mailbox are not one contact. A truncated/OCR or cross-script
    // match on a private phone may bridge two personal addresses of one person.
    if (A.conflictEmails.size && B.conflictEmails.size) {
      let overlap = false
      for (const e of A.conflictEmails) if (B.conflictEmails.has(e)) overlap = true
      if (!overlap) {
        const bridging =
          edge.kind === 'phone' &&
          !edge.phoneShared &&
          !edge.missingName &&
          ['fuzzy', 'alias', 'prefix'].includes(edge.rel.kind)
        if (!bridging) return
      }
    }
    // Titles only guard phone / shared-mailbox links; the same personal email
    // still merges across a promotion or a job change.
    if (edge.kind === 'phone' || edge.kind === 'role-email') {
      for (const ta of A.titles.values()) {
        for (const tb of B.titles.values()) if (titleConflict(ta, tb)) return
      }
    }
    if (edge.kind === 'phone' && (edge.phoneShared || edge.missingName)) {
      for (const ca of A.companies.values()) {
        for (const cb of B.companies.values()) if (companyConflict(ca, cb)) return
      }
    }
    // Union by size so state updates stay near linear.
    const [keep, drop] = A.members.length >= B.members.length ? [A, B] : [B, A]
    parent[drop.root] = keep.root
    for (const i of drop.members) keep.members.push(i)
    for (const id of drop.ids) keep.ids.add(id)
    for (const [k, v] of drop.names) keep.names.set(k, v)
    for (const e of drop.conflictEmails) keep.conflictEmails.add(e)
    for (const [k, v] of drop.titles) keep.titles.set(k, v)
    for (const [k, v] of drop.companies) keep.companies.set(k, v)
    keep.root = keep.root // keep root index stable
    accepted.push(edge)
  }
  edges.sort((x, y) => y.score - x.score || x.a - y.a || x.b - y.b)
  for (const edge of edges) tryMerge(edge)

  // ---- rebuild groups with fields, evidence and reasons ---------------------
  const clusters = new Map()
  for (const c of info) {
    const root = find(c.index)
    let arr = clusters.get(root)
    if (!arr) clusters.set(root, (arr = []))
    arr.push(c.index)
  }
  const ordered = [...clusters.values()].sort((a, b) => Math.min(...a) - Math.min(...b))
  const edgeByPair = new Map()
  for (const edge of accepted) {
    const key = edge.a < edge.b ? edge.a * n + edge.b : edge.b * n + edge.a
    if (!edgeByPair.has(key)) edgeByPair.set(key, edge)
  }
  const idOf = (i) => (info[i].card.id === undefined ? null : info[i].card.id)
  const kindOrder = { email: 0, 'role-email': 1, phone: 2, qr: 3, name: 4 }
  return ordered.map((indices) => {
    const members = indices
      .map((i) => ({ ...info[i].card, fields: info[i].fields }))
      .sort((a, b) => (b.edited || b.time) - (a.edited || a.time))
    const fields = {}
    for (const k of Object.keys(labels)) {
      const values = members.map((c) => c.fields[k]).filter(Boolean)
      if (k === 'notes') fields[k] = unique(values)
      else if (['phone', 'email', 'website'].includes(k)) fields[k] = unique(values.flatMap(split))
      else fields[k] = values[0] || ''
    }
    // Evidence is derived from the members' own values plus the links that
    // actually merged the group, so it stays explainable and order-stable.
    const memberOrder = new Map(members.map((m, k) => [m.id, k]))
    const groupIndexSet = new Set(indices)
    const idsFor = (list) =>
      list
        .filter((i) => groupIndexSet.has(i))
        .sort((a, b) => (memberOrder.get(info[a].card.id) ?? 0) - (memberOrder.get(info[b].card.id) ?? 0))
        .map(idOf)
    const evidence = []
    const emailMap = new Map()
    for (const i of indices) for (const e of info[i].emails) (emailMap.get(e) || emailMap.set(e, []).get(e)).push(i)
    const emails = [...emailMap.keys()].sort((a, b) => (isRole(a) ? 1 : 0) - (isRole(b) ? 1 : 0) || a.localeCompare(b))
    for (const e of emails) {
      const arr = emailMap.get(e)
      if (arr.length < 2) continue
      if (isRole(e)) evidence.push({ kind: 'role-email', value: e, members: idsFor(arr), shared: true })
      else evidence.push({ kind: 'email', value: e, members: idsFor(arr), shared: sharedEmails.has(e) })
    }
    const phoneMap = new Map()
    for (const i of indices) for (const p of info[i].phones) (phoneMap.get(p) || phoneMap.set(p, []).get(p)).push(i)
    for (const p of [...phoneMap.keys()].sort()) {
      const arr = phoneMap.get(p)
      if (arr.length >= 2) evidence.push({ kind: 'phone', value: p, members: idsFor(arr), shared: sharedPhones.has(p) })
    }
    const qrMap = new Map()
    for (const i of indices) {
      if (!info[i].qrEligible) continue
      for (const payload of info[i].qrPayloads) (qrMap.get(payload) || qrMap.set(payload, []).get(payload)).push(i)
    }
    for (const payload of [...qrMap.keys()].sort()) {
      const arr = qrMap.get(payload)
      if (arr.length >= 2) evidence.push({ kind: 'qr', value: payload, members: idsFor(arr), shared: false })
    }
    // Name variants that the union relied on, one entry per merged link.
    const seenNames = new Set()
    for (const edge of accepted) {
      const inA = groupIndexSet.has(edge.a)
      const inB = groupIndexSet.has(edge.b)
      if (!(inA && inB)) continue
      const ca = info[edge.a]
      const cb = info[edge.b]
      if (!ca.rawName || !cb.rawName) continue
      if (edge.rel.level === 'different') continue
      if (clean(ca.rawName) === clean(cb.rawName)) continue
      const key = edge.a < edge.b ? `${edge.a}|${edge.b}` : `${edge.b}|${edge.a}`
      if (seenNames.has(key)) continue
      seenNames.add(key)
      evidence.push({
        kind: 'name',
        value: `${clean(ca.rawName)} / ${clean(cb.rawName)}`,
        members: [idOf(edge.a), idOf(edge.b)],
        shared: false,
        nameVariant: true,
      })
    }
    evidence.sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind])
    const reasonSet = []
    const pushReason = (key) => {
      if (!reasonSet.includes(key)) reasonSet.push(key)
    }
    for (const ev of evidence) {
      if (ev.kind === 'email') {
        pushReason('email')
        if (ev.shared) pushReason('shared-email')
      } else if (ev.kind === 'role-email') pushReason('role-email')
      else if (ev.kind === 'phone') {
        pushReason('phone')
        if (ev.shared) pushReason('shared-phone')
      } else if (ev.kind === 'qr') pushReason('qr')
      else if (ev.kind === 'name') pushReason('name-variant')
    }
    // Keep ID QR payloads in the source only, never in VCF notes or CRM exports.
    return {
      members,
      fields,
      qr: [...new Set(members.flatMap((c) => (c.identity ? [] : c.qr)))],
      evidence,
      reasons: reasonSet,
    }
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
