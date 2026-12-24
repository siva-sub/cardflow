// Synthetic camera-replay regression for the live auto-capture path.
//
// Everything here is fictional and generated in-test: three invented people on
// colour-banded cards, on a plain desk. No real card images or contact data.
// The scene is fed to the real app as a canvas.captureStream (portrait
// 1080x1920, matching a phone camera), so the real getUserMedia -> monitor()
// -> card-scan worker -> CaptureGate -> snap -> crop -> save path runs.
//
// Run: npm run build && node tests/camera-replay.js
//
// Checks:
//   1. Two overlapping cards are both detected, cropped and saved.
//   2. The occluded rear card's saved crop is masked (no pixels of the front
//      card in the covered region), not a plain quad crop.
//   3. Held cards are not re-captured when held well past the old 8 s window
//      (stronger than the 8 s recapture bug; the scene is held 9.5 s).
//   4. A new card shown afterwards is saved once; the still-visible old card is
//      not captured again.
//   5. Detector latency and first-capture latency stay inside a CI-safe budget
//      (the report in .cache/card-training/stream/report.md has the tighter
//      desktop target numbers). Actual timings are printed.
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { site } from './site.js'

const OUT = 'test-results/camera-replay'
// Override only for local experiments on a private dist snapshot; default is the built dist.
const DIST = process.env.CARD_REPLAY_DIST || 'dist'
const CARD_W = 1500
const CARD_H = 850
const HOLD_MS = 9500
// CI-safe regression bounds. The tighter desktop target (detector p50 <= 400 ms,
// p95 <= 800 ms, analysis >= 2 fps, first capture <= 2.5 s) is measured in
// .cache/card-training/stream/report.md on a lightly loaded machine; shared CI
// runners can be several times slower, so first capture is bounded relative to
// the detector latency observed in the same run.
const BUDGET = { detectP50: 4000, detectP95: 10000, capturePerP50: 10, captureBase: 4000, hardCapture: 30000, analysisFps: 0.15 }

function cardSvg({ name, role, company, email, phone, bg, bandColor, ink = '#11213a' }) {
  return `<svg width="${CARD_W}" height="${CARD_H}" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <rect width="100%" height="360" fill="${bandColor}"/>
  <rect x="70" y="70" width="110" height="110" rx="18" fill="${bg}"/>
  <text x="125" y="150" text-anchor="middle" fill="#ffffff" font-family="DejaVu Sans,sans-serif" font-size="64" font-weight="bold">${name[0]}</text>
  <g fill="#ffffff" font-family="DejaVu Sans,sans-serif">
    <text x="230" y="150" font-size="76" font-weight="bold">${name}</text>
    <text x="230" y="240" font-size="44">${role}</text>
  </g>
  <g fill="${ink}" font-family="DejaVu Sans,sans-serif">
    <text x="110" y="470" font-size="58" font-weight="bold">${company}</text>
    <text x="110" y="590" font-size="46">${email}</text>
    <text x="110" y="690" font-size="46">${phone}</text>
  </g>
  <g fill="${ink}" font-family="DejaVu Sans,sans-serif">
    <text x="110" y="790" font-size="34">${company} · ${email}</text>
  </g>
</svg>`
}

const CARDS = {
  maya: {
    name: 'Maya Chen', role: 'Creative Director', company: 'Northline Studio',
    email: 'maya@northline.example', phone: '+1 415 555 0126',
    bg: '#b3261e', bandColor: '#b3261e',
  },
  alex: {
    name: 'Alex Lee', role: 'Software Engineer', company: 'Forest Labs',
    email: 'alex@forest.example', phone: '+44 20 7946 0123',
    bg: '#1565c0', bandColor: '#1565c0',
  },
  sam: {
    name: 'Sam Rivera', role: 'Operations Lead', company: 'Harbor Works',
    email: 'sam@harbor.example', phone: '+61 2 5550 0144',
    bg: '#2e7d32', bandColor: '#2e7d32',
  },
}

async function cardPng(key) {
  const png = await sharp(Buffer.from(cardSvg(CARDS[key]))).png().toBuffer()
  await writeFile(`${OUT}/${key}.png`, png)
  return `${OUT}/${key}.png`
}

