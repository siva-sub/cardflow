import * as ort from './ort.wasm.min.mjs'
import { v6FallbackTargets, shouldReplaceV6 } from './ocr-fallback.js'

export { v6FallbackTargets, shouldReplaceV6 }

// Language is not inferred from phone country or a domain. Compare visible
// glyphs per detected line so English contact details can coexist with Hangul or Han.
const sessions = new Map()
async function load(key) {
  const base = new URL(key, self.location.href).href
  const rec = await ort.InferenceSession.create(base + '.onnx', {
    executionProviders: ['wasm'],
    logSeverityLevel: 3,
  })
  const alphabet = await (await fetch(base + '.json')).json()
  return { rec, alphabet }
}

function prepare(page, { x, y, w, h }) {
  // Indra estimates the ink extent, whereas Paddle expects a little whitespace.
  const padX = h * 0.22,
    padY = h * 0.14
  const width = Math.min(960, Math.max(24, Math.round(((w + 2 * padX) / (h + 2 * padY)) * 48)))
  const stride = Math.max(160, Math.ceil(width / 8) * 8)
  const ctx = new OffscreenCanvas(width, 48).getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, 48)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(page, x - padX, y - padY, w + 2 * padX, h + 2 * padY, 0, 0, width, 48)
  const rgba = ctx.getImageData(0, 0, width, 48).data
  const data = new Float32Array(3 * 48 * stride)
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x)
      for (let j = 0; j < 3; j++) data[(j * 48 + y) * stride + x] = rgba[i + 2 - j] / 127.5 - 1
    }
  return new ort.Tensor('float32', data, [1, 3, 48, stride])
}

// Start the common extra-script model during reader warm-up so the first
// Japanese or Chinese line does not pay the whole session start-up cost.
export function warmScripts(keys = ['ja']) {
  for (const key of keys) if (!sessions.has(key)) sessions.set(key, load(key))
  return Promise.all(keys.map((key) => sessions.get(key))).then(() => true)
}

async function infer(key, x) {
  if (!sessions.has(key)) sessions.set(key, load(key))
  const { rec, alphabet } = await sessions.get(key)
  const prob = (await rec.run({ x }))[rec.outputNames[0]]
  const size = prob.dims[2],
    data = prob.data
  if (size !== alphabet.length) throw new Error('Script alphabet mismatch')
  let text = '',
    score = 0,
    count = 0,
    prev = -1
  for (let i = 0; i < data.length; i += size) {
    let best = 0
    for (let c = 1; c < size; c++) if (data[i + c] > data[i + best]) best = c
    if (best && best !== prev) {
      text += alphabet[best]
      score += data[i + best]
      count++
    }
    prev = best
  }
  prob.dispose()
  return { text: text.trim(), confidence: score / Math.max(1, count) }
}

