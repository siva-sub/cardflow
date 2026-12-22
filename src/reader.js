// Indra Tiny v1, based on Datalab’s Apache-2.0 det_post and rec_preproc.
// Card-specific JS implementation: connected components, contrast-aware crops,
// width-bucketed CTC decoding. No page layout, table or language model.
import * as ort from './ort.wasm.min.mjs'
import { retryType, recoveredText } from './contact-lines.js'
import { upright } from './upright.js'
import { readingLight } from './lighting.js'
import { multilingual, warmScripts, lowConfidenceV6, v6AllPass } from './scripts.js'
import { extract } from './contacts.js'
import { needsAlternateOcr } from './field-ensemble.js'
import { detectFields } from './detect-fields.js'
import { sideFromCanvas, refineSide } from './card-side.js'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'

const local = (file) => new URL(file, self.location.href).href
ort.env.wasm.numThreads = 1 // No cross-origin isolation required on Pages.
ort.env.wasm.wasmPaths = local('./')
ort.env.logLevel = 'error'
prepareZXingModule({ overrides: { locateFile: () => local('zxing_reader.wasm') } })

let models
async function loadModels() {
  const session = (file) =>
    ort.InferenceSession.create(local(file), { executionProviders: ['wasm'] })
  const meta = await (await fetch(local('meta.json'))).json()
  const det = await session('det.onnx')
  const rec = await session('rec.onnx')
  const orient = await session('orient.onnx')
  return { det, rec, orient, chars: JSON.parse(meta.vocab).chars }
}

function lineBoxes({ data, dims }, scale) {
  const [, , h, w] = dims
  const area = h * w,
    stack = new Int32Array(area),
    boxes = []
  let count = 0
  // Mark visited logits in place; top and bottom distances are separate planes.
  function visit(index) {
    if (data[index] > 0) {
      stack[count++] = index
      data[index] = 0
    }
  }
  for (let i = 0; i < area; i++) {
    if (data[i] <= 0) continue
    visit(i)
    let left = w,
      right = 0,
      top = 0,
      bottom = 0,
      n = 0
    while (count) {
      const at = stack[--count],
        x = at % w,
        y = Math.floor(at / w) * 2 + 1
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top += y - data[area + at]
      bottom += y + data[2 * area + at]
      n++
      if (x) visit(at - 1)
      if (x < w - 1) visit(at + 1)
      if (at >= w) visit(at - w)
      if (at + w < area) visit(at + w)
    }
    const height = (bottom - top) / n
    if (n < 4 || height < 4 || (right - left) * 2 < height * 0.6) continue
    boxes.push({
      x: (left * 2 - 0.15 * height) / scale,
      y: top / n / scale,
      w: ((right - left) * 2 + 0.3 * height) / scale,
      h: height / scale,
    })
  }
  return boxes.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 60)
}

function ink(ctx, w, h, normalize = false) {
  const pixels = ctx.getImageData(0, 0, w, h).data
  const values = new Float32Array(w * h),
    histogram = new Uint32Array(256)
  for (let i = 0; i < values.length; i++) {
    const j = 4 * i
    const gray = (77 * pixels[j] + 150 * pixels[j + 1] + 29 * pixels[j + 2]) >> 8
    values[i] = gray
    if (!normalize || (i >= values.length / 3 && i < (2 * values.length) / 3)) histogram[gray]++
  }
  const percentile = (p) => {
    let remain = (values.length * p) / (normalize ? 3 : 1),
      k = 0
    while (k < 255 && (remain -= histogram[k]) > 0) k++
    return k
  }
  const lo = percentile(0.02),
    mid = percentile(0.5),
    hi = percentile(0.98)
  const reverse = hi - mid > 2 * (mid - lo) + 8
  const range = Math.max(55, hi - lo)
  for (let i = 0; i < values.length; i++) {
    const v = reverse ? values[i] - lo : hi - values[i]
    values[i] = Math.min(1, Math.max(0, v / range))
  }
  return values
}

function crop(page, box) {
  const { x, y, w, h } = box
  const x0 = Math.floor(x - 0.3 * h),
    y0 = Math.floor(y - 1.6 * h)
  const cw = Math.ceil(x + w + 0.3 * h) - x0,
    ch = Math.ceil(y + 2.6 * h) - y0
  // Tiny needs 3 bands of context; only the middle 32 pixels are read.
  const width = Math.max(8, Math.min(2048, Math.round((cw * 96) / ch)))
  const ctx = new OffscreenCanvas(width, 96).getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, 96)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(page, x0, y0, cw, ch, 0, 0, width, 96)
  return { box, width, ink: ink(ctx, width, 96, true) }
}

