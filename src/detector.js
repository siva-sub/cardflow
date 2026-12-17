import { locate, overlaps, preferCode } from './regions.js'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'

prepareZXingModule({
  overrides: { locateFile: () => new URL('./zxing_reader.wasm', self.location.href).href },
})

// A standalone contact QR has no rectangular paper border, and can resemble a dense page.
// Also check for spurious rectangles inside a large code during paired capture.
async function contactQuads(image) {
  const codes = await readBarcodes(image, {
    formats: ['QRCode'],
    tryHarder: true,
    tryInvert: true,
    maxNumberOfSymbols: 12,
  })
  const found = []
  for (const { text, position: p } of codes) {
    if (!/^(BEGIN:VCARD\b|MECARD:)/i.test(text.trim())) continue
    const corners = [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft]
    const cx = corners.reduce((sum, q) => sum + q.x, 0) / 4,
      cy = corners.reduce((sum, q) => sum + q.y, 0) / 4
    const padded = corners.map(({ x, y }) => ({
      x: Math.max(0, Math.min(image.width - 1, cx + (x - cx) * 1.16)),
      y: Math.max(0, Math.min(image.height - 1, cy + (y - cy) * 1.16)),
    }))
    if (!found.some((q) => overlaps(q, padded))) found.push(padded)
  }
  return found
}

// One small transferred frame in flight; recognition has its own worker.
self.onmessage = async ({ data: { image, layout, codesOnly, single } }) => {
  let quads = codesOnly ? [] : locate(image, layout, true)
  if ((!quads.length || single) && !layout) {
    try {
      quads = preferCode(image, quads, await contactQuads(image))
    } catch {
      /* Paper detection still works without QR support. */
    }
  }
  self.postMessage(quads)
}
