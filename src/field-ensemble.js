// Suspicious-card detection and field-level merge for the alternate OCR pass.
// Pure helpers (no DOM/ONNX/contact extraction) so both the reader worker and
// node tests can use them.
//
// The primary OCR pass stays authoritative. A card is sent through alternate
// OCR (PP-OCRv6 all-lines, negated image, 2x upscale) only when its parsed
// fields show a concrete symptom: a garbled/mixed-script name, a title that
// starts with a non-role fragment, an email/website domain mismatch, an
// address with a stray "@" or a missing postcode, or a very short name.
// Merging then prefers an alternative only when the primary fails validation or
// the alternative has clearly stronger evidence.

import { parsePhoneNumberFromString } from 'libphonenumber-js/min'

const CJK = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/gu
const ANY_CJK = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u
const LEGAL_NAME = /\b(?:pte\.?\s*ltd|pty\.?\s*ltd|ltd|limited|llc|inc\.?|corp\.?|corporation|gmbh|plc|llp|co\.?,?\s*ltd)\b|株式会社|주식회사/i
const TITLE_ACRONYM = /^(?:ceo|cto|cfo|coo|cmo|vp|svp|evp|pm|gm|hr|it|ai|rd|qa|md|co|dr|mr|ms|mx|sdr|bdr|em|ap|uk|us)$/i
const POSTCODE = /(?:〒\s*\d{3}[-‑]\s?\d{4}|\b\d{6}\b|\b\d{5}(?:[-‑]\d{4})?\b|\b\d{3}[-‑]\d{4}\b|\(\s*\d{5}\s*\)|\b\d{4}-\d{3}\b)/
const STATE_POSTCODE = /\b(?:QLD|NSW|VIC|WA|SA|ACT|NT|TAS|CA|NY|TX|FL|IL|MA|NJ|PA|OH|GA|VA|NC|MI|AZ|CO|OR|ON|BC|AB)\s+\d{4,5}\b/

const clean = (v) => String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()
const domainOf = (email) => clean(email).split('@')[1]?.toLowerCase().replace(/^www\./, '') || ''
const hostOf = (site) =>
  clean(site)
    .split('\n')[0]
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .toLowerCase()
const baseDomain = (d) => d.split('.').slice(-2).join('.')
const lineTexts = (lines) => (lines || []).map((l) => clean(l.text)).filter(Boolean)

