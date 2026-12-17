import { extract, lineScores } from '../src/contacts.js'
import { baseline, classes, readJson, root, splitData } from './field-data.js'
import { needsLayout, prediction, refine } from '../src/visual-fields.js'

function fields(row, boxes, classify, mode) {
  const prior = classify(row.lines)
  let parsed,
    probs,
    used = false
  if (mode === 'guarded') {
    const base = extract(row.lines, row.qr, undefined, prior)
    used = needsLayout(row.lines, row.qr, base)
    if (used) {
      const refined = refine(row.lines, row.qr, base, prior, boxes)
      parsed = refined.fields
      probs = refined.scores
    } else {
      parsed = base
      probs = prior
    }
  } else {
    probs = row.lines.map((line, i) => prediction(line, boxes, prior[i], mode))
    parsed = extract(row.lines, row.qr, undefined, probs)
  }
  return { parsed, used, labels: probs.map((p) => p.indexOf(Math.max(...p))) }
}

const canonical = (value) =>
  (value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
function regionResult(row, parsed, field) {
  const value = canonical(parsed[field])
  const label = classes.indexOf(field)
  const values = row.lines
    .filter((line, i) => row.targets[i] === label)
    .map((line) => canonical(line.text))
    .filter(Boolean)
  const annotated = row.boxes.some((a) => a.category_id === label)
  return {
    available: values.length > 0,
    annotated,
    hit: !!value && values.includes(value),
    guessed: !!value,
  }
}

function compare(rows, boxes, classify, mode) {
  const picks = { name: [], company: [], title: [] }
  const counts = classes.map(() => [0, 0])
  let usedCount = 0,
    correct = 0,
    total = 0
  for (const [i, row] of rows.entries()) {
    const { parsed, labels, used } = fields(row, boxes[i], classify, mode)
    usedCount += Number(used)
    for (const [j, label] of row.targets.entries()) {
      const hit = Number(labels[j] === label)
      correct += hit
      total++
      counts[label][0] += hit
      counts[label][1]++
    }
    for (const key of Object.keys(picks)) picks[key].push(regionResult(row, parsed, key))
  }
  const scores = {}
  for (const [key, values] of Object.entries(picks)) {
    const hits = values.filter((v) => v.hit).length
    scores[key] = {
      hits,
      available: values.filter((v) => v.available).length,
      annotated: values.filter((v) => v.annotated).length,
      wrongPicks: values.filter((v) => !v.hit && v.guessed).length,
      noBoxPicks: values.filter((v) => !v.annotated && v.guessed).length,
    }
  }
  const summary = {
    passes: mode === 'guarded' ? usedCount : mode === 'baseline' ? 0 : rows.length,
    lines: `${correct}/${total}`,
    nameLines: counts[3].join('/'),
    ...Object.fromEntries(
      Object.entries(scores).map(([key, v]) => [key, `${v.hits}/${v.available}`]),
    ),
    wrongName: scores.name.wrongPicks,
    unannotatedName: scores.name.noBoxPicks,
  }
  return { scores, picks, summary, counts }
}

const controlKeys = ['name', 'company', 'title', 'phone', 'email']
function exact(rows, boxes, classify, mode) {
  const good = Object.fromEntries(controlKeys.map((k) => [k, 0]))
  let complete = 0
  for (const [i, row] of rows.entries()) {
    const { parsed } = fields(row, boxes[i], classify, mode)
    for (const key of controlKeys) good[key] += Number(parsed[key] === row.expected[key])
    complete += Number(controlKeys.every((key) => parsed[key] === row.expected[key]))
  }
  return { ...good, complete, cards: rows.length }
}

const { train, val, test } = await splitData()
// Optional integration check only: production v1.2 saw some of these cards in training.
const shipped = process.argv.includes('--shipped')
const classify = shipped ? lineScores : await baseline(train)
if (shipped) console.log('In-sample sanity check only. Not an independent evaluation.')
const controls = await readJson(`${root}/controls.json`)
const models = { baseline: { val: [], test: [], controls: [] } }
for (const name of process.argv.slice(2)) {
  if (name === '--shipped') continue
  const result = await readJson(`${root}/${name}-boxes.json`)
  if (
    result.test.length !== test.length ||
    result.val.length !== val.length ||
    result.controls.length !== controls.length
  )
    throw Error('Input count mismatch')
  models[name + ' boxes'] = { ...result, mode: 'boxes' }
  models[name + ' hybrid'] = { ...result, mode: 'hybrid' }
  models[name + ' guarded'] = { ...result, mode: 'guarded' }
}
for (const [key, rows] of Object.entries({ val, test, controls })) {
  const summary = {}
  let reference
  for (const [name, { mode = 'baseline', [key]: boxes }] of Object.entries(models)) {
    if (key === 'controls') {
      summary[name] = exact(rows, boxes, classify, mode)
      continue
    }
    const result = compare(rows, boxes, classify, mode)
    reference ??= result.picks.name
    const wins = result.picks.name.filter((value, i) => value.hit && !reference[i].hit).length
    const losses = result.picks.name.filter((value, i) => !value.hit && reference[i].hit).length
    summary[name] = { ...result.summary, wins, losses }
  }
  console.log(key)
  console.table(summary)
}
