// Dedicated to a single photo. The caller terminates this worker once it has the labels,
// freeing the WASM heap before enqueuing any OCR jobs.
import * as ort from './ort.wasm.min.mjs'
import { tensorFor } from './field-boxes.js'
import { decodeCardMasks } from './card-masks.js'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = new URL('./', self.location.href).href
ort.env.logLevel = 'error'
self.onmessage = async ({ data: source }) => {
  try {
    const { width, height } = source
    const { input, ...meta } = tensorFor(source, ort)
    source.close()
    const session = await ort.InferenceSession.create(
      new URL('cards.onnx', self.location.href).href,
      {
        executionProviders: ['wasm'],
      },
    )
    const outputs = await session.run({ [session.inputNames[0]]: input })
    const mask = decodeCardMasks(Object.values(outputs), { ...meta, width, height })
    self.postMessage(mask, [mask.labels.buffer])
  } catch {
    self.postMessage(null)
  }
}
