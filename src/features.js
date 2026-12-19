// Language and shape features only. No tokens or contact identifiers are stored in the model.
export const role =
  /\b(manager|director|founder|co-?founder|officer|engineer|sales|executive|lead|ceo|cto|cmo|coo|cfo|vp|head|specialist|president|editor|consultant|lawyer|analyst|developer|architect|designer|partner|attorney|realtor|marketing|associate|professor|photographer|owner|accountant|principal|product|physician|advisor|strategist|scientist|broker)\b/i
export const organization =
  /\b(inc|llc|ltd|limited|llp|pte|plc|co|company|corp|corporation|technologies|tech|studio|designs?|systems|university|consulting|associates|solutions|group|agency|partners|ventures|bank|services|labs?|industries|enterprises|hospital|clinic|foundation)\b/i
export const address =
  /\b(?:road|rd|street|st|avenue|ave|building|floor|suite|drive|boulevard|blvd|plaza|lane|block|parkway|highway|p[.]?o[.]? box)\b/i
export function features(lines) {
  const maxH = Math.max(1, ...lines.map((l) => l.h))
  const maxW = Math.max(1, ...lines.map((l) => l.w))
  const top = Math.min(...lines.map((l) => l.y)),
    left = Math.min(...lines.map((l) => l.x))
  const pageH = Math.max(...lines.map((l) => l.y + l.h)) - top || 1
  const pageW = Math.max(...lines.map((l) => l.x + l.w)) - left || 1
  const contacts = lines.map((l) => l.text.toLowerCase().split('@')).filter((p) => p.length === 2)
  return lines.map(({ text, x, y, w, h }) => {
    const words = text.split(/\s+/),
      len = text.length || 1
    const digits = text.replace(/\D/g, '').length
    const alpha = text.replace(/[^\p{L}]/gu, '').length
    const personal = words.some(
      (word) => word.length > 2 && contacts.some((c) => c[0].includes(word.toLowerCase())),
    )
    const brand = contacts.some(
      (c) =>
        c[1].split('.')[0].length > 2 &&
        text.toLowerCase().replace(/\s/g, '').includes(c[1].split('.')[0]),
    )
    const below = lines.filter(
      (l) => l.y - y > h * 0.6 && l.y - y < h * 3 && Math.abs(l.x - x) < 2 * h,
    )
    return [
      (x - left) / pageW,
      (y - top) / pageH,
      h / maxH,
      w / maxW,
      h / pageH,
      w / pageW,
      Math.min(1, w / h / 18),
      Math.min(1, len / 35),
      Math.min(1, words.length / 6),
      words.length === 1,
      words.length === 2,
      digits / len,
      alpha / len,
      digits > 5,
      /^\+?\d/.test(text),
      text === text.toUpperCase(),
      words.filter((s) => /^\p{Lu}\p{Ll}+/u.test(s)).length / words.length,
      /@/.test(text),
      /\.[a-z]{2,}/i.test(text),
      /www|https?:/i.test(text),
      /,/.test(text),
      /[+:]/.test(text),
      /[()]/.test(text),
      /[|]/.test(text),
      role.test(text),
      organization.test(text),
      address.test(text),
      personal,
      brand,
      below.some((l) => role.test(l.text)),
      below.some((l) => l.h < h * 0.9),
      lines.some((l) => l.y < y && y - l.y < h * 3 && Math.abs(l.x - x) < 2 * h && l.h > h * 1.1),
    ].map(Number)
  })
}

export function predict(vector, weights) {
  const raw = weights.map((row) => vector.reduce((sum, val, i) => sum + row[i] * val, row.at(-1)))
  const max = Math.max(...raw)
  const exp = raw.map((val) => Math.exp(val - max))
  const total = exp.reduce((a, b) => a + b, 0)
  return exp.map((v) => v / total)
}

// Local context for damaged contact lines. These features describe punctuation,
// alignment and neighboring rows, not a particular name, domain or calling code.
export const mailLabel = /^(?:e(?:-?mail)?|mail)(?:[.:|\s]+|$)/i
export const phoneLabel =
  /^(?:m|t|p|f|mob(?:ile)?|tel(?:ephone)?|ph(?:one)?|cell|fax|office|direct|call|whatsapp)(?:[.:|\s]+|$|(?=\+))/i
export const webLabel = /^(?:w|web(?:site)?|url)[.:|\s]+/i
export const reference =
  /^(?:ref(?:erence)?|date|invoice|tax|gst|registration|meeting|zoom|licen[cs]e|order|employee|member)\b(?: id| no)?[.:#\s-]*\d|\b(?:19|20)\d\d[-/.]\d\d?[-/.]\d\d?\b/i
export function contactFeatures({ text, x, y, h }, lines) {
  const s = text.normalize('NFKC').trim()
  const digits = s.replace(/\D/g, '').length
  const neighbors = lines.filter(
    (l) =>
      l.h && Math.abs(l.x - x) < 2 * h && Math.abs(l.y - y) > 0.55 * h && Math.abs(l.y - y) < 3 * h,
  )
  return [
    phoneLabel.test(s),
    mailLabel.test(s),
    webLabel.test(s),
    reference.test(s),
    s.includes('@'),
    /[©®&]/.test(s),
    /https?:|www[.]/i.test(s),
    /[a-z0-9-]\s*\.\s*[a-z]{2,}/i.test(s),
    /[+»«†*]/.test(s),
    /\b\d{1,3}\s+\d{2,4}\b/.test(s),
    digits >= 7,
    digits / Math.max(1, s.length),
    Math.min(s.length / 30, 1),
    Math.min((s.match(/\s+/g) || []).length / 5, 1),
    /[,#]/.test(s),
    address.test(s),
    /\w@\w/.test(s),
    /[-_]/.test(s),
    neighbors.some((l) => /@|\w\.[a-z]{2,}/i.test(l.text)),
    neighbors.some((l) => l.text.replace(/\D/g, '').length >= 7),
  ].map(Number)
}
