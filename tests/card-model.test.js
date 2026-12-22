// Model selection is pure; the ONNX runtime and decoder are exercised in the
// browser suites. These cases pin the still/live split and input-size overrides.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SCAN, resolveConfidence, resolveDecodeConfidence, resolveModel } from '../src/card-detect.js'

test('default configuration uses the still model for every scan', () => {
  assert.deepEqual(SCAN.modelFile, 'cards.onnx')
  assert.equal(SCAN.modelSide, 384)
  assert.equal(SCAN.liveModelFile, null)
  for (const live of [true, false]) {
    assert.deepEqual(resolveModel(live, {}, SCAN), { file: 'cards.onnx', side: 384 })
  }
  // Capture scans use the still model and only fall back to 512 when they find
  // nothing; the live fallback is the 512 export.
  assert.deepEqual(resolveModel(false, {}, SCAN, true), { file: 'cards.onnx', side: 384 })
  assert.equal(SCAN.captureFallbackModelFile, 'cards-512.onnx')
  assert.equal(SCAN.captureFallbackModelSide, 512)
  assert.equal(SCAN.liveFallbackModelFile, 'cards-512.onnx')
  assert.equal(SCAN.liveFallbackModelSide, 512)
})

test('live ticks can use a lighter model while stills and captures keep the still model', () => {
  const config = { ...SCAN, modelFile: 'cards-512.onnx', modelSide: 512, liveModelFile: 'cards-live320.onnx', liveModelSide: 320 }
  assert.deepEqual(resolveModel(true, {}, config), { file: 'cards-live320.onnx', side: 320 })
  // Upload, review and the capture-time full scan pass live=false.
  assert.deepEqual(resolveModel(false, {}, config), { file: 'cards-512.onnx', side: 512 })
})

test('a live file without a side inherits the still input size', () => {
  const config = { ...SCAN, modelFile: 'cards-512.onnx', modelSide: 512, liveModelFile: 'cards-live.onnx', liveModelSide: null }
  assert.deepEqual(resolveModel(true, {}, config), { file: 'cards-live.onnx', side: 512 })
})

test('config-echoed still side does not break a separate live model', () => {
  const options = { modelFile: 'cards-512.onnx', modelSide: 512, liveModelFile: 'cards-live320.onnx', liveModelSide: 320 }
  const config = { ...SCAN, ...options }
  assert.deepEqual(resolveModel(true, options, config), { file: 'cards-live320.onnx', side: 320 })
  assert.deepEqual(resolveModel(false, options, config), { file: 'cards-512.onnx', side: 512 })
})

test('explicit model options override the configured mode model', () => {
  const config = { ...SCAN, modelFile: 'cards-512.onnx', modelSide: 512, liveModelFile: 'cards-live320.onnx', liveModelSide: 320 }
  assert.deepEqual(resolveModel(true, { model: 'cards-s384.onnx', modelSide: 384 }, config), { file: 'cards-s384.onnx', side: 384 })
  assert.deepEqual(resolveModel(false, { modelSide: 320 }, config), { file: 'cards-512.onnx', side: 320 })
})

test('320, 384 and 512 input sizes resolve for a still model', () => {
  for (const side of [320, 384, 512]) {
    const config = { ...SCAN, modelFile: `cards-${side}.onnx`, modelSide: side }
    assert.deepEqual(resolveModel(false, {}, config), { file: `cards-${side}.onnx`, side })
  }
})

test('live ticks can use their own confidence while stills keep the still threshold', () => {
  assert.equal(resolveConfidence(true, {}, SCAN), 0.4)
  assert.equal(resolveConfidence(false, {}, SCAN), 0.35)
  const config = { ...SCAN, confidence: 0.5, liveConfidence: 0.35 }
  assert.equal(resolveConfidence(true, {}, config), 0.35)
  assert.equal(resolveConfidence(false, {}, config), 0.5)
  assert.equal(resolveConfidence(true, { confidence: 0.6 }, config), 0.6)
})

test('two-stage confidence decodes below the accept threshold and caps base at accept', () => {
  assert.equal(SCAN.decodeConfidence, 0.3)
  assert.equal(resolveDecodeConfidence(false, {}, SCAN), 0.3)
  const config = { ...SCAN, confidence: 0.4, decodeConfidence: 0.3, liveDecodeConfidence: 0.25, liveConfidence: 0.35 }
  assert.equal(resolveDecodeConfidence(false, {}, config), 0.3)
  assert.equal(resolveDecodeConfidence(true, {}, config), 0.25)
  assert.equal(resolveDecodeConfidence(false, { confidence: 0.2 }, config), 0.2)
  assert.equal(resolveDecodeConfidence(false, { confidence: 0.4 }, { ...config, decodeConfidence: 0.5 }), 0.4)
})

test('capture scans can use a stronger model than uploads without changing either', () => {
  const config = {
    ...SCAN,
    modelFile: 'cards.onnx',
    modelSide: 384,
    captureModelFile: 'cards-512.onnx',
    captureModelSide: 512,
    liveModelFile: 'cards-live320.onnx',
    liveModelSide: 320,
  }
  assert.deepEqual(resolveModel(false, {}, config), { file: 'cards.onnx', side: 384 })
  assert.deepEqual(resolveModel(false, {}, config, true), { file: 'cards-512.onnx', side: 512 })
  assert.deepEqual(resolveModel(true, {}, config), { file: 'cards-live320.onnx', side: 320 })
  assert.deepEqual(resolveModel(true, { model: 'cards-512.onnx', modelSide: 512 }, config), { file: 'cards-512.onnx', side: 512 })
  // A config echo of the capture fields does not leak into upload or live.
  const echoed = { ...config, captureModelFile: 'cards-512.onnx', captureModelSide: 512 }
  assert.deepEqual(resolveModel(false, echoed, echoed), { file: 'cards.onnx', side: 384 })
})