// Return {triggered, reasons}. Only concrete, testable symptoms fire.
export function needsAlternateOcr(fields = {}, lines = []) {
  const reasons = []
  const name = clean(fields.name)
  const title = clean(fields.title)
  const email = clean(fields.email)
  const website = clean(fields.website)
  const address = clean(fields.address)
  const phone = clean(fields.phone)
  const texts = lineTexts(lines)

  // Name: too short, trailing single CJK glyph (e.g. "Min Ho Park 与"), digits,
  // company-like, or a one-word Latin name equal to the company.
  if (
    name &&
    !ANY_CJK.test(name) &&
    (name.length <= 2 || (name.split(' ').length === 1 && name.length <= 3))
  )
    reasons.push('name-short')
  if (name && ANY_CJK.test(name) && /[A-Za-z]/.test(name)) {
    const cjk = (name.match(CJK) || []).length
    if (cjk <= 1) reasons.push('name-trailing-cjk')
  }
  if (name && /\d/.test(name)) reasons.push('name-digits')
  if (name && LEGAL_NAME.test(name)) reasons.push('name-company-like')
  if (name && fields.company && name.toLowerCase() === clean(fields.company).toLowerCase())
    reasons.push('name-is-company')
  if (name && name.split(' ').length > 5) reasons.push('name-long')

  // Title: first token is a short non-acronym fragment ("Aal", "Adl", "Al"),
  // or the title repeats the name.
  if (title) {
    const first = title.split(/[\s,;|]+/)[0].replace(/[^A-Za-z.&]/g, '')
    if (first && first.length <= 3 && !TITLE_ACRONYM.test(first)) reasons.push('title-fragment')
    if (name && name.split(' ').length >= 2 && title.toLowerCase().includes(name.toLowerCase()))
      reasons.push('title-has-name')
  }

  // Email/website domains disagree on root-domain websites and none of the
  // printed sites matches the email domain. A path/listing URL (e.g. a city
  // programme page) is not treated as a mismatch; cards often print a
  // government or venue page beside a short mailbox.
  if (email.includes('@') && website) {
    const ed = domainOf(email)
    const siteLines = String(fields.website || '')
      .split(/\s+/)
      .filter(Boolean)
    const hosts = siteLines.map(hostOf).filter(Boolean)
    const rootOnly = siteLines.every((line) => {
      const rest = line.replace(/^[a-z]+:\/\//i, '')
      return !rest.includes('/')
    })
    if (
      ed &&
      hosts.length &&
      rootOnly &&
      hosts.every((wh) => baseDomain(ed) !== baseDomain(wh) && !wh.includes(ed) && !ed.includes(wh))
    )
      reasons.push('email-website-mismatch')
  }

  // Address: stray "@" (e.g. "Nagoya Univ.@enture"); a Latin address with no
  // postcode while the OCR lines clearly carry one; or no parsed address while
  // the OCR lines contain a street line (e.g. "8F, 40, ...-ro, Nam-gu, Busan").
  if (address.includes('@')) reasons.push('address-at-sign')
  if (address && !ANY_CJK.test(address) && !POSTCODE.test(address) && !STATE_POSTCODE.test(address)) {
    const linePostcode = texts.some((t) => POSTCODE.test(t) || STATE_POSTCODE.test(t))
    if (linePostcode) reasons.push('address-postcode-missing')
  }
  if (!address) {
    const streetLine = texts.some(
      (t) =>
        /\b\d+[A-Za-z0-9 ,.'-]*?(?:-ro|-gil|street|road|avenue|ave|boulevard|blvd|lane|drive|way)\b/i.test(t) ||
        /\b\d+\s+[A-Za-z][A-Za-z .'-]+\b(?:street|road|avenue|boulevard|lane|drive|way|court|place)\b/i.test(t),
    )
    if (streetLine) reasons.push('address-missing-street')
  }

  // Phone oddities: raw reference identifiers (ABN/licence) or too many
  // numbers where one is not a phone-shaped value.
  if (/\b(?:abn|acn|uen|gst|lic(?:en[cs]e)?)\b/i.test(clean(fields.phone))) reasons.push('phone-reference')
  return { triggered: reasons.length > 0, reasons }
}

// Confidence of a field value from the OCR lines that carry it. Lines with the
// largest token overlap contribute; missing overlap falls back to the median.
export function fieldConfidence(value, lines = []) {
  const tokens = clean(value)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1)
  const live = (lines || []).filter((l) => clean(l.text))
  if (!live.length) return 0
  if (!tokens.length) return 0
  const scored = live
    .map((l) => {
      const lt = clean(l.text).toLowerCase()
      const hit = tokens.filter((t) => lt.includes(t)).length
      return { hit, conf: Number.isFinite(l.confidence) ? l.confidence : 0 }
    })
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.hit - a.hit)
  // The two lines with the most overlap carry the value; this covers joined
  // addresses ("13 North ..." + "Singapore 048826") without letting unrelated
  // high-confidence lines dilute the estimate.
  const use = scored.slice(0, 2)
  if (!use.length) return 0
  return use.reduce((a, x) => a + x.conf, 0) / use.length
}

const emailValid = (v) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(clean(v))
const hostValid = (v) => /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i.test(clean(v))
const addressValid = (v) => {
  const a = clean(v)
  if (!a || a.includes('@')) return false
  const letters = (a.match(/\p{L}/gu) || []).length
  return letters >= 3 && (/\d/.test(a) || /〒/.test(a))
}
const phoneDigits = (v) =>
  clean(v)
    .split(/\n+/)
    .map((s) => s.replace(/\D/g, ''))
    .filter((d) => d.length >= 7)

// Evidence for an email's local part against name/company/website.
const lcp = (a, b) => {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}
const emailEvidence = (email, fields) => {
  const local = clean(email).split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '') || ''
  if (!local) return 0
  const words = [fields.name, fields.company, hostOf(fields.website || '')]
    .map((v) => clean(v).toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\s+/).filter((w) => w.length >= 3))
    .flat()
  let score = 0
  for (const w of words) {
    if (local.includes(w) || w.includes(local)) score += 2
    // OCR often drops/adds one glyph in a local part ("interdidt" vs
    // "interdict"); a long shared prefix with the company/domain is evidence.
    const shared = lcp(local, w)
    if (shared >= 4) score += Math.floor(shared / 2)
  }
  const host = hostOf(fields.website || '').replace(/[^a-z0-9]/g, '')
  if (host && (host.includes(local) || local.includes(host))) score += 1
  return score
}
const siteEvidence = (site, fields) => {
  const host = hostOf(site)
  if (!host) return 0
  let score = 0
  const ed = domainOf(fields.email || '')
  if (ed && (host === ed || baseDomain(host) === baseDomain(ed))) score += 4
  const h = host.replace(/[^a-z0-9]/g, '')
  for (const w of clean(fields.company).toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 3))
    if (h.includes(w) || w.includes(h)) score += 1
  return score
}

