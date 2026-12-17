import * as ort from './ort.wasm.min.mjs'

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

const scripts = { zh: /\p{Script=Han}/gu, ko: /\p{Script=Hangul}/gu }
export async function multilingual(page, lines, mode = 'auto') {
  if (mode === 'latin') return lines
  for (const line of lines) {
    if (line.w / line.h < 1.1 || /\w+@\S+\.\w+|(?:\d[ .()+-]*){7}|https?:|www\./i.test(line.text))
      continue
    if (mode === 'auto' && line.confidence > 0.85 && /^[a-z][a-z .,'&-]{2,}$/i.test(line.text)) continue
    const input = prepare(page, line)
    let best
    for (const key of mode === 'auto' ? ['zh', 'ko'] : [mode]) {
      const candidate = await infer(key, input)
      const n = candidate.text.match(scripts[key])?.length || 0
      if (
        n >= 2 &&
        candidate.confidence > (mode === 'auto' ? 0.7 : 0.46) &&
        (!best || candidate.confidence > best.confidence)
      )
        best = candidate
      if (best?.confidence > 0.97) break
    }
    if (best) Object.assign(line, best)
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
const scriptsIn = (text) => /[\p{Script=Han}\p{Script=Hangul}]/u.test(text)