async function compose(name, items) {
  const W = 1080
  const H = 1920
  const desk = await sharp({ create: { width: W, height: H, channels: 3, background: '#5d5851' } }).png().toBuffer()
  const layers = []
  for (const { key, left, top, width = 640, angle = 0 } of items) {
    const png = await cardPng(key)
    const card = await sharp(png).resize(width).png().toBuffer()
    const turned = angle ? await sharp(card).rotate(angle, { background: 'transparent' }).png().toBuffer() : card
    const meta = await sharp(turned).metadata()
    const shadow = await sharp(turned).flatten({ background: '#2d2a26' }).linear(0.35).blur(8).png().toBuffer()
    layers.push({ input: shadow, left: Math.round(left + 10), top: Math.round(top + 12) })
    layers.push({
      input: turned,
      left: Math.round(left - (meta.width - width) / 2),
      top: Math.round(top - (meta.height - width * (CARD_H / CARD_W)) / 2),
    })
  }
  const file = `${OUT}/${name}.jpg`
  await sharp(desk).composite(layers).jpeg({ quality: 92 }).toFile(file)
  return file
}

await mkdir(OUT, { recursive: true })
// Place both cards inside the app's 1440x920 viewfinder band (y 548..1372):
// the portrait stream is centre-cropped by object-fit: cover / frame().
// Alex's card overlaps the right ~28% of Maya's card, including Maya's red band.
await compose('overlap', [
  { key: 'maya', left: 110, top: 650, width: 640, angle: -5 },
  { key: 'alex', left: 570, top: 730, width: 640, angle: 5 },
])
await compose('single', [{ key: 'sam', left: 200, top: 690, width: 640, angle: 3 }])
const overlapJpg = await readFile(`${OUT}/overlap.jpg`)
const singleJpg = await readFile(`${OUT}/single.jpg`)