// OCR reads the capital I in "AI" as lowercase l ("Al Market", "Advancing Al").
// Repair only in marketing/AI contexts, never for names such as "Al Smith".
export function repairAI(value) {
  const v = clean(value)
  if (!v) return v
  return v
    .replace(/\bAl\b(?=\s+(?:Market|Biz|Business|Solutions?|Research|Insights|Transformation|Platform|Tools?|for|is|will|can|to|in|and)\b)/g, 'AI')
    .replace(/\b(Advancing|Building|Powering|Scaling|Empowering) Al\b/g, '$1 AI')
}

const phoneList = (v) =>
  clean(v)
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
const phoneIsValid = (raw) => {
  const digits = String(raw).replace(/\D/g, '')
  if (digits.length < 7) return false
  try {
    const p = parsePhoneNumberFromString(raw.trim().startsWith('+') ? raw.trim() : `+${digits}`)
    return !!p && p.isValid()
  } catch {
    return false
  }
}

// Rename a garbled two-token OCR name: "Ale xJBugg" -> "Alex J Bugg".
// Only applies when the second token starts lowercase (never a normal name),
// so conventional camel-case names such as "McDonald" are untouched.
export function repairName(value) {
  const n = clean(value)
  if (!n) return n
  const parts = n.split(' ')
  if (parts.length === 2 && /^[a-z]/.test(parts[1]) && /[a-z]$/.test(parts[0])) {
    const joined = parts[0] + parts[1]
    return joined
      .replace(/([a-z])(?=[A-Z])/g, '$1 ')
      .replace(/([A-Z])(?=[A-Z][a-z])/g, '$1 ')
      .replace(/\s+/g, ' ')
      .trim()
  }
  return n
}

// Small helpers used by the merge. Kept here (not in contacts.js) so the
// alternate-pass policy stays self-contained and testable.

