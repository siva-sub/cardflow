// Tiny on-device front/back classifier for a captured card side.
// It uses 18 global visual statistics from a 64x40 thumbnail and runs before
// OCR. Once OCR is available, a second 13-feature text model refines the
// prediction when the side shows an identity or contact field; sides with no
// readable text keep the visual result. Both models are trained on verified
// real fronts and backs; no contact text is stored in the model.
import model from '../models/card-side.json' with { type: 'json' }
import { extract } from './contacts.js'

export const sideFeatures = (data, width, height, aspect) => {
  const W = 64,
    H = 40,
    n = W * H,
    lum = new Float32Array(n)
  let sumL = 0,
    sumS = 0,
    sumRG = 0,
    sumYB = 0
  // data is RGBA from the 64x40 thumbnail (drawn stretched to fill).
  for (let i = 0; i < n; i++) {
    const r = data[4 * i],
      g = data[4 * i + 1],
      b = data[4 * i + 2]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    lum[i] = l
    sumL += l
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b)
    sumS += mx ? (mx - mn) / mx : 0
    sumRG += r - g
    sumYB += 0.5 * (r + g) - b
  }
  const meanL = sumL / n,
    meanS = sumS / n
  let varL = 0
  for (let i = 0; i < n; i++) varL += (lum[i] - meanL) ** 2
  const stdL = Math.sqrt(varL / n)
  let edge = 0
  for (let y = 0; y < H - 1; y++)
    for (let x = 0; x < W - 1; x++) {
      const i = y * W + x
      edge += Math.abs(lum[i] - lum[i + 1]) + Math.abs(lum[i] - lum[i + W])
    }
  edge /= (W - 1) * (H - 1)
  const threshold = Math.max(40, meanL - 0.9 * stdL)
  const ink = (x0, x1, y0, y1) => {
    let count = 0,
      total = 0
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        total++
        if (lum[y * W + x] < threshold) count++
      }
    return count / Math.max(1, total)
  }
  const rowInk = [],
    colInk = []
  for (let y = 0; y < H; y++) rowInk.push(ink(0, W, y, y + 1))
  for (let x = 0; x < W; x++) colInk.push(ink(x, x + 1, 0, H))
  const variance = (values) => {
    const mean = values.reduce((a, v) => a + v, 0) / values.length
    return values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length
  }
  let dark = 0,
    bright = 0
  for (let i = 0; i < n; i++) {
    if (lum[i] < 90) dark++
    if (lum[i] > 200) bright++
  }
  return [
    meanL / 255,
    stdL / 128,
    meanS,
    Math.sqrt((sumRG / n) ** 2 + (sumYB / n) ** 2) / 128,
    edge / 64,
    ink(0, W, 0, H),
    dark / n,
    bright / n,
    variance(rowInk) * 20,
    variance(colInk) * 20,
    ink(0, W, 0, Math.floor(H / 3)),
    ink(0, W, Math.floor(H / 3), Math.floor((2 * H) / 3)),
    ink(0, W, Math.floor((2 * H) / 3), H),
    ink(0, Math.floor(W / 3), 0, H),
    ink(Math.floor(W / 3), Math.floor((2 * W) / 3), 0, H),
    ink(Math.floor((2 * W) / 3), W, 0, H),
    aspect,
    Math.min(1, width / 2400),
  ]
}

export const sideProbability = (features) => {
  let logit = model.b
  for (let i = 0; i < model.w.length; i++)
    logit += model.w[i] * ((features[i] - model.mean[i]) / model.sd[i])
  return 1 / (1 + Math.exp(-logit))
}

export function sideFromImage(imageData, width, height) {
  if (!imageData || !(width > 0) || !(height > 0)) return undefined
  // The training code resized the original crop to 64x40 with a high-quality
  // filter; do the same here, using the original aspect before stretching.
  const c = new OffscreenCanvas(64, 40)
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const source = new OffscreenCanvas(width, height)
  source.getContext('2d').putImageData(imageData, 0, 0)
  ctx.drawImage(source, 0, 0, 64, 40)
  const thumb = ctx.getImageData(0, 0, 64, 40).data
  const p = sideProbability(sideFeatures(thumb, width, height, width / height))
  return { side: p >= model.threshold ? 'front' : 'back', confidence: Math.round(Math.max(p, 1 - p) * 100) / 100 }
}