async function recognize(batch, { rec, chars }) {
  const stride = Math.max(32, Math.ceil(batch.at(-1).width / 8) * 8)
  const data = new Float32Array(batch.length * stride * 96)
  batch.forEach(({ width, ink }, i) => {
    for (let y = 0; y < 96; y++) {
      data.set(ink.subarray(y * width, (y + 1) * width), (i * 96 + y) * stride)
    }
  })
  const x = new ort.Tensor('float32', data, [batch.length, 1, 96, stride])
  const widths = new ort.Tensor(
    'int64',
    BigInt64Array.from(batch, (row) => BigInt(row.width)),
    [batch.length],
  )
  const { ids, lengths, logits } = await rec.run({ x, widths })
  return batch.map(({ box }, i) => {
    let confidence = 0,
      count = 0
    let previous = 0,
      text = ''
    for (let t = 0; t < Number(lengths.data[i]); t++) {
      const id = Number(ids.data[i * ids.dims[1] + t])
      if (id !== 0 && id !== previous) {
        text += chars[id - 1] ?? ''
        const n = logits.dims[2],
          start = (i * logits.dims[1] + t) * n
        const max = logits.data[start + id]
        let sum = 0
        for (let c = 0; c < n; c++) sum += Math.exp(logits.data[start + c] - max)
        confidence += 1 / sum
        count++
      }
      previous = id
    }
    return { ...box, text: text.trim(), confidence: confidence / Math.max(count, 1) }
  })
}

async function readText(original, engine, mode, opts = {}) {
  const { page, detector, reversed } = readingLight(original)
  // A card has much larger text relative to its width than a full page.
  const scale = 768 / Math.max(page.width, page.height)
  const w = Math.ceil((page.width * scale) / 32) * 32,
    h = Math.ceil((page.height * scale) / 32) * 32
  const ctx = new OffscreenCanvas(w, h).getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(detector, 0, 0, page.width * scale, page.height * scale)
  const x = new ort.Tensor('float32', ink(ctx, w, h), [1, 1, h, w])
  const output = await engine.det.run({ x })
  const boxes = lineBoxes(output[engine.det.outputNames[0]], scale)
  // Preserve the original contrast of large headings on dark stock.
  const headingHeight = 0.06 * Math.min(page.width, page.height)
  const crops = boxes
    .map((b) => crop(reversed && b.h > headingHeight ? original : page, b))
    .sort((a, b) => a.width - b.width)
  const lines = []
  // The recognizer pads every row to the widest in its batch. Don't run a
  // short name or title at the width of a long email address.
  for (let i = 0; i < crops.length;) {
    let end = i + 1
    while (end < crops.length && end - i < 6 && crops[end].width <= crops[i].width * 1.5) end++
    lines.push(...(await recognize(crops.slice(i, end), engine)))
    i = end
  }
  // Multi-view recovery is restricted to a few damaged contact rows. Keep
  // first-pass text intact for review, even when the field uses a better read.
  const uncertain = lines
    .map((line) => ({ line, type: retryType(line, lines) }))
    .filter((v) => v.type)
    .slice(0, 3)
  for (const { line, type } of uncertain) {
    const views = [
      [1.14, 0],
      [0.86, 0],
      [0.98, 0.08],
      [0.98, -0.08],
      [1.1, 0.02, 1.4],
    ]
      .map(([z, t, gamma]) => {
        const view = crop(page, {
          ...line,
          y: line.y + line.h * ((1 - z) / 2 + t),
          h: line.h * z,
        })
        if (gamma) view.ink = view.ink.map((v) => v ** gamma)
        return view
      })
      .sort((a, b) => a.width - b.width)
    try {
      const text = recoveredText(line, type, await recognize(views, engine), lines)
      if (text) line.contactText = text
    } catch {
      // A retry is optional. Keep all first-pass OCR on constrained devices.
      break
    }
  }
  // A missing language resource should not discard readable Latin or QR data.
  let result = lines
  try {
    result = await multilingual(page, lines, mode)
  } catch (error) {
    console.warn('Additional script recognition unavailable', error)
    engine.scriptFailed = true
  }
  // Auto mode only: try PP-OCRv6 small rec on uncertain non-Hangul lines. It
  // is lazy-loaded and keeps the first pass when no line improves enough.
  if (mode === 'auto') {
    try {
      result = await lowConfidenceV6(page, result)
    } catch (error) {
      console.warn('Low-confidence recognizer unavailable', error)
    }
  }
  // Suspicious cards get a full non-Hangul PP-OCRv6 reading as a separate
  // alternate. Normal cards pay only a pure-JS trigger check.
  let v6all
  if (mode === 'auto' && opts.alternates !== false) {
    try {
      const trigger = needsAlternateOcr(extract(result, []), result)
      // A short garbage name beside an email/website mismatch is recovered by
      // the negated pass's split-name join; skip the full v6s pass there to keep
      // the worst hard card near ~12 s (the 42-side eval keeps its exact fields).
      const negNameOnly =
        trigger.reasons.includes('name-short') && trigger.reasons.includes('email-website-mismatch')
      if (trigger.triggered && !negNameOnly) {
        const alt = await v6AllPass(page, result)
        if (alt?.complete) v6all = alt
      }
    } catch {
      /* optional alternate pass */
    }
  }
  const out = result.filter((l) => l.text).sort((a, b) => a.y - b.y || a.x - b.x)
  if (v6all)
    out.alternates = [
      { kind: 'v6s-all', lines: v6all.filter((l) => l.text).sort((a, b) => a.y - b.y || a.x - b.x) },
    ]
  return out
}