// Every script model is tried only on lines that can plausibly contain that
// script, then line evidence is pooled per card. A kana glyph is strong
// evidence for Japanese, so Han-only lines on the same card also use the
// Japanese model; Chinese and Korean cards keep their own recognizers.
const scripts = {
  zh: { glyph: /\p{Script=Han}/gu },
  ja: {
    glyph: /[\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/gu,
    kana: /[\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/gu,
  },
  ko: { glyph: /\p{Script=Hangul}/gu },
}
const countGlyphs = (text, pattern) => text.match(pattern)?.length || 0
const cjkGlyph = /[\p{Script=Han}\p{Script=Hangul}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u

// A line the Latin recognizer already read as ordinary ASCII text is very
// unlikely to be repaired by a CJK recognizer. Extra script models are the
// expensive part of auto mode (each runs a full inference per line), so clean
// Latin lines are kept unless the Latin read is genuinely shaky. Lines with
// any CJK glyph, symbols, digits or low confidence still get every script.
const isCleanLatin = (text) => {
  if (cjkGlyph.test(text)) return false
  if (!/^[A-Za-z][A-Za-z0-9 .,'&()/+:-]*$/.test(text)) return false
  const letters = (text.match(/[A-Za-z]/g) || []).length
  const visible = text.replace(/\s+/g, '').length
  return letters >= 3 && letters / Math.max(1, visible) >= 0.5
}
// Two or more ordinary alphabetic words ("Alex Hwang", "Chief Strategy &
// Finance Officer"). Garbled Latin misreads of CJK lines (digits, slashes,
// single tokens, one-letter fragments) do not qualify.
const naturalLatin = (text) => {
  if (cjkGlyph.test(text)) return false
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length < 2) return false
  if (!words.every((w) => /^[A-Za-z][A-Za-z'’.,&/-]*$/.test(w))) return false
  return words.filter((w) => /^[A-Za-z]{3,}[.,'’&-]*$/.test(w)).length >= 2
}
const asciiWords = (text) => (text.match(/[A-Za-z]{2,}/g) || []).length
const isAscii = (text) => !cjkGlyph.test(text) && /^[\x20-\x7e]+$/.test(text)

export async function multilingual(page, lines, mode = 'auto') {
  if (mode === 'latin') return lines
  // The first confident script line sets the card's preferred recognizer. A
  // mixed card still falls back per line when that recognizer rejects a line.
  let prefix = mode === 'auto' ? '' : mode
  // Budget extra-script work per card until a CJK line is actually found.
  // Suspicious lines (non-ASCII, lowest Latin confidence) are attempted first,
  // so a real CJK card reaches its script quickly while a pure Latin card does
  // not pay for the full ja+ko+zh sweep on every garbled line.
  let extraCalls = 0
  let cjkFound = lines.some((l) => cjkGlyph.test(l.text))
  const EXTRA_BUDGET = 6
  const suspiciousness = (l) => {
    const nonAscii = /[^\x20-\x7e]/.test(l.text) ? 0 : 1
    return nonAscii * 10 + (l.confidence ?? 0)
  }
  const ordered = mode === 'auto' ? [...lines].sort((a, b) => suspiciousness(a) - suspiciousness(b)) : lines
  const heights = lines.filter((l) => l.h > 0).map((l) => l.h).sort((a, b) => a - b)
  const medianH = heights[Math.floor(heights.length / 2)] || 0
  const order = (preferred) => {
    if (mode !== 'auto') return [mode]
    const list = preferred ? [preferred] : []
    for (const key of ['ja', 'ko', 'zh']) if (!list.includes(key)) list.push(key)
    return list
  }
  for (const line of ordered) {
    if (line.w / line.h < 1.1 || /\w+@\S+\.\w+|https?:|www\./i.test(line.text)) continue
    if (mode === 'auto') {
      if (line.confidence > 0.85 && /^[a-z][a-z .,'&-]{2,}$/i.test(line.text)) continue
      // Clean Latin lines with a reasonable Latin confidence do not need the
      // Japanese, Korean or Chinese recognizers. This is the common case for
      // English cards and removes several seconds per clean line.
      if (isCleanLatin(line.text) && line.confidence > 0.6 && naturalLatin(line.text)) continue
      // High-confidence ASCII lines with at least two words (including address
      // lines that start with "#" or digits) are already read correctly.
      if (
        line.confidence > 0.85 &&
        isAscii(line.text) &&
        asciiWords(line.text) >= 2 &&
        /^[A-Za-z0-9 .,'&()/+:#-]+$/.test(line.text)
      )
        continue
      // Skip lines that are already recognisable as phone/contact content.
      // A wide, tall numeric line can be a name the Latin model misread; keep
      // those so the Japanese model can recover the printed characters.
      const digits = (line.text.match(/\d/g) || []).length
      const letters = (line.text.match(/\p{L}/gu) || []).length
      const typed = /(?:^|\b)(?:tel|telephone|phone|mobile|mob|fax|call|whatsapp)\b/i.test(line.text)
      if (typed || (digits >= 7 && letters <= 4 && line.h < medianH * 1.3)) continue
    }
    // No CJK evidence on this card yet and the extra-script budget is spent:
    // keep the Latin result instead of sweeping every remaining line.
    if (mode === 'auto' && !cjkFound && extraCalls >= EXTRA_BUDGET) continue
    const input = prepare(page, line)
    let best
    for (const key of order(prefix)) {
      let candidate
      try {
        if (mode === 'auto' && !cjkFound) extraCalls++
        candidate = await infer(key, input)
      } catch {
        if (mode === 'auto') continue
        throw new Error('Additional script model unavailable')
      }
      const glyphs = countGlyphs(candidate.text, scripts[key].glyph)
      const kana = key === 'ja' ? countGlyphs(candidate.text, scripts[key].kana) : 0
      const floor = mode === 'auto' ? (key === 'ja' ? 0.62 : 0.7) : 0.46
      if (glyphs >= 2 && candidate.confidence > floor) {
        best = { ...candidate, kana, key }
        cjkFound = true
        break
      }
      // A clean Latin line that even the extra-script model reads back as
      // non-CJK text should not pay for the remaining scripts.
      if (
        mode === 'auto' &&
        isCleanLatin(line.text) &&
        naturalLatin(line.text) &&
        glyphs === 0 &&
        candidate.confidence > 0.7
      )
        break
    }
    if (!best) continue
    if (mode === 'auto' && !prefix) prefix = best.key === 'zh' ? 'ja' : best.key
    const { kana, key, ...result } = best
    Object.assign(line, result)
  }
  // When the detector supplied a nested glyph as well as its entire line,
  // avoid repeating that fragment in raw text.
  return lines.filter(
    (l) =>
      !lines.some(
        (p) =>
          p.w > l.w * 2 &&
          scriptsIn(p.text) &&
          l.x >= p.x - 3 &&
          l.x + l.w <= p.x + p.w + 3 &&
          Math.abs(l.y + l.h / 2 - p.y - p.h / 2) < p.h / 2,
      ),
  )
}
const scriptsIn = (text) => /[\p{Script=Han}\p{Script=Hangul}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u.test(text)

// PP-OCRv6 small rec fallback for uncertain lines. It is loaded lazily and
// only called for the lines selected by the pure policy in ocr-fallback.js.
// The page and boxes are the same ones multilingual() uses, so the crops,
// padding and RGB normalisation are identical (48px, 0.22h/0.14h, /127.5-1).
export async function lowConfidenceV6(page, lines) {
  const live = lines.filter((l) => l.text && l.text.length > 0)
  const { targets } = v6FallbackTargets(live)
  for (const i of targets) {
    const line = live[i]
    let candidate
    try {
      candidate = await infer('v6s', prepare(page, line))
    } catch (error) {
      // A missing or failed fallback model must never discard the first pass.
      console.warn('Low-confidence recognizer unavailable', error)
      break
    }
    if (shouldReplaceV6(line.confidence, candidate.confidence)) {
      line.text = candidate.text
      line.confidence = candidate.confidence
    }
  }
  return lines
}

// Full PP-OCRv6 pass over every non-Hangul line (Hangul stays with ko). Used
// only for suspicious cards as an alternate reading; the first pass is never
// modified here. The returned lines are copies and the pass stops at the time
// budget so a slow device cannot hold up the result.
export async function v6AllPass(page, lines, budgetMs = 9000) {
  const started = Date.now()
  const out = []
  let complete = true
  for (const line of lines) {
    const copy = { ...line }
    if (line.text && !/\p{Script=Hangul}/u.test(line.text)) {
      // A partial pass is worse than none: it mixes v6s lines with primary
      // lines and depends on device load. Stop and report incomplete instead.
      if (Date.now() - started > budgetMs) {
        complete = false
        break
      }
      let candidate
      try {
        candidate = await infer('v6s', prepare(page, line))
      } catch (error) {
        console.warn('Full fallback pass unavailable', error)
        complete = false
        break
      }
      if (Date.now() - started > budgetMs) {
        complete = false
        break
      }
      if (candidate.text) {
        copy.text = candidate.text
        copy.confidence = candidate.confidence
      }
    }
    out.push(copy)
  }
  out.complete = complete
  return out
}