export function sideFromCanvas(canvas) {
  if (!canvas || !(canvas.width > 0) || !(canvas.height > 0)) return undefined
  const c = new OffscreenCanvas(64, 40)
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, 64, 40)
  const thumb = ctx.getImageData(0, 0, 64, 40).data
  const p = sideProbability(
    sideFeatures(thumb, canvas.width, canvas.height, canvas.width / canvas.height),
  )
  return {
    side: p >= model.threshold ? 'front' : 'back',
    confidence: Math.round(Math.max(p, 1 - p) * 100) / 100,
    features: sideFeatures(thumb, canvas.width, canvas.height, canvas.width / canvas.height),
  }
}

export const OCR_SIDE_FEATURES = [
  'name',
  'title',
  'company',
  'phone',
  'email',
  'website',
  'address',
  'qr',
  'qrContact',
  'qrLink',
  'lineCount',
  'cjk',
  'layoutRegions',
]

// Text features for the post-OCR side model. `printed` is extract(lines, no QR)
// so QR codes cannot invent fields; `qr` is the raw decoded code list.
export const ocrSideFeatures = ({ lines = [], qr = [], printed = {}, layoutRegions = 0 }) => {
  const flag = (v) => (v ? 1 : 0)
  const text = lines.map((l) => l.text || '').join(' ')
  return [
    flag(printed.name),
    flag(printed.title),
    flag(printed.company),
    flag(printed.phone),
    flag(printed.email),
    flag(printed.website),
    flag(printed.address),
    flag(qr.length),
    flag(qr.some((q) => /^(?:BEGIN:VCARD|MECARD:)/i.test(q))),
    flag(qr.some((q) => /^https?:\/\//i.test(q))),
    Math.min(1, lines.length / 12),
    flag(/[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)),
    Math.min(1, (layoutRegions || 0) / 6),
  ]
}

const ocrProbability = (features) => {
  const m = model.ocr
  let logit = m.b
  for (let i = 0; i < m.w.length; i++) logit += m.w[i] * ((features[i] - m.mean[i]) / m.sd[i])
  return 1 / (1 + Math.exp(-logit))
}

const sideFromProbability = (p) => ({
  side: p >= model.ocr.threshold ? 'front' : 'back',
  confidence: Math.round(Math.max(p, 1 - p) * 100) / 100,
})

// Post-OCR side prediction. Uses the OCR-only block, or the visual + OCR hybrid
// block when the bundled model is hybrid and visual features are supplied.
export function sideFromOcr(lines, qr = [], layoutRegions = 0, options = {}) {
  if (!model.ocr) return undefined
  let features = ocrSideFeatures({
    lines,
    qr,
    printed: options.printed ?? extract(lines, []),
    layoutRegions,
  })
  if (model.ocr.kind === 'hybrid') {
    if (!options.visualFeatures) return undefined
    features = [...options.visualFeatures, ...features]
  }
  const result = sideFromProbability(ocrProbability(features))
  return { ...result, features, source: 'ocr' }
}

const hasIdentityOrContact = (lines, qr, printed) =>
  !!(printed.name || printed.title || printed.company || printed.phone || printed.email || printed.website || printed.address || qr.length)

// Visual classification runs before OCR. Once OCR has read the side, refine the
// prediction only when identity/contact evidence exists; an empty or decoration
// only side keeps the visual answer.
export function refineSide(visual, lines = [], qr = [], layoutRegions = 0) {
  const options = {
    printed: extract(lines, []),
    visualFeatures: visual?.features,
  }
  const ocr = lines.length || qr.length ? sideFromOcr(lines, qr, layoutRegions, options) : undefined
  const visualOnly = visual
    ? { side: visual.side, confidence: visual.confidence, source: 'visual' }
    : undefined
  if (!ocr) return visualOnly
  if (!hasIdentityOrContact(lines, qr, options.printed)) return visualOnly ?? ocr
  return { side: ocr.side, confidence: ocr.confidence, source: 'ocr' }
}

export const sideModel = model