// Runs in the page before app scripts: timings only, no app edits.
function instrument() {
  window.__log = { scan: [], rows: [], errors: [] }
  const NativeWorker = window.Worker
  window.Worker = class extends NativeWorker {
    constructor(url, options) {
      super(url, options)
      if (String(url).includes('card-scan')) {
        this.__scan = true
        this.addEventListener('message', (e) => {
          const post = this.__post
          if (!post) return
          this.__post = null
          const d = e.data || {}
          window.__log.scan.push({
            t: performance.now(),
            dt: performance.now() - post,
            ok: !!d.ok,
            cards: (d.cards || []).length,
            stats: d.stats || null,
            error: d.error || null,
          })
        })
        this.addEventListener('error', (e) => {
          window.__log.errors.push(String(e.message || e.error || 'worker error'))
        })
      }
    }
    postMessage(message, transfer) {
      if (this.__scan) this.__post = performance.now()
      return super.postMessage(message, transfer)
    }
  }
  window.__installRows = () => {
    if (window.__rowsInstalled) return
    window.__rowsInstalled = true
    const seen = new WeakSet()
    const mo = new MutationObserver((muts) => {
      for (const m of muts)
        for (const n of m.addedNodes) {
          if (!(n instanceof Element)) continue
          const list = n.matches('.current .row.card-row') ? [n] : [...n.querySelectorAll('.current .row.card-row')]
          for (const el of list) {
            if (seen.has(el)) continue
            seen.add(el)
            window.__log.rows.push({ t: performance.now(), disabled: el.disabled === true })
          }
        }
    })
    mo.observe(document.body, { childList: true, subtree: true })
  }
  window.addEventListener('DOMContentLoaded', () => window.__installRows())
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

await site(async (page, url) => {
  page.setDefaultTimeout(45000)
  await page.addInitScript(instrument)
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor()

  // Fake phone camera: portrait 1080x1920 canvas stream, like the supplied
  // phone videos and a typical portrait getUserMedia track.
  await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1920
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#5d5851'
    ctx.fillRect(0, 0, 1080, 1920)
    window.__scene = null
    const loop = () => {
      ctx.fillStyle = '#5d5851'
      ctx.fillRect(0, 0, 1080, 1920)
      if (window.__scene) ctx.drawImage(window.__scene, 0, 0, 1080, 1920)
      if (stream.active) requestAnimationFrame(loop)
    }
    const stream = canvas.captureStream(10)
    window.__stream = stream
    requestAnimationFrame(loop)
    navigator.mediaDevices.getUserMedia = async () => stream
    window.__show = async (dataUrl) => {
      const img = new Image()
      img.src = dataUrl
      await img.decode()
      window.__scene = img
      return performance.now()
    }
  })
  await page.getByRole('button', { name: 'Start camera', exact: true }).click()
  await page.locator('.camera.live').waitFor()
  await page.evaluate(() => window.__installRows())

  // Warm up on the blank desk until the model has answered at least once.
  const warmStart = Date.now()
  while (Date.now() - warmStart < 20000) {
    const n = await page.evaluate(() => window.__log.scan.length)
    if (n > 0) break
    await sleep(150)
  }
  const cold = await page.evaluate(() => window.__log.scan[0] || null)
  assert.ok(cold && cold.ok, 'card-scan worker did not answer on the blank desk')

  const rowCount = () => page.locator('.current .row.card-row').count()
  const waitRows = (n) =>
    page.waitForFunction(
      (n) => document.querySelectorAll('.current .row.card-row:not(:disabled)').length >= n,
      n,
      { timeout: 45000 },
    )

  // 1) Show the two overlapping cards.
  const shown1 = await page.evaluate(
    (src) => window.__show('data:image/jpeg;base64,' + src),
    overlapJpg.toString('base64'),
  )
  await waitRows(2)
  const rows1 = await page.evaluate(() => window.__log.rows.map((r) => r.t))
  const firstCapture = rows1[0] - shown1
  const secondCapture = rows1[1] - shown1
  const rc2 = await rowCount()
  if (rc2 !== 2) console.log('debug: rowCount', rc2, 'rows', JSON.stringify(rows1.map((t) => Math.round(t - shown1))), 'texts', JSON.stringify(await page.locator('.current .row.card-row').allInnerTexts()), 'scans', JSON.stringify(await page.evaluate(() => window.__log.scan.map((s) => ({ dt: Math.round(s.dt), cards: s.cards, ok: s.ok, error: s.error })))))
  assert.equal(rc2, 2, 'expected exactly two saved rows for two overlapping cards')
  const overlapText = (await page.locator('.current .row.card-row').allInnerTexts()).join(' | ')
  // OCR may misread stylised glyphs, so match the distinctive name prefix.
  assert.match(overlapText, /Maya/, 'rear overlapping card was not saved/read')
  assert.match(overlapText, /Alex/, 'front overlapping card was not saved/read')

  // 2) Hold the same scene: no card may be captured again while it stays in view.
  const beforeHold = await rowCount()
  await sleep(HOLD_MS)
  const afterHold = await rowCount()
  assert.equal(afterHold, beforeHold, `held cards were recaptured (${beforeHold} -> ${afterHold}) during a ${HOLD_MS} ms hold`)

  // 3) Swap in a new single card. The new card is saved; the old ones are not recaptured.
  const shown2 = await page.evaluate(
    (src) => window.__show('data:image/jpeg;base64,' + src),
    singleJpg.toString('base64'),
  )
  await waitRows(3)
  const rowsAll = await page.evaluate(() => window.__log.rows.map((r) => r.t))
  const swapCapture = rowsAll[rowsAll.length - 1] - shown2
  await sleep(1200)
  assert.equal(await rowCount(), 3, 'new card should be added once and held old cards not recaptured')
  const allText = (await page.locator('.current .row.card-row').allInnerTexts()).join(' | ')
  assert.match(allText, /Sam|Harbor/, 'new single card was not saved/read')

  // 4) Inspect the saved images straight from IndexedDB: masked crop check.
  const saved = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('cardflow:/cards/')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const getAll = (name) =>
      new Promise((res, rej) => {
        const r = db.transaction(name).objectStore(name).getAll()
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
    const cards = await getAll('cards')
    const imageFor = (id) =>
      new Promise((res, rej) => {
        const r = db.transaction('images').objectStore('images').get(id)
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
    const out = []
    for (const card of cards) {
      const blob = await imageFor(card.id)
      if (!blob) continue
      const bmp = await createImageBitmap(blob)
      const c = document.createElement('canvas')
      c.width = 160
      c.height = 160
      const x = c.getContext('2d', { willReadFrequently: true })
      x.drawImage(bmp, 0, 0, 160, 160)
      const d = x.getImageData(0, 0, 160, 160).data
      let red = 0, blue = 0, green = 0, white = 0
      for (let i = 0; i < 160 * 160; i++) {
        const r = d[4 * i], g = d[4 * i + 1], b = d[4 * i + 2]
        if (r > 120 && r > g * 1.6 && r > b * 1.6) red++
        else if (b > 110 && b > r * 1.4 && b > g * 1.15) blue++
        else if (g > 90 && g > r * 1.4 && g > b * 1.3) green++
        else if (r > 220 && g > 220 && b > 220) white++
      }
      const n = 160 * 160
      out.push({ id: card.id, w: bmp.width, h: bmp.height, red: red / n, blue: blue / n, green: green / n, white: white / n })
      bmp.close?.()
    }
    return out
  })
  assert.equal(saved.length, 3, 'expected three saved card images')
  // Every camera card keeps its original frame; the two overlapping cards from
  // the first frame share one source, and the swapped-in card has its own.
  const frameSources = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('cardflow:/cards/')
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const getAll = (name) =>
      new Promise((res, rej) => {
        const r = db.transaction(name).objectStore(name).getAll()
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
    const imageKeys = await new Promise((res, rej) => {
      const r = db.transaction('images').objectStore('images').getAllKeys()
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
    const cards = await getAll('cards')
    db.close()
    return {
      cards: cards.map((c) => ({ id: c.id, source: c.source || null })),
      imageKeys,
    }
  })
  assert.equal(frameSources.cards.length, 3)
  for (const c of frameSources.cards) {
    assert.ok(c.source?.id, 'camera card keeps its original frame source')
    assert.equal(c.source.quad.length, 4, 'frame quad is TL,TR,BR,BL')
    assert.equal(c.source.turns, 0)
    assert.ok(frameSources.imageKeys.includes(`src:${c.source.id}`), 'frame stored under src:')
  }
  const perSource = new Map()
  for (const c of frameSources.cards) perSource.set(c.source.id, (perSource.get(c.source.id) || 0) + 1)
  assert.deepEqual(
    [...perSource.values()].sort(),
    [1, 2],
    'first-frame source shared by two cards; swapped frame has its own source',
  )
  assert.equal(
    frameSources.imageKeys.filter((k) => k.startsWith('src:')).length,
    2,
    'one shared source and one swap source are written',
  )
  const redCard = saved.find((s) => s.red > 0.12)
  const blueCard = saved.find((s) => s.blue > 0.12)
  const greenCard = saved.find((s) => s.green > 0.12)
  assert.ok(redCard, 'red (rear) card crop not found')
  assert.ok(blueCard, 'blue (front) card crop not found')
  assert.ok(greenCard, 'green (single) card crop not found')
  // The rear card's crop must not contain the occluding blue card: the covered
  // region is filled white by the mask crop. A quad crop would show blue here.
  assert.ok(redCard.blue < 0.04, `rear card crop contains occluding card pixels (blue=${redCard.blue.toFixed(3)})`)
  // The front card's crop must not contain the red card underneath it.
  assert.ok(blueCard.red < 0.04, `front card crop contains occluded card pixels (red=${blueCard.red.toFixed(3)})`)

  // 5) Latency budget on the measured runs (generous CI-safe bounds; actuals printed).
  const scans = await page.evaluate(() => window.__log.scan)
  const warmScans = scans.filter((s) => s.ok && s.dt > 0).map((s) => s.dt).sort((a, b) => a - b)
  const p = (q) => warmScans[Math.min(warmScans.length - 1, Math.max(0, Math.round((q / 100) * (warmScans.length - 1))))]
  const p50 = p(50)
  const p95 = p(95)
  const postT = scans.map((s) => s.t - s.dt)
  const gaps = []
  for (let i = 1; i < postT.length; i++) if (postT[i] - postT[i - 1] > 0) gaps.push(postT[i] - postT[i - 1])
  gaps.sort((a, b) => a - b)
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null
  const analysisFps = medianGap ? 1000 / medianGap : 0
  const captureBudget = Math.min(BUDGET.hardCapture, BUDGET.capturePerP50 * p50 + BUDGET.captureBase)
  console.log(
    `camera-replay: detector p50=${p50.toFixed(0)}ms p95=${p95.toFixed(0)}ms analysis=${analysisFps.toFixed(2)}fps captureBudget=${captureBudget.toFixed(0)}ms ` +
      `firstCapture=${firstCapture.toFixed(0)}ms second=${secondCapture.toFixed(0)}ms swapCapture=${swapCapture.toFixed(0)}ms ` +
      `rows=3 hold=${HOLD_MS}ms cold=${cold.dt.toFixed(0)}ms`,
  )
  console.log(
    `camera-replay crops: redCard blue=${redCard.blue.toFixed(3)} white=${redCard.white.toFixed(3)}; ` +
      `blueCard red=${blueCard.red.toFixed(3)}; greenCard green=${greenCard.green.toFixed(3)}; sizes=${saved.map((s) => s.w + 'x' + s.h).join(',')}`,
  )
  assert.ok(p50 <= BUDGET.detectP50, `detector p50 ${p50.toFixed(0)}ms exceeds ${BUDGET.detectP50}ms budget`)
  assert.ok(p95 <= BUDGET.detectP95, `detector p95 ${p95.toFixed(0)}ms exceeds ${BUDGET.detectP95}ms budget`)
  assert.ok(firstCapture <= captureBudget, `first capture ${firstCapture.toFixed(0)}ms exceeds ${captureBudget.toFixed(0)}ms budget (10*p50+4000)`)
  assert.ok(analysisFps >= BUDGET.analysisFps, `analysis ${analysisFps.toFixed(2)}fps below ${BUDGET.analysisFps}fps budget`)

  const errors = await page.evaluate(() => window.__log.errors)
  assert.deepEqual(errors, [], 'worker errors during replay')
  await page.getByRole('button', { name: 'Stop camera', exact: true }).click()
  console.log('Passed synthetic camera replay: multi-card overlap capture, masked crops, hold suppression, swap and latency budget.')
}, (file) => readFile(`${DIST}/${file}`))