async function recognizePage(page, fixed, mode, opts = {}) {
  const engine = await (models ??= loadModels())
  const read = (input) => readText(input, engine, mode, opts)
  if (fixed) return { lines: await read(page) }
  const turn = async (input) => {
    const ctx = new OffscreenCanvas(768, 768).getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 768, 768)
    const s = 768 / Math.max(input.width, input.height)
    ctx.drawImage(input, 0, 0, Math.round(input.width * s), Math.round(input.height * s))
    const x = new ort.Tensor('float32', ink(ctx, 768, 768), [1, 1, 768, 768])
    return (await engine.orient.run({ x })).p.data
  }
  const { page: flat, lines, degrees } = await upright(page, turn, read)
  if (flat === page) return { lines }
  const image = await flat.convertToBlob({ type: 'image/jpeg', quality: 0.96 })
  const s = 190 / Math.max(flat.width, flat.height)
  const thumb = new OffscreenCanvas(
    Math.max(1, Math.round(flat.width * s)),
    Math.max(1, Math.round(flat.height * s)),
  )
  thumb.getContext('2d').drawImage(flat, 0, 0, thumb.width, thumb.height)
  const preview = await thumb.convertToBlob({ type: 'image/jpeg', quality: 0.78 })
  return { lines, degrees, image, thumb: new FileReaderSync().readAsDataURL(preview) }
}

