// node tests/train-crop.js [--write|--check]. Exact comparisons require matching
// sharp/font versions (DejaVu Sans/Serif, Noto Sans and Liberation Sans).
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import shipped from '../models/crop-score.json' with { type: 'json' }
import { cropFeatures, cropProbability } from '../src/crop-score.js'
import { example, random } from './crop-training.js'

// Apply the same lighting distribution to true cards and hard negatives.
function castShadow({ width, height, data }, r) {
  const angle = r() * 2 * Math.PI
  const dx = Math.cos(angle),
    dy = Math.sin(angle)
  const span = Math.min(width, height),
    offset = (r() - 0.5) * span * 0.55
  const spread = span * (0.008 + 0.4 * r() ** 2),
    depth = 0.36 + 0.45 * r(),
    tint = (r() - 0.5) * 0.12
  const band = r() < 0.45 ? span * (0.16 + 0.55 * r()) : Infinity
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = (x - width * 0.5) * dx + (y - height * 0.5) * dy + offset
      const t = Math.max(0, Math.min(1, 0.5 + Math.min(u, band - u) / spread))
      const f = t * t * (3 - 2 * t)
      const k = 4 * (y * width + x)
      for (let c = 0; c < 3; c++)
        data[k + c] = Math.round(data[k + c] * (1 - f * (depth + (c - 1) * tint)))
    }
}

async function render(n, seed, validation = false) {
  const rng = random(seed ^ 842923)
  const samples = []
  for (let i = 0; i < n; i += 8) {
    const batch = await Promise.all(
      Array.from({ length: 8 }, (_, k) => example(i + k, seed, validation)),
    )
    for (const { image, q, target, kind, w } of batch) {
      samples.push({ x: cropFeatures(image, q), y: target, kind, w, shadow: false })
      castShadow(image, rng)
      samples.push({ x: cropFeatures(image, q), y: target, kind, w, shadow: true })
    }
  }
  return samples
}

// One small tanh layer, logistic cross entropy, L2 decay, seeded online SGD.
function fit(samples) {
  const r = random(271828)
  const average = (fn) => samples.reduce((s, { x }) => s + fn(x), 0) / samples.length
  const mean = samples[0].x.map((_, i) => average((x) => x[i]))
  const scale = mean.map((m, i) => 1 / Math.sqrt(average((x) => (x[i] - m) ** 2)))
  const data = samples.map(({ x, y }) => ({
    x: [...x.map((v, i) => Math.max(-4, Math.min(4, (v - mean[i]) * scale[i]))), 1],
    y,
  }))
  const init = (n) => Array.from({ length: n + 1 }, () => (r() - 0.5) * 0.6)
  const hidden = Array.from({ length: 10 }, () => init(mean.length)),
    output = init(hidden.length)
  const dot = (w, x) => w.reduce((s, v, j) => s + v * x[j], 0)
  for (let epoch = 0; epoch < 50; epoch++) {
    const rate = 0.012 * (1 - epoch / 52)
    const update = (w, x, error) => {
      for (let i = 0; i < w.length; i++) w[i] -= rate * (error * x[i] + 0.0003 * w[i])
    }
    for (let i = data.length - 1; i >= 0; i--) {
      const j = Math.floor(r() * (i + 1)),
        { x, y } = data[j]
      ;[data[i], data[j]] = [data[j], data[i]]
      const h = [...hidden.map((w) => Math.tanh(dot(w, x))), 1]
      const error = 1 / (1 + Math.exp(-dot(output, h))) - y
      hidden.forEach((w, k) => update(w, x, error * output[k] * (1 - h[k] ** 2)))
      update(output, h, error)
    }
  }
  return { mean, scale, hidden, output }
}

function report(name, samples, model, detailed = false) {
  const rows = samples.map((s) => ({ ...s, p: cropProbability(s.x, model) }))
  const pct = (rows, fn) => ((100 * rows.filter(fn).length) / rows.length).toFixed(1)
  const stats = (set, threshold) => ({
    n: set.length,
    accuracy: pct(set, (s) => s.p >= threshold === Boolean(s.y)),
    recall: pct(
      set.filter((s) => s.y),
      (s) => s.p >= threshold,
    ),
    falsePositiveRate: pct(
      set.filter((s) => !s.y),
      (s) => s.p >= threshold,
    ),
  })
  console.log(name, stats(rows, 0.5))
  if (!detailed) return
  for (const t of [0.1, 0.2, 0.35, 0.7]) console.log(`threshold ${t}`, stats(rows, t))
  console.log(
    'below 125 px',
    stats(
      rows.filter((s) => s.w < 125),
      0.5,
    ),
  )
  console.log('crop type, n, acceptance % at 0.2 and 0.5')
  for (const [kind, set] of Object.entries(Object.groupBy(rows, (s) => s.kind))) {
    console.log(
      kind,
      set.length,
      [0.2, 0.5].map((t) => pct(set, (s) => s.p >= t)),
    )
  }
}

const training = await render(8000, 51203)
const validation = await render(1600, 714025, true)
const json = JSON.stringify(fit(training), (_, v) =>
  typeof v === 'number' ? +v.toPrecision(5) : v,
)
const model = JSON.parse(json)
report('train', training, model)
for (const shadow of [false, true]) {
  const rows = validation.filter((s) => s.shadow === shadow)
  report(
    shadow ? 'validation with cast shadows' : 'validation without added shadows',
    rows,
    model,
    true,
  )
}
if (process.argv.includes('--check')) assert.deepEqual(model, shipped)
if (process.argv.includes('--write'))
  await writeFile(new URL('../models/crop-score.json', import.meta.url), json + '\n')
