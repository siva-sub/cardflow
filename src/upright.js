// Residual in-plane tilt: project text edges onto rows at different angles.
// Horizontal lines of type give a sharp profile when the text is level.
function tilt(page) {
  const scale = Math.min(1, 520 / Math.max(page.width, page.height))
  const w = Math.round(page.width * scale),
    h = Math.round(page.height * scale)
  const ctx = new OffscreenCanvas(w, h).getContext('2d')
  ctx.drawImage(page, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data
  const xs = [],
    ys = []
  for (let y = Math.floor(0.06 * h); y < h * 0.94; y++) {
    for (let x = Math.max(2, Math.floor(0.06 * w)); x < w * 0.94; x++) {
      const i = 4 * (y * w + x) + 1
      if (Math.abs(data[i - 4] - data[i + 4]) > 70) {
        xs.push(x - w / 2)
        ys.push(y)
      }
    }
  }
  if (xs.length < 300) return 0
  const bins = new Uint32Array(h + w)
  function energy(angle) {
    bins.fill(0)
    const m = Math.tan((angle * Math.PI) / 180)
    for (let i = 0; i < xs.length; i++) bins[Math.round(ys[i] + m * xs[i] + w / 2)]++
    let sum = 0
    for (let y = 1; y < bins.length; y++) sum += (bins[y] + bins[y - 1]) ** 2
    return sum
  }
  const zero = energy(0)
  let best = zero,
    degrees = 0
  for (let i = -14; i <= 14; i++) {
    const score = energy(i)
    if (score > best) {
      best = score
      degrees = i
    }
  }
  const coarse = degrees
  for (let n = -3; n <= 3; n++) {
    const candidate = coarse + n / 4,
      score = energy(candidate)
    if (score > best) {
      best = score
      degrees = candidate
    }
  }
  return best > zero * 1.1 && Math.abs(degrees) >= 0.75 ? degrees : 0
}

function rotate(page, degrees) {
  if (!degrees) return page
  const angle = (degrees * Math.PI) / 180,
    a = Math.abs(Math.cos(angle)),
    b = Math.abs(Math.sin(angle))
  const w = Math.round(page.width * a + page.height * b),
    h = Math.round(page.height * a + page.width * b)
  const target = new OffscreenCanvas(w, h)
  const ctx = target.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w / 2, h / 2)
  ctx.rotate(angle)
  ctx.drawImage(page, -page.width / 2, -page.height / 2)
  return target
}

function evidence(lines) {
  const s = lines.map((l) => l.text).join(' ')
  return (
    Math.min(16, (s.match(/[\p{Script=Hangul}\p{Script=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/gu) || []).length) +
    (/\S+@\S+\.[a-z]{2,}/i.test(s) ? 14 : 0) +
    (/(?:\d[ ()+.\-]*){7}/.test(s) ? 5 : 0) +
    (/(?:https?:|www\.|\.(?:com|net|edu|org|co)\b)/i.test(s) ? 6 : 0) +
    Math.min(6, (s.match(/\b[A-Z][a-z]{2,}\b/g) || []).length)
  )
}

// Some cards (glossy stock, unusual scripts, sparse backs) fool the small page
// orientation model. A single unreadable line is cheap to replace with a
// rotation sweep; normal cards with printed text stay on the first result.
function rank(lines) {
  return evidence(lines) + 2 * Math.min(lines.length, 8)
}

export async function upright(page, turn, read) {
  const p = await turn(page)
  const axis = p[1] + p[3] > p[0] + p[2] ? 1 : 0
  const k = p[axis] >= p[axis + 2] ? axis : axis + 2
  const level = rotate(page, k * 90)
  const skew = tilt(level)
  const first = rotate(level, skew)
  const lines = await read(first)
  // Sparse cards can confuse a page-orientation model. Try the other right
  // angles, with a residual tilt estimate for each, and keep a clear winner.
  if (lines.length < 2 || evidence(lines) < 12) {
    let best = { page: first, lines, degrees: k * 90 + skew, score: rank(lines) }
    for (const deg of [0, 90, 180, 270]) {
      if (deg === (k * 90) % 360) continue
      const base = rotate(page, deg)
      const residual = tilt(base)
      const candidate = rotate(base, residual)
      const found = await read(candidate)
      // Prefer a rotation only when it adds meaningful contact evidence or
      // several readable lines; do not replace a good first read on noise.
      const score = rank(found)
      if (score > best.score + 3)
        best = { page: candidate, lines: found, degrees: (deg + residual) % 360, score }
    }
    return { page: best.page, lines: best.lines, degrees: best.degrees }
  }
  return { page: first, lines, degrees: k * 90 + skew }
}
