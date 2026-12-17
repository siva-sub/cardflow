import * as ort from './ort.wasm.min.mjs'
import { boxesFor, tensorFor } from './field-boxes.js'
import { extract, lineScores } from './contacts.js'
import { needsLayout, refine } from './visual-fields.js'

const classes = ['other', 'company', 'title', 'name', 'address', 'email', 'phone', 'website']
let detector

// This runs after orientation and OCR, never during viewfinder tracking. The small
// classifier and deterministic parser get the first pass and remain the fallback.
export async function detectFields(page, result, qr) {
  const { lines } = result
  const priors = lineScores(lines)
  const base = extract(lines, qr, undefined, priors)
  if (!needsLayout(lines, qr, base)) return
  detector ??= ort.InferenceSession.create(new URL('./fields.onnx', self.location.href).href, {
    executionProviders: ['wasm'],
  })
  const model = await detector
  // The OCR boxes refer to the straightened image, not the original camera orientation.
  const upright = result.image ? await createImageBitmap(result.image) : page
  try {
    const { scale, dx, dy, input } = tensorFor(upright, ort)
    const outputs = await model.run({ [model.inputNames[0]]: input })
    const boxes = boxesFor(outputs[model.outputNames[0]], scale, dx, dy).filter(
      (b) => b.score >= 0.25,
    )
    const { fields } = refine(lines, qr, base, priors, boxes)
    const { name, company, title } = fields
    return {
      fields: { name, company, title },
      regions: boxes.map(({ bbox: [x, y, w, h], category_id, score }) => ({
        x,
        y,
        w,
        h,
        field: classes[category_id],
        confidence: score,
      })),
    }
  } finally {
    if (upright !== page) upright.close()
  }
}