// Strip CJK script and separators, leaving the Latin part of a bilingual name.
export function latinPart(value) {
  return clean(value)
    .replace(CJK, ' ')
    .replace(/[（）()【】\[\]{}·|,;:/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// OCR splits a name across adjacent boxes ("Mira" + "nQHansen"). Recover the
// continuation only for a lowercase-start single token on the same row.
export function recoverAltName(lines = [], fieldName = '') {
  const fn = clean(fieldName)
  if (!fn) return ''
  const rows = (lines || [])
    .map((l) => ({ ...l, t: clean(l.text) }))
    .filter((l) => l.t)
  const target = rows.find((l) => l.t === fn)
  if (!target) return ''
  const th = target.h || 1
  const cy = (l) => (l.y || 0) + (l.h || 1) / 2
  for (const p of rows) {
    if (p === target || !/^[a-z][A-Za-z'’.-]{1,}$/.test(p.t)) continue
    const ph = p.h || 1
    const sameRow = Math.abs(cy(p) - cy(target)) <= 0.8 * Math.max(th, ph)
    const gap = target.x <= p.x ? p.x - (target.x + (target.w || 0)) : target.x - (p.x + (p.w || 0))
    if (sameRow && gap >= -0.5 * Math.max(th, ph) && gap <= 2.5 * Math.max(th, ph)) {
      const [a, b] = target.x <= p.x ? [target.t, p.t] : [p.t, target.t]
      return repairName(`${a} ${b}`)
    }
  }
  return ''
}

function editDistance1(a, b) {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  let j = 0
  let diff = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++
      j++
      continue
    }
    if (++diff > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else {
      i++
      j++
    }
  }
  if (i < a.length || j < b.length) diff++
  return diff <= 1
}

// OCR reads the I in the email domain as l (or vice versa): "global.ine.st"
// beside "mika@lne.st". When the website's registrable label is one glyph off
// the email domain, keep the website's subdomain/path but fix the domain.
export function repairWebsite(website, email) {
  const ed = domainOf(email)
  if (!ed) return clean(website)
  const edParts = ed.split('.')
  if (edParts.length < 2) return clean(website)
  return clean(website)
    .split(/\s+/)
    .map((site) => {
      const host = hostOf(site)
      if (!host) return site
      const hp = host.split('.')
      if (hp.length < edParts.length) return site
      const base = hp.slice(-edParts.length)
      const tail = hp.slice(0, hp.length - edParts.length)
      // Same TLD and one-glyph difference on the registrable label.
      if (base[base.length - 1] !== edParts[edParts.length - 1]) return site
      if (base[0] === edParts[0]) return site
      if (!editDistance1(base[0], edParts[0])) return site
      for (let i = 1; i < edParts.length - 1; i++) if (base[i] !== edParts[i]) return site
      const fixedHost = [...tail, ...edParts].join('.')
      return site.replace(host, fixedHost)
    })
    .join(' ')
}

const levenshtein = (a, b) => {
  if (a === b) return 0
  const m = a.length
  const n = b.length
  if (!m) return n
  if (!n) return m
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[n]
}

const noteKey = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const noteLabel = (s) => (clean(s).match(/^(?:ABN|ACN|UEN|GST|DEALER|ARMOURER|LICEN[CS]E|REG(?:ISTRATION)?)\b/i) || [''])[0].toUpperCase()

const ORG_WORD =
  /\b(?:hub|lab(?:orator(?:y|ies))?|research|institute|university|college|agency|authority|foundation|group|cent(?:er|re)|innovation|solutions?|systems?|technologies|company|studio|partners?|council|bureau|bank|ventures?|capital)\b/i

// A logo/symbol fragment or OCR garble of a logo (" >VEGA", "VEGAnnovation")
// is not a usable company heading. Real short names ("IBM", "M&G") are kept by
// the parser; this predicate only gates alternate-pass replacement and picks a
// clean organisation line when the primary really is a logo fragment.
export const logoish = (value) => {
  const t = clean(value)
  if (!t) return true
  // Logo rules are Latin-only; short CJK names/companies are legitimate.
  if (ANY_CJK.test(t)) return false
  const letters = (t.match(/\p{L}/gu) || []).length
  if (letters < 3) return true
  if (/^[^\p{L}\p{N}]/u.test(t) && (letters <= 3 || !/[a-z]/.test(t))) return true
  if (/[|•·>»«]/.test(t)) return true
  if (/^[A-Z0-9]{1,4}$/.test(t) && !/&/.test(t)) return true
  // "VEGAnnovation": several capitals glued to a lowercase tail in one token.
  if (!/\s/.test(t) && /[A-Z]{2,}[a-z]/.test(t) && t.length > 6) return true
  return false
}

// Conservative one-glyph email-domain repair.
// Fires only when all OCR readings agree on the domain, the local part matches
// the person's name, the email/website domains disagree, and a one-edit label
// candidate is jointly supported by the website brand and the company words
// (e.g. company "VEGA Innovation Hub" + website vega.org + OCR "tegaih.org" ->
// "vegaih.org" = "vega" + initials of "Innovation"/"Hub").
export function repairEmailDomain(email, fields = {}, rawEmails = []) {
  const mail = clean(email).toLowerCase()
  if (!emailValid(mail)) return clean(email)
  const at = mail.lastIndexOf('@')
  const local = mail.slice(0, at)
  const domain = mail.slice(at + 1)
  const parts = domain.split('.')
  if (parts.length < 2) return clean(email)
  const labelIndex = parts.length - 2
  const label = parts[labelIndex]
  if (label.length < 3) return clean(email)
  // Every reading that carries an email must agree on the OCR domain.
  const domains = [...new Set((rawEmails || []).map((e) => domainOf(e)).filter(Boolean))]
  if (!domains.length || !domains.every((d) => d === domain)) return clean(email)
  // The local part must be the person's name (prevents mailbox/site confusion).
  const nameTokens = clean(fields.name)
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4)
  const localFlat = local.replace(/[^a-z]/g, '')
  if (!nameTokens.length || !nameTokens.some((t) => localFlat.includes(t))) return clean(email)
  // Website evidence and a real mismatch are required.
  const siteHost = hostOf(fields.website || '')
  const siteParts = siteHost.split('.')
  if (siteParts.length < 2) return clean(email)
  const siteLabel = siteParts[siteParts.length - 2].toLowerCase()
  if (siteLabel.length < 2 || baseDomain(domain) === baseDomain(siteHost)) return clean(email)
  // Candidate labels come from the company's words and initials, not guesses:
  //   "vega" + initials of "innovation","hub" = "vegaih"; also the bare brand and
  //   the full acronym. A candidate must be one edit from the OCR label.
  const companyWords = clean(fields.company)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  const targets = new Set()
  if (siteLabel.length >= 3) targets.add(siteLabel)
  for (let i = 0; i < companyWords.length; i++) {
    const w = companyWords[i]
    if (w.length < 2) continue
    targets.add(w)
    const rest = companyWords.filter((_, j) => j !== i).map((x) => x[0]).join('')
    if (rest) targets.add(w + rest)
  }
  if (companyWords.length) targets.add(companyWords.map((w) => w[0]).join(''))
  const candidates = [...targets].filter(
    (t) => t && t !== label && t.length >= 3 && t.length <= label.length + 1 && editDistance1(t, label),
  )
  if (!candidates.length) return clean(email)
  const fixed = candidates.sort((a, b) => b.length - a.length)[0]
  const nextParts = [...parts]
  nextParts[labelIndex] = fixed
  return `${local}@${nextParts.join('.')}`
}

// Merge primary fields with alternate passes. Each alternate is
// {kind, lines, fields}; primaryLines are the first-pass lines. Returns
// {fields, notesAdded, used}. Conservative: company and notes stay primary
// unless an alternative is clearly better or adds a valid note.
export function mergeAlternateFields({ primary = {}, primaryLines = [], alternates = [] } = {}) {
  const out = { ...primary }
  const used = []
  // Alternate lines arrive in detector order; read them top-to-bottom so
  // addresses, names and notes join in reading order.
  const alts = alternates
    .filter((a) => a && a.fields)
    .map((a) => ({
      ...a,
      lines: [...(a.lines || [])].sort((x, y) => (x.y ?? 0) - (y.y ?? 0) || (x.x ?? 0) - (y.x ?? 0)),
    }))
  const pConf = (k) => fieldConfidence(primary[k], primaryLines)
  const pick = (k, better) => {
    let best = { value: out[k] || '', source: 'primary', conf: pConf(k), score: better.score(primary[k] || '', primary) }
    for (const alt of alts) {
      let v = alt.fields[k] || ''
      if (k === 'name') v = repairName(v)
      if (!v || v === best.value) continue
      const conf = fieldConfidence(v, alt.lines)
      // Evidence uses the fields merged so far (e.g. an email's local part is
      // judged against the company/website chosen above), plus the alternate's
      // own values for fields not merged yet.
      const ctx = { ...alt.fields, ...out, website: out.website || alt.fields.website }
      const score = better.score(v, ctx, alt.kind)
      const candidate = { value: v, source: alt.kind, conf, score }
      if (better.accept(best, candidate)) {
        best = { value: candidate.value, source: alt.kind, conf, score }
      }
    }
    if (best.source !== 'primary') {
      out[k] = best.value
      used.push(`${k}:${best.source}`)
    }
  }

  // Name: replace only when primary is invalid (short/single-word, trailing
  // single CJK glyph, legal heading, digits). Alternatives are tried as raw,
  // repaired, Latin part of a bilingual name, and adjacent-box continuation.
  const nameBad = (v) => {
    const n = clean(v)
    if (!n) return true
    if (/\d/.test(n) || LEGAL_NAME.test(n)) return true
    if (n.length <= 2 || (n.split(' ').length === 1 && n.length <= 3)) return true
    if (ANY_CJK.test(n) && /[A-Za-z]/.test(n) && (n.match(CJK) || []).length <= 1) return true
    return false
  }
  const nameScore = (v) => {
    const n = clean(v)
    if (!n || /\d/.test(n) || LEGAL_NAME.test(n) || ANY_CJK.test(n)) return 0
    if (!/^[A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,4}$/.test(n)) return 0
    const words = n.split(' ').length
    let sc = n.length >= 3 ? 2 : 0
    if (words >= 2 && words <= 4) sc += 4
    else if (words === 1 && n.length >= 4) sc += 1
    return sc
  }
  if (nameBad(primary.name)) {
    let bestN = null
    for (const alt of alts) {
      const raw = clean(alt.fields.name)
      const cands = []
      if (raw) {
        const r = repairName(raw)
        if (r) cands.push({ value: r, source: alt.kind })
        if (ANY_CJK.test(raw) && /[A-Za-z]/.test(raw)) {
          const lat = latinPart(repairName(raw))
          if (lat && lat !== r) cands.push({ value: lat, source: alt.kind })
        }
      }
      const rec = recoverAltName(alt.lines, raw)
      if (rec) cands.push({ value: rec, source: alt.kind })
      for (const c of cands) {
        const sc = nameScore(c.value)
        if (!sc) continue
        const conf = fieldConfidence(c.value, alt.lines)
        if (!bestN || sc > bestN.score || (sc === bestN.score && conf > bestN.conf + 0.01))
          bestN = { ...c, score: sc, conf }
      }
    }
    if (bestN) {
      out.name = bestN.value
      used.push(`name:${bestN.source}`)
    }
  } else if (out.name === primary.name) {
    out.name = repairName(out.name)
  }

  // Title: replace only when primary lacks a recognizable role or starts with a
  // short non-role fragment, and the alternative has a clean role phrase.
  pick('title', {
    score: (v) => {
      if (!v) return 0
      const first = v.split(/[\s,;|]+/)[0].replace(/[^A-Za-z.&]/g, '')
      const good = /(?:manager|director|engineer|founder|officer|president|ceo|cto|cfo|coo|cmo|svp|evp|vp|head|lead|architect|designer|developer|consultant|analyst|specialist|advisor|strategist|scientist|partner|principal|professor|resident|representative|coordinator|associate|assistant|executive|owner|chairman|gm|pm)/i.test(v)
      let s = good ? 3 : 0
      if (first && first.length > 3) s += 1
      if (v.split(' ').length <= 6) s += 1
      return s
    },
    accept: (best, cand) => {
      if (!best.value) return cand.score >= 4
      const primaryFirst = best.value.split(/[\s,;|]+/)[0].replace(/[^A-Za-z.&]/g, '')
      const primaryBad = primaryFirst && primaryFirst.length <= 3 && !TITLE_ACRONYM.test(primaryFirst)
      if (!primaryBad || cand.score < 4) return false
      if (cand.score > best.score) return true
      // Same role shape: take the alternative only when its source lines are
      // clearly more confident (e.g. "Example Iaboratory Manager" -> "Example Laboratory Manager").
      return cand.score === best.score && cand.conf > best.conf + 0.01
    },
  })

  // Email: primary if valid; alternative only when primary invalid or the
  // alternative has clearly stronger name/company/website evidence.
  pick('email', {
    score: (v, f) => (emailValid(v) ? 4 + emailEvidence(v, f) : 0),
    accept: (best, cand) => {
      if (!emailValid(cand.value)) return false
      if (!emailValid(best.value)) return true
      return cand.score >= best.score + 2
    },
  })

  // Website: primary if valid; alternative when primary invalid, or alt matches
  // the email domain while primary does not.
  pick('website', {
    score: (v, f) => (hostValid(v) ? 4 + siteEvidence(v, f) : 0),
    accept: (best, cand) => {
      if (!hostValid(cand.value)) return false
      if (!hostValid(best.value)) return true
      return cand.score >= best.score + 2
    },
  })

  // OCR often reads the I in the email domain as l. Fix a website whose
  // registrable label is one glyph off the email domain (e.g. global.ine.st
  // beside mika@lne.st -> global.lne.st); no other website is touched.
  if (out.website && out.email) out.website = repairWebsite(out.website, out.email)

  // Company: keep a clean primary; replace a logo fragment with a clean
  // organisation alternative. Keep the existing rules between legal headings
  // (confidence, suffix legalisation) and never let logos/divisions win.
  pick('company', {
    score: (v) =>
      (LEGAL_NAME.test(v) ? 6 : 0) +
      (ORG_WORD.test(v) ? 2 : 0) +
      (logoish(v) ? -6 : 0) +
      (v.split(' ').length <= 6 ? 1 : 0),
    accept: (best, cand) => {
      if (logoish(cand.value)) return false
      if (!best.value || logoish(best.value)) {
        // Primary is missing or only a logo garble: take a clean heading that
        // looks like an organisation (or the clearly most confident one).
        return cand.score >= 4 || cand.conf > best.conf + 0.05
      }
      const candLegal = LEGAL_NAME.test(cand.value)
      if (!candLegal) return false
      const bestLegal = LEGAL_NAME.test(best.value)
      if (!bestLegal) return false
      // A legal primary that already contains the alternative's words is more
      // complete ("MERIDIAN FREIGHT PTYLTD"); when the alternative only cleans
      // the legal suffix ("FREIGHT PTY LTD"), keep the primary's leading brand
      // words and take the cleaner suffix: "MERIDIAN FREIGHT PTY LTD".
      const pk = noteKey(best.value)
      const ck = noteKey(cand.value)
      if (pk && ck && pk !== ck && pk.includes(ck)) {
        if (!(cand.conf > best.conf + 0.005)) return false
        const pWords = best.value.split(/\s+/)
        let suffix = []
        for (let i = pWords.length - 1; i >= 0; i--) {
          suffix = [pWords[i], ...suffix]
          if (noteKey(suffix.join(' ')) === ck) break
        }
        if (noteKey(suffix.join(' ')) === ck && suffix.length < pWords.length) {
          cand.value = [...pWords.slice(0, pWords.length - suffix.length), cand.value].join(' ')
          return true
        }
        return false
      }
      return cand.conf > best.conf + 0.005 && cand.score >= best.score
    },
  })

  // OCR email-domain repair runs after the website/company choices so it can
  // use the repaired website and clean company; it only fires when every
  // reading agrees and the evidence above is strong (e.g. tegaih.org ->
  // vegaih.org for VEGA Innovation Hub + vega.org).
  const rawEmails = [primary.email, ...alts.map((a) => a.fields.email)].filter((v) => emailValid(v))
  if (out.email) {
    const fixed = repairEmailDomain(
      out.email,
      {
        name: out.name || primary.name,
        company: out.company || primary.company,
        website: out.website || primary.website,
      },
      rawEmails,
    )
    if (fixed !== out.email) {
      out.email = fixed
      used.push('email:domain-repair')
    }
  }

  // Address: choose the valid alternative with stronger evidence (postcode,
  // line confidence); replace invalid or incomplete primary.
  pick('address', {
    score: (v, f, kind) => {
      if (!addressValid(v)) return 0
      let s = 4
      if (POSTCODE.test(v) || STATE_POSTCODE.test(v)) s += 3
      if (/[A-Z]{2,3}\s+\d{4,5}|〒\s*\d{3}|\b\d{5}\b/.test(v)) s += 1
      if (/\b(?:P\.?O\.?|Box)\b/i.test(v)) s += 1
      return s
    },
    accept: (best, cand) => {
      if (!addressValid(cand.value)) return false
      if (!addressValid(best.value)) return true
      const pPost = POSTCODE.test(best.value) || STATE_POSTCODE.test(best.value) ? 1 : 0
      const cPost = POSTCODE.test(cand.value) || STATE_POSTCODE.test(cand.value) ? 1 : 0
      if (cPost > pPost) return true
      if (cPost < pPost) return false
      // Both carry a postcode: never let a shorter alternate drop printed
      // building/organisation/suite lines that the primary already joined.
      const wordCount = (v) => clean(v).split(/\s+/).filter(Boolean).length
      if (wordCount(cand.value) < wordCount(best.value) - 2) return false
      if (cand.score > best.score) return cand.conf >= best.conf - 0.02
      if (cand.score === best.score) {
        // v6s-all reads clean glyphs better than an inverted image when both
        // give a complete address; otherwise the more confident source wins.
        if (cand.source === 'v6s-all' && best.source === 'neg' && cand.conf >= best.conf - 0.015)
          return true
        if (best.source === 'v6s-all' && cand.source === 'neg' && cand.conf <= best.conf + 0.015)
          return false
        return cand.conf > best.conf + 0.005
      }
      return false
    },
  })

  // Phone: keep a valid primary set. Replace only when primary is empty or has
  // no valid international number while the alternative does (e.g. an OCR
  // digit substitution such as "422.10.9999.8736" vs "+82 10 9999 8736").
  pick('phone', {
    score: (v) => {
      const list = phoneList(v)
      return list.filter(phoneIsValid).length * 4 + list.length
    },
    accept: (best, cand) => {
      const p = phoneList(best.value)
      const c = phoneList(cand.value)
      if (!c.length || !c.some(phoneIsValid)) return false
      if (!p.length) return true
      return !p.some(phoneIsValid)
    },
  })

  // Notes: union, keeping primary order and appending valid new lines. A CJK
  // alternate-script name (e.g. "Min Ho Park 박민호") contributes its script part.
  const primaryNotes = String(primary.notes || '')
    .split(/\n+/)
    .map((n) => repairAI(clean(n)))
    .filter(Boolean)
  const noteKeys = new Set(primaryNotes.map(noteKey))
  const fieldText = Object.values(out)
    .concat([primary.name, primary.company, primary.title])
    .map(noteKey)
    .filter(Boolean)
  const companyKey = noteKey(out.company || primary.company || '')
  const primaryLabels = new Set(primaryNotes.map(noteLabel).filter(Boolean))
  const isCompanyEcho = (k) => k.length >= 5 && companyKey && companyKey.includes(k) && k !== companyKey
  const nearExisting = (v) => {
    const k = noteKey(v)
    if (!k) return false
    return primaryNotes.some((n) => {
      const a = noteKey(n)
      if (!a || a === k) return true
      if (Math.min(a.length, k.length) < 8) return false
      return Math.abs(a.length - k.length) <= 3 && levenshtein(a, k) <= Math.max(1, Math.floor(0.12 * Math.max(a.length, k.length)))
    })
  }
  const addNote = (n, fromAlt = false) => {
    const v = clean(n)
    if (!v || v.length < 2 || v.length > 140) return
    // Alternate passes mostly repeat the primary notes; only let one in when
    // it is a reference/certification/registered-mark/licence line, carries CJK
    // script, or is a full phrase. Short OCR fragments from another reading
    // ("Uniy. enture", "PARTNER ARTUP") would only add noise.
    if (fromAlt) {
      const worthy =
        /^(?:FAX|ABN|ACN|UEN|GST|DEALER|ARMOURER|LICEN[CS]E|REG(?:ISTRATION)?|DIRECT|TEL|MOBILE|M|T|D|F)\b/i.test(v) ||
        /[®™©]/.test(v) ||
        ANY_CJK.test(v) ||
        /(?:Ph\.?\s?D|M\.?\s?D|MBBS|MPH|MBA|CPA|CFA|B\.?Sc|M\.?Sc)/i.test(v) ||
        v.split(/\s+/).length >= 4
      if (!worthy) return
    }
    const k = noteKey(v)
    if (!k) return
    const existing = primaryNotes.findIndex((x) => noteKey(x) === k)
    if (existing >= 0) {
      // Prefer the richer printed form (e.g. "Communicator®" over "Communicator").
      if (v !== primaryNotes[existing] && /[®™©]/.test(v) && !/[®™©]/.test(primaryNotes[existing]))
        primaryNotes[existing] = v
      return
    }
    if (noteKeys.has(k)) return
    // Two OCR variants of the same reference/licence line: keep the primary.
    const lab = noteLabel(v)
    if (lab && primaryLabels.has(lab)) return
    // A logo echo of the company is not a note ("Example Works" beside
    // "Example Works Co., Ltd.") and neither is a near-duplicate spelling.
    if (isCompanyEcho(k)) return
    if (nearExisting(v)) return
    if (fieldText.some((f) => f && (f === k || f.includes(k) || (k.length > 4 && k.includes(f))))) return
    noteKeys.add(k)
    primaryNotes.push(v)
  }
  for (const alt of alts) {
    // Script part of a mixed-script alternate name is a name note.
    const an = clean(alt.fields.name)
    if (an && ANY_CJK.test(an) && /[A-Za-z]/.test(an)) {
      const scriptPart = an
        .replace(/[A-Za-z0-9().,'&·|\/\\-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (scriptPart) addNote(scriptPart)
    }
    for (const n of String(alt.fields.notes || '').split(/\n+/)) addNote(repairAI(n), true)
  }
  if (out.title && out.title === primary.title) out.title = repairAI(out.title)
  // Drop primary logo echoes of the company (e.g. "Example Works" beside
  // "Example Works Co., Ltd."); keep real divisions and certifications.
  const finalNotes = primaryNotes.filter((n) => !isCompanyEcho(noteKey(n)))
  const mergedNotes = finalNotes.slice(0, 8).join('\n')
  if (mergedNotes && mergedNotes !== primary.notes) {
    out.notes = mergedNotes
    if (mergedNotes !== primary.notes) used.push('notes')
  }
  return { fields: out, used }
}
