import test from 'node:test'
import assert from 'node:assert/strict'
import { sideFeatures, sideProbability, sideModel, ocrSideFeatures, sideFromOcr, refineSide } from '../src/card-side.js'

const fill = (r, g, b) => {
  const data = new Uint8ClampedArray(64 * 40 * 4)
  for (let i = 0; i < 64 * 40; i++) {
    data[4 * i] = r
    data[4 * i + 1] = g
    data[4 * i + 2] = b
    data[4 * i + 3] = 255
  }
  return data
}

test('side features match the documented 64x40 luminance and ink formulas', () => {
  const grey = sideFeatures(fill(128, 128, 128), 1600, 1000, 1.6)
  assert.equal(grey.length, 18)
  assert.ok(Math.abs(grey[0] - 128 / 255) < 1e-6, 'mean luminance')
  assert.ok(grey[1] < 1e-9, 'uniform image has no luminance deviation')
  assert.equal(grey[2], 0, 'uniform image has no saturation')
  assert.ok(grey[4] < 1e-9, 'uniform image has no edges')
  assert.equal(grey[5], 0, '128 is not ink at the 40 threshold')
  assert.equal(grey[6], 0, '128 is not dark')
  assert.equal(grey[7], 0, '128 is not bright')
  assert.equal(grey[16], 1.6, 'aspect comes from the original crop')
  assert.equal(grey[17], 1600 / 2400, 'longSideK is clipped at 1')
  const black = sideFeatures(fill(0, 0, 0), 1200, 800, 1.5)
  assert.equal(black[5], 1, 'black pixels are ink')
  assert.equal(black[6], 1, 'black pixels are dark')
  assert.equal(black[14], 1, 'the whole centre third is ink')
  const white = sideFeatures(fill(255, 255, 255), 1200, 800, 1.5)
  assert.equal(white[7], 1, 'white pixels are bright')
  assert.equal(white[5], 0, 'white pixels are not ink')
})

test('side classifier weights are small, finite and bounded', () => {
  assert.deepEqual(sideModel.classes, ['back', 'front'])
  assert.equal(sideModel.w.length, 18)
  assert.equal(sideModel.mean.length, 18)
  assert.equal(sideModel.sd.length, 18)
  for (const value of [...sideModel.w, ...sideModel.mean, ...sideModel.sd, sideModel.b]) {
    assert.ok(Number.isFinite(value), 'model value must be finite')
    assert.ok(Math.abs(value) < 10, 'model values stay small')
  }
  for (const r of [0, 128, 255]) {
    const p = sideProbability(sideFeatures(fill(r, r, r), 1500, 900, 1.67))
    assert.ok(p >= 0 && p <= 1, `probability in range, got ${p}`)
  }
})

test('OCR side features encode identity, contact, QR and script evidence', () => {
  const printed = { name: 'Alex Lee', title: 'Sales Director', email: 'alex@example.com' }
  const f = ocrSideFeatures({
    lines: [{ text: 'Alex Lee' }, { text: 'Sales Director' }, { text: 'alex@example.com' }, { text: 'T +1 415 555 0127' }],
    qr: ['BEGIN:VCARD\nFN:Alex Lee\nEND:VCARD'],
    printed,
    layoutRegions: 3,
  })
  assert.equal(f.length, 13)
  assert.deepEqual(f.slice(0, 7), [1, 1, 0, 0, 1, 0, 0])
  assert.equal(f[7], 1, 'QR present')
  assert.equal(f[8], 1, 'vCard QR')
  assert.equal(f[9], 0, 'no link QR')
  assert.ok(Math.abs(f[10] - 4 / 12) < 1e-9)
  assert.equal(f[11], 0, 'Latin only')
  assert.ok(Math.abs(f[12] - 3 / 6) < 1e-9)
  const cjk = ocrSideFeatures({ lines: [{ text: '山田 太郎' }, { text: '株式会社未来研究所' }], qr: [], printed: {} })
  assert.equal(cjk[11], 1, 'CJK evidence')
  assert.equal(cjk[8], 0, 'no QR')
})

test('post-OCR side model refines visual predictions only with text evidence', () => {
  const visual = { side: 'back', confidence: 0.9, features: Array(18).fill(0) }
  // No OCR and no QR: the visual prediction is kept unchanged.
  assert.deepEqual(refineSide(visual, [], []), { side: 'back', confidence: 0.9, source: 'visual' })
  assert.equal(refineSide(undefined, [], []), undefined)
  // Identity text produces an OCR-stage prediction.
  const identity = [{ text: 'Alex Lee' }, { text: 'Sales Director' }, { text: 'alex@example.com' }]
  const refined = refineSide(visual, identity, [], 2)
  assert.equal(refined.source, 'ocr')
  assert.ok(['front', 'back'].includes(refined.side))
  assert.ok(refined.confidence >= 0.5 && refined.confidence <= 1)
  // A QR-only side with no OCR lines still refines from the QR evidence.
  const qr = sideFromOcr([], ['https://example.com'], 0)
  assert.equal(qr.source, 'ocr')
  assert.ok(qr.features[7] === 1 && qr.features[9] === 1)
  // The bundled OCR block matches the 13 documented feature names.
  assert.equal(sideModel.ocr.kind, 'ocr-only')
  assert.equal(sideModel.ocr.features.length, 13)
  assert.equal(sideModel.ocr.w.length, 13)
  for (const v of [...sideModel.ocr.w, ...sideModel.ocr.mean, ...sideModel.ocr.sd, sideModel.ocr.b])
    assert.ok(Number.isFinite(v) && Math.abs(v) < 10)
})
