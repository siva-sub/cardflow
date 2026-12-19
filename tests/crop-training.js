// Procedural prints and desk objects only. All coordinates are local to the proposed crop.
import sharp from 'sharp'
import QRCode from 'qrcode'

export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const box = (x, y, w, h, color, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`
const group = (art, transform) => `<g transform="${transform}">${art}</g>`
const label = (x, y, size, color, value, weight = 400) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${value}</text>`
const dark = ['#142730', '#101932', '#542445', '#211911', '#004450', '#34568a', '#444']
const light = ['#eee6e0', '#f5f5f3', '#fff', '#e6edeb', '#efe7b7', '#dbdad9']
const colors = ['#569095', '#d05540', '#a8b598', '#dfac49', '#7676bd']
const positive = [
  'stack',
  'stack',
  'dark',
  'light',
  'qr',
  'sparse',
  'dense',
  'portrait',
  'graphic',
  'mark',
  'mark',
]
const negative = [
  'lcd',
  'remote',
  'remote',
  'keys',
  'phone',
  'bridge',
  'islands',
  'cross',
  'partial',
  'desk',
  'digits',
]
const qr = await QRCode.toString('https://folio.example/', { type: 'svg', width: 29, margin: 2 })

export async function example(index, seed, validation = false) {
  const r = random(seed ^ Math.imul(index + 1, 2654435761))
  const range = (a, b) => a + (b - a) * r()
  const pick = (values) => values[Math.floor(r() * values.length)]
  r() // Mix nearby seeds before assigning an archetype.
  const target = index % 2,
    kind = pick(target ? positive : negative)
  const font = validation ? 'Liberation Sans' : pick(['DejaVu Sans', 'DejaVu Serif', 'Noto Sans'])

  function card(style = 'light') {
    const reverse = style === 'dark' || style === 'mark' || (style !== 'light' && r() < 0.46)
    const bg = pick(reverse ? dark : light),
      ink = pick(reverse ? light : dark),
      accent = pick(colors)
    let art = box(0, 0, 360, 200, bg)
    const name = validation
      ? pick(['Alma Loft', 'LEE KAI', 'Amal Kay'])
      : pick(['Faye LIN', 'Morgan Ree', 'MAX KING', 'Rio Zhang', 'KO DESIGNS'])
    const title = pick(['BOOKKEEPING', 'Product Engineer', 'Studio Manager', 'PARTNER'])
    const info = [
      '+44 7700 900111',
      'hello@folio.example',
      'www.folio.example',
      '21 Example Street',
      'FOLIO GROUP',
    ]
    if (style === 'mark') {
      const x = range(9, 32),
        y = pick([range(28, 62), range(118, 152)])
      const emblem = pick([
        `<path d="M0 69L50 0L100 69L50 47Z" fill="${accent}"/><path d="M10 73L50 54L90 73L50 94Z" fill="${pick(colors)}"/>`,
        [0, 23, 46]
          .map((dx) => group(box(0, 0, 17, 83, pick(colors)), `translate(${dx} 0) skewX(20)`))
          .join(''),
        box(0, 0, 100, 100, accent, 50) + box(17, 17, 66, 66, bg, 33) + box(33, 33, 34, 34, ink),
      ])
      art += group(emblem, `translate(${range(181, 225)} ${range(12, 62)}) scale(${range(0.69, 1.31)})`)
      art += label(x, y, range(15, 24), ink, name, 700) + label(x, y + 13, range(9, 13), ink, title)
      if (r() < 0.78) art += label(x, y + 27, 11, ink, info[1]) + label(x, y + 39, 11, ink, info[0])
      return art
    }
    if (style === 'portrait') {
      const x = range(13, 32)
      return group(
        box(0, 0, 200, 360, bg) +
          box(70, 34, 60, 60, accent, 30) +
          label(x, 170, 24, ink, name, 700) +
          label(x, 196, 15, ink, title) +
          info
            .slice(0, 3)
            .map((s, i) => label(x, 266 + 21 * i, 14, ink, s))
            .join(''),
        'translate(360) rotate(90)',
      )
    }
    if (style === 'graphic' || r() < 0.45) {
      art += pick([
        box(0, 0, 360, range(3, 15), accent),
        box(0, 0, range(4, 24), 200, accent),
        box(238, 0, 122, 200, accent),
        `<path d="M260 0Q214 120 360 162V0Z" fill="${accent}"/>`,
      ])
    }
    const x = range(17, 44),
      y = range(40, 72)
    const sparse = style === 'sparse',
      stacked = style === 'stack'
    const count = sparse ? 0 : style === 'dense' ? 5 : pick([2, 3, 3, 4])
    const size = range(9, 14),
      leading = size * range(1.14, 1.46)
    if (stacked) {
      const [first, last] = name.toUpperCase().split(' ')
      art += label(x, y, 28, ink, first, 700) + label(x, y + 26, 28, ink, last, 700)
    } else {
      art += label(sparse ? range(35, 105) : x, sparse ? 93 : y, range(18, 33), ink, name, pick([400, 700]))
    }
    art += label(sparse ? 72 : x, sparse ? 119 : y + (stacked ? 43 : 21), range(10, 15), ink, title)
    for (let i = 0; i < count; i++) art += label(x, 179 - leading * i, size, ink, info[i])
    if (style === 'qr') {
      art += group(qr, `translate(228 ${range(20, 70)}) scale(${range(2, 3.5)})`)
    } else if (!sparse && r() < 0.78) {
      const mark = pick([ink, accent])
      art += pick([
        box(257, 58, 64, 64, mark, 32),
        `<path fill="${mark}" d="M245 83L280 40L315 83L280 126Z M266 83L280 99L294 83L280 67Z"/>`,
        label(247, 97, 32, mark, 'R2', 700),
      ])
      if (r() < 0.7) art += label(248, 145, 14, ink, 'STUDIO', 700)
    }
    return art
  }

  function lcd() {
    const ink = pick(['#182413', '#333', '#4d503c'])
    const inset = pick([0, 6, 13, 25])
    return (
      box(0, 0, 360, 200, pick(dark), 10) +
      box(inset, inset, 360 - 2 * inset, 200 - 2 * inset, pick(['#94a899', '#c4c9ad', ...light]), 4) +
      label(38, 47, range(13, 19), ink, pick(['AUTO   HIGH     8:16', 'COOL     FAN     HEAT'])) +
      label(range(50, 105), 133, range(78, 112), ink, pick(['21', '25', '17', '23.5'])) +
      label(248, 93, 29, ink, '°C') +
      label(34, 169, 17, ink, pick(['CLOCK   ON     08:55', 'MODE  OFF', '']))
    )
  }

  function keys(cols, rows) {
    const bg = pick([...dark, ...light]),
      cap = pick([...dark, ...light])
    let art = box(-7, -7, 374, 214, bg, 12)
    const w = 360 / cols,
      h = 200 / rows,
      rad = range(4, 21)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const a = x * w + w * 0.06,
          b = y * h + h * 0.09
        art +=
          box(a, b + 2, w * 0.88, h * 0.82, '#282938', rad) +
          box(a, b, w * 0.88, h * 0.79, r() < 0.08 ? pick(colors) : cap, rad) +
          label(
            a + w * 0.16,
            b + h * 0.5,
            Math.min(15, w / 5),
            light.includes(cap) ? pick(dark) : pick(light),
            cols > 6 ? pick('1234QWERTYAZ') : pick(['SET', 'ON', 'OFF', 'AV', 'VOL', '+', '-']),
          )
      }
    return art
  }

  function remote() {
    const body = pick([...dark, ...light]),
      split = range(105, 214)
    return (
      box(0, 0, 360, 200, body, 16) +
      group(lcd(), `translate(11 14) scale(${(split - 21) / 360} .72)`) +
      group(keys(pick([2, 3, 4]), pick([3, 4])), `translate(${split} 14) scale(${(348 - split) / 360} .86)`) +
      label(19, 181, 11, light.includes(body) ? pick(dark) : pick(light), 'INDOOR UNIT')
    )
  }

  function phone() {
    const ink = pick(light),
      face = pick(dark)
    let art =
      box(0, 0, 200, 360, '#131311', 17) + box(9, 9, 182, 342, face, 12) + box(63, 10, 74, 9, '#111', 5)
    if (r() < 0.84) art += label(42, 85, 41, ink, '11:36') + label(43, 103, 11, ink, 'Friday, September 5')
    if (r() < 0.5)
      for (let y = 138; y < 262; y += 46) {
        art +=
          box(17, y, 166, 42, '#999', 7) +
          box(26, y + 7, 20, 20, pick(colors), 6) +
          label(52, y + 16, 10, ink, 'Notifications') +
          label(52, y + 32, 9, ink, 'Tap to review details')
      }
    return group(art + box(64, 337, 72, 4, ink, 2), 'translate(360) rotate(90)')
  }

  const obj = () => pick([card, remote, phone, lcd])()
  const tilt = () => range(-25, 25)
  const place = (art, x, y, scale, angle) =>
    group(art, `translate(${x} ${y}) rotate(${angle}) scale(${scale}) translate(-180 -100)`)
  function clutter() {
    if (kind === 'lcd') return lcd()
    if (kind === 'digits') {
      const ink = pick(dark),
        bg = pick([...light, '#b6b4a5', '#78968d', '#9caa8a'])
      return (
        box(0, 0, 360, 200, bg) +
        label(range(36, 97), 147, range(91, 149), ink, pick(['19', '26', '23'])) +
        label(261, 85, range(24, 49), ink, '°C') +
        label(23, 29, 16, ink, pick(['COOL    FAN', 'AUTO', '']))
      )
    }
    if (kind === 'remote') return place(remote(), range(142, 214), 100, range(0.96, 1.35), tilt() / 6)
    if (kind === 'keys') return keys(pick([3, 4, 6, 10]), pick([3, 4, 5]))
    if (kind === 'phone') return phone()
    if (kind === 'cross')
      return place(remote(), 168, 104, 0.89, tilt() * 2) + place(obj(), 183, 90, 0.71, tilt() * 3)
    if (kind === 'partial') return place(obj(), range(15, 345), range(20, 180), range(0.4, 0.78), tilt())
    if (kind === 'islands') {
      const end = r() < 0.5
      return [-1, 1]
        .map((sign) =>
          place(
            obj(),
            end ? 180 + 137 * sign : range(20, 340),
            end ? range(5, 195) : 100 + 84 * sign,
            range(0.12, 0.47),
            tilt() * 3,
          ),
        )
        .join('')
    }
    if (kind === 'bridge') {
      const end = r() < 0.5,
        s = range(0.28, 0.55)
      return (
        place(obj(), end ? 52 : 151, end ? 103 : 12, s, tilt()) +
        place(obj(), end ? 309 : 202, end ? 100 : 182, s, tilt())
      )
    }
    return pick([
      '',
      box(12, 8, 336, 184, pick(light)),
      `<path fill="none" stroke="${pick(dark)}" stroke-width="${range(2, 9)}" d="M0 120Q210 -90 210 78T300 92T100 146T428 64"/>`,
    ])
  }

  // Vary resolution, skew, illumination and corner fit independently of the label.
  const w = Math.round(72 * 7 ** r()),
    h = w * range(0.46, 0.68)
  const angle = range(-180, 180),
    a = (angle * Math.PI) / 180,
    sin = Math.sin(a),
    cos = Math.cos(a)
  const skew = range(-0.16, 0.16),
    width = Math.ceil(Math.abs(w * cos) + Math.abs(h * sin) + h * 0.4)
  const height = Math.ceil(Math.abs(w * sin) + Math.abs(h * cos) + h * 0.4)
  const art = group(
    target ? card(kind) : clutter(),
    `translate(${width / 2} ${height / 2}) rotate(${angle}) matrix(1 0 ${skew} 1 0 0) scale(${w / 360} ${h / 200}) translate(-180 -100)`,
  )
  const table = pick([...dark, ...light, '#cba06f', '#ba9870', '#a6a6a6'])
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="${font}">` +
    `<linearGradient id="light" x2="${r()}" y2="${r()}"><stop stop-color="#fff" stop-opacity="${r() * 0.3}"/>` +
    `<stop offset="1" stop-opacity="${r() * 0.45}"/></linearGradient>` +
    box(0, 0, width, height, table) +
    art +
    box(0, 0, width, height, 'url(#light)') +
    '</svg>'
  let frame = sharp(Buffer.from(svg))
  if (r() < 0.4) frame = frame.blur(range(0.4, 1.15))
  if (r() < 0.6) frame = sharp(await frame.jpeg({ quality: Math.floor(range(50, 96)) }).toBuffer())
  const data = await frame.ensureAlpha().raw().toBuffer()
  if (r() < 0.55) {
    const amplitude = 1 + 14 * r() ** 2
    const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length)
    for (let i = 0; i < pixels.length; i += 4) {
      const delta = range(-amplitude, amplitude)
      for (let c = 0; c < 3; c++) pixels[i + c] += delta
    }
  }
  const err = h * range(0, 0.07)
  const q = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const y = (v * h) / 2,
      x = (u * w) / 2 + skew * y
    return {
      x: width / 2 + cos * x - sin * y + range(-err, err),
      y: height / 2 + sin * x + cos * y + range(-err, err),
    }
  })
  return { image: { width, height, data }, q, target, kind, w }
}
