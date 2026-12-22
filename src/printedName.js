// Prefer an explicit field label over the size of a line of print. A signature
// or a second script can be larger than the actual name on a labelled card.
const nameLabel =
  /^(?:full name|name|nama(?: penuh)?|姓名|氏名|お名前|성명|이름)\s*(?:[:：﹕–—-]\s*(.*))?$/iu
const idHeader =
  /^(?:(?:national |permanent resident )?(?:identity|identification) card|(?:nric|identity card|id card) (?:no|number))\b/i
const birth =
  /^(?:(?:date|place|country(?:\s*\/\s*place)?) of birth|birth ?date|d\.?o\.?b\.?)(?:$|[ :])/i
const biodata = /^(?:race|sex|gender|nationality|citizenship|ethnicity)(?:$|[ :])/i
const otherLabel =
  /^(?:name|company|job title|position|employer|signature|address|mobile|email|phone|telephone|expiry|date of issue|issued by|identity card|id card|card no|nric)\b/i
const plain = (text) => text.normalize('NFKC').trim().replace(/\s+/g, ' ')

function plausibleName(text) {
  return (
    !birth.test(text) &&
    !biodata.test(text) &&
    !otherLabel.test(text) &&
    /^\p{L}[\p{L}\p{M} .,'’()/·-]*$/u.test(text) &&
    (text.match(/\p{L}/gu)?.length || 0) >= 2
  )
}

function nearest(lines, index) {
  const label = lines[index]
  // Stored scans from before position-aware extraction have only reading order.
  if (!label.h || !label.w) return index + 1
  let best = -1,
    distance = Infinity
  for (const [i, line] of lines.entries()) {
    if (i === index) continue
    const dx = (line.x - label.x) / label.h
    const gap = (line.x - label.x - label.w) / label.h
    const dy = (line.y - label.y) / label.h
    // Measure in label heights, not pixels: uploads and camera captures differ in scale.
    const beside = Math.abs(dy) < 0.8 && gap >= -0.3 && gap < 12
    const below = dy >= 0.8 && dy <= 6 && Math.abs(dx) <= 2.5
    if (!beside && !below) continue
    const score = beside ? Math.max(0, gap) * 0.2 + Math.abs(dy) : dy + Math.abs(dx) * 0.3
    if (score < distance) {
      best = i
      distance = score
    }
  }
  return best
}

export function printedName(lines) {
  const text = lines.map((line) => plain(line.text))
  const label = text.findIndex((s) => nameLabel.test(s))
  const identity =
    text.some((s) => idHeader.test(s)) ||
    (text.some((s) => birth.test(s)) && text.some((s) => biodata.test(s)))
  if (label === -1) return { identity }
  const inline = text[label].match(nameLabel)[1]
  const index = inline ? label : nearest(lines, label)
  const value = inline || text[index]
  // Never skip past another field to find something that looks more like a name.
  if (!value || !plausibleName(value) || lines[index].confidence < 0.55) return { identity, label }
  return { identity, label, index, name: value }
}

export function storedName(raw) {
  return printedName(
    (raw || '')
      .split(/\r?\n/)
      .filter((s) => s.trim())
      .map((text) => ({ text })),
  )
}