self.onmessage = async ({ data }) => {
  if (data.warmup) {
    // No reply: the next message is a real scan and shares this promise.
    try {
      await (models ??= loadModels())
      // Best-effort: an older cache without the Japanese weights must not
      // break Latin OCR or the first real scan.
      warmScripts().catch(() => {})
    } catch {
      models = undefined // A capture can retry if the cache was still being installed.
    }
    return
  }
  try {
    const bitmap = await createImageBitmap(data.blob ?? data)
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    const image = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    let side
    try {
      side = sideFromCanvas(ctx.canvas)
    } catch {
      /* side classification is optional; OCR still runs */
    }
    bitmap.close()
    const [codes, text] = await Promise.allSettled([
      readBarcodes(image, {
        formats: ['QRCode'],
        tryHarder: true,
        tryInvert: true,
        maxNumberOfSymbols: 32,
      }),
      recognizePage(
        ctx.canvas,
        data.fixed || data instanceof Blob,
        data instanceof Blob ? 'latin' : data.mode,
        data.alternates === false ? { alternates: false } : undefined,
      ),
    ])
    const qr = [...new Set(codes.value?.map((c) => c.text).filter(Boolean) ?? [])]
    const partial = text.status === 'fulfilled' && (await models).scriptFailed
    const error = [
      codes.reason && 'QR',
      text.reason && 'OCR',
      partial && 'Additional script recognition',
    ]
      .filter(Boolean)
      .join(' and ')
    if (error) console.error(error, codes.reason, text.reason)
    // Suspicious cards: run a negated retry (and a 2x upscale when the first
    // pass is weak) in parallel, with a per-pass timeout and a small total
    // budget. Alternates are separate readings; the store merges them field by
    // field. Normal cards take none of these passes.
    const alternates = [...(text.value?.lines?.alternates ?? [])]
    const withTimeout = (promise, ms) =>
      Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Alternate OCR timeout')), ms)),
      ])
    let altBudget = 0
    if (
      text.status === 'fulfilled' &&
      data.mode === 'auto' &&
      data.alternates !== false &&
      !(data instanceof Blob) &&
      !data.fixed
    ) {
      try {
        const lines1 = text.value.lines
        const fields1 = extract(lines1, qr)
        const trigger1 = needsAlternateOcr(fields1, lines1)
        if (trigger1.triggered) {
          const t0 = Date.now()
          const base = ctx.canvas
          const jobs = []
          // A complete v6s-all already recovers clean glyphs for mismatch-only
          // cards; run the negated pass too only when the name itself is broken
          // or the address carries a stray symbol (or v6s-all was unavailable).
          const v6sReady = alternates.some((a) => a.kind === 'v6s-all')
          const negNeeded =
            !v6sReady ||
            trigger1.reasons.includes('name-trailing-cjk') ||
            trigger1.reasons.includes('name-short') ||
            trigger1.reasons.includes('address-at-sign')
          // Negated page: recovers light-on-dark / embossed and low-contrast text.
          if (negNeeded)
            jobs.push(
            (async () => {
              try {
                const neg = new OffscreenCanvas(base.width, base.height)
                const nctx = neg.getContext('2d')
                nctx.drawImage(base, 0, 0)
                nctx.globalCompositeOperation = 'difference'
                nctx.fillStyle = '#ffffff'
                nctx.fillRect(0, 0, neg.width, neg.height)
                const alt = await withTimeout(
                  recognizePage(neg, false, 'auto', { alternates: false }),
                  8000,
                )
                if (alt.lines?.length) alternates.push({ kind: 'neg', lines: alt.lines })
              } catch {
                /* optional alternate */
              }
            })(),
          )
          const confs = lines1.filter((l) => l.text).map((l) => l.confidence ?? 0)
          const mean = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0
          if (mean < 0.85 || !fields1.name || !fields1.company) {
            jobs.push(
              (async () => {
                try {
                  const up = new OffscreenCanvas(base.width * 2, base.height * 2)
                  const uctx = up.getContext('2d')
                  uctx.imageSmoothingEnabled = true
                  uctx.imageSmoothingQuality = 'high'
                  uctx.drawImage(base, 0, 0, up.width, up.height)
                  const alt = await withTimeout(
                    recognizePage(up, false, 'auto', { alternates: false }),
                    8000,
                  )
                  if (alt.lines?.length) alternates.push({ kind: 'up2', lines: alt.lines })
                } catch {
                  /* optional alternate */
                }
              })(),
            )
          }
          await Promise.all(jobs)
          altBudget = Date.now() - t0
        }
      } catch {
        /* triggers are best-effort; the primary read is unaffected */
      }
    }
    let layout
    if (data.blob && data.visual !== false && text.value?.lines.length > 1) {
      try {
        layout = await detectFields(ctx.canvas, text.value, qr)
      } catch {
        console.warn('Visual field detection unavailable. Keeping text-based fields.')
      }
    }
    // The visual side model runs before OCR. If OCR read identity or contact
    // evidence, refine the front/back decision with the text model; sparse or
    // decoration-only sides keep the visual result.
    let finalSide = side
    if (text.status === 'fulfilled') {
      try {
        finalSide =
          refineSide(side, text.value?.lines ?? [], qr, layout?.regions?.length ?? 0) ?? side
      } catch {
        /* keep the visual prediction */
      }
    }
    self.postMessage({
      lines: [],
      ...text.value,
      qr,
      error,
      layout,
      side: finalSide?.side,
      sideConfidence: finalSide?.confidence,
      sideSource: finalSide?.source,
      ...(alternates.length
        ? {
            alternates: alternates.map((a) => ({
              kind: a.kind,
              lines: [...a.lines]
                .sort((p, q) => (p.y ?? 0) - (q.y ?? 0) || (p.x ?? 0) - (q.x ?? 0))
                .map(({ text, x, y, w: width, h, confidence }) => ({
                  text,
                  x,
                  y,
                  w: width,
                  h,
                  confidence,
                })),
            })),
          }
        : {}),
    })
  } catch (error) {
    console.error(error)
    self.postMessage({ lines: [], qr: [], error: 'Image processing' })
  }
}
