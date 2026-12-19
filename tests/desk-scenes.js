// Development fixtures only. Fictional prints and procedural props; no file or network I/O.
import sharp from 'sharp'

const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const place = (art, x, y, angle, scale = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${art}</g>`
const rect = (w, h, color, r = 0, x = 0, y = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${color}"/>`
const text = (x, y, size, value, style = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" ${style}>${value}</text>`
const bold = 'font-weight="bold"'
const center = 'text-anchor="middle"'
const shadow = (w, h, r, spread = 1) =>
  repeat(10, (i) => {
    const d = i * spread
    return `<g opacity=".055">${rect(w + 2 * d, h + 2 * d, '#100e0b', r + d, 4 * spread - d, 7 * spread - d)}</g>`
  })

const defs = `<defs>
  <linearGradient id="case" x2="0.1" y2="1"><stop stop-color="#fdfaf2"/><stop offset=".78" stop-color="#d9d8d0"/><stop offset="1" stop-color="#afaea8"/></linearGradient>
  <linearGradient id="lcd" x2=".8" y2=".6"><stop stop-color="#899384"/><stop offset="1" stop-color="#c4c7ad"/></linearGradient>
  <linearGradient id="glass" x2=".5" y2="1"><stop stop-color="#465268"/><stop offset=".4" stop-color="#252934"/><stop offset="1" stop-color="#0e1015"/></linearGradient>
  </defs>`

// The display, bright surround and button rows are deliberately card-like distractors.
function remote(dark) {
  const keys = [
    'POWER',
    'TEMP +',
    'TEMP −',
    'MODE',
    'FAN',
    'SWING',
    'SLEEP',
    'CLOCK',
    'TIMER',
    'ECO',
    'LIGHT',
    'SET',
  ]
  const buttons = keys
    .map((key, i) => {
      const cap = !i ? '#ce624e' : dark ? '#666a70' : '#f4f3ed'
      return place(
        rect(69, 40, '#171820', 14, 0, 3) + rect(69, 39, cap, 14) + text(34, 24, 12, key, center),
        288 + Math.floor(i / 3) * 82,
        21 + (i % 3) * 62,
        0,
      )
    })
    .join('')
  return `<g transform="skewX(3)">${shadow(636, 216, 25, 2.3)}
    ${rect(636, 218, '#353537', 26)}${rect(636, 214, dark ? '#45474b' : '#91928e', 24)}
    ${rect(635, 205, dark ? 'url(#glass)' : 'url(#case)', 24)}
    ${rect(230, 153, '#4a4f52', 9, 32, 18)}${rect(214, 137, '#282d2d', 4, 40, 25)}
    ${rect(208, 131, 'url(#lcd)', 3, 44, 29)}
    <g fill="#31372d">${text(58, 54, 14, 'AUTO   ❄    COOL        FAN')}
    ${text(76, 122, 77, dark ? '19' : '24', 'font-family="monospace"')}${text(175, 89, 30, '°C')}
    ${text(59, 146, 15, '12:40        ON      ▮ ▮ ▮')}</g>
    <g fill="${dark ? '#f4f3f2' : '#363a46'}">${buttons}${text(90, 188, 16, 'ARCTIC AIR', bold)}</g></g>`
}
const ivory = remote(false)
const graphite = remote(true)

const wire =
  'M-50 -24C18 -52 309 163 205 206S31 35 131 30S281 248 160 293S-6 88 48 82S352 218 232 255S9 215 132 98S276 91 252 158S50 164 62 243S156 353 180 279C202 204 61 10 262 28M126 104Q-25 175 38 310'
const buds =
  `<g fill="none" stroke-linecap="round">
  <path d="${wire}" transform="translate(4 6)" stroke="#201c19" opacity=".22" stroke-width="10"/>
  <path d="${wire}" stroke="#222329" stroke-width="7"/><path d="${wire}" stroke="#545456" stroke-width="2"/></g>` +
  [
    [262, 28, 79],
    [38, 310, 166],
  ]
    .map(([x, y, a]) =>
      place(
        `
    ${rect(18, 64, '#222328', 7, -9, -8)}${rect(50, 43, 'url(#glass)', 19, -25, 41)}
    <ellipse cx="-19" cy="61" rx="12" ry="16" fill="#16161b" stroke="#47444a" stroke-width="4"/>`,
        x,
        y,
        a + 180,
      ),
    )
    .join('')

const phone =
  shadow(286, 583, 38, 1.8) +
  rect(286, 583, '#68676b', 38) +
  rect(282, 577, '#111217', 37, 2, 2) +
  rect(260, 555, 'url(#glass)', 28, 13, 13) +
  rect(80, 18, '#090b0d', 9, 103, 21) +
  `<g fill="#eceaec">${text(143, 123, 55, '09:42', center)}${text(143, 151, 17, 'Tuesday, July 8', center)}</g>` +
  rect(97, 5, '#d5d5d5', 2, 95, 551)
const laptop =
  shadow(1050, 608, 29, 2) +
  rect(1050, 608, '#616467', 29) +
  rect(1050, 600, '#b4b8ba', 29) +
  rect(961, 324, '#71757a', 14, 46, 24) +
  repeat(70, (i) =>
    place(
      rect(62, 58, '#191b21', 7) +
        text(30, 33, 16, '1234567890QWERTYUIOPASDFGHJKLZXCVBNM'[i % 36], center + ' fill="#eee"'),
      53 + (i % 14) * 68,
      32 + Math.floor(i / 14) * 62,
      0,
    ),
  ) +
  rect(380, 220, '#838789', 10, 335, 362) +
  rect(375, 215, '#acb0b3', 9, 338, 365)
const pen =
  shadow(433, 31, 14, 0.85) +
  rect(433, 31, 'url(#glass)', 14) +
  rect(22, 31, '#baa579', 1, 126) +
  rect(109, 7, '#d8cdaf', 3, 21, 6) +
  '<path d="M427 2l39 13-39 13Z" fill="#96918a"/>'

// Print space is 360 × 200, centered at placement time.
const prints = [
  [
    '#12223b',
    '#fff',
    text(26, 50, 35, 'LYRA', bold) +
      text(26, 80, 35, 'VALE', bold) +
      text(27, 101, 13, 'DESIGN DIRECTOR') +
      text(27, 145, 12, '+1 415 555 0148') +
      text(27, 161, 12, 'lyra@veilpoint.example') +
      text(27, 177, 12, 'veilpoint.example') +
      repeat(3, (i) => `<path d="M${224 + i * 27} 41l20 40-20 40h15l20-40-20-40Z"/>`) +
      text(229, 151, 16, 'VEILPOINT', bold),
  ],
  [
    '#f8f6ef',
    '#303437',
    text(180, 64, 29, 'Elin Aster', center + ' font-family="serif"') +
      text(180, 90, 14, 'PORTRAIT PHOTOGRAPHER', center) +
      rect(230, 1, '#b39452', 0, 65, 111) +
      text(180, 141, 14, 'elin@astrolab.example', center) +
      text(180, 162, 14, '212 555 0131', center),
  ],
  [
    '#193b36',
    '#ffdaad',
    repeat(
      7,
      (i) =>
        `<circle cx="${99 - i * 4}" cy="100" r="${80 - i * 8}" fill="none" stroke="#efa963" stroke-width="3"/>`,
    ) +
      text(194, 76, 23, 'RINGWOOD', bold) +
      text(194, 104, 15, 'Mio Fern / Maker') +
      text(194, 158, 13, 'mio@ring.example'),
  ],
  [
    '#fae5bb',
    '#34152e',
    '<path fill="#de602e" d="M0 0h100v200H0Z"/><circle cx="50" cy="100" r="40"/>' +
      text(124, 58, 25, 'JUNO SHAW', bold) +
      text(124, 82, 15, 'Audio engineer') +
      text(124, 139, 15, 'juno@coda.example') +
      text(124, 162, 15, '+1 202 555 0186'),
  ],
  [
    '#681e34',
    '#f8eee9',
    text(27, 58, 24, 'TALA NORTH', bold) +
      text(27, 82, 15, 'Landscape architect') +
      text(27, 154, 14, 'tala@pinearc.example') +
      `<path d="M250 162V38L329 162Z" fill="#dd9e69"/><circle cx="309" cy="62" r="22"/>`,
  ],
  [
    '#f0f4f7',
    '#1e395d',
    rect(360, 51, '#235080', 0, 0, 149) +
      text(22, 53, 24, 'Clear Current', bold) +
      text(22, 90, 16, 'Evan Bay  /  Hydrology') +
      text(22, 180, 15, 'evan@clearcurrent.example', 'fill="white"') +
      repeat(
        4,
        (i) =>
          `<path d="M254 ${45 + i * 13}q20 -20 40 0t40 0" fill="none" stroke="#3884af" stroke-width="5"/>`,
      ),
  ],
].map(([paper, ink, art]) =>
  place(
    shadow(360, 200, 0, 0.55) + rect(360, 200, paper) + `<g fill="${ink}">${art}</g>`,
    -180,
    -100,
    0,
  ),
)

function desk(surface, random) {
  const paper = rect(1360, 1680, surface, 0, -200, -200)
  const wood = surface === '#ae7b52' || surface === '#71442d'
  const lines = repeat(wood ? 250 : 18, () => {
    const y = -260 + random() * 1900
    return `<path d="M-350 ${y}q250 ${random() * (wood ? 20 : 120)} 473 0t483 0t465 0t476 0" stroke-width="${random() * (wood ? 3 : 6)}" opacity="${random() * (wood ? 0.18 : 0.07)}"/>`
  })
  return (
    paper +
    `<g transform="rotate(${wood ? -9 : 31})" fill="none" stroke="#36291f">${lines}</g>
    <path d="M546 1510L1280 689V1510Z" fill="url(#glass)" stroke="#625c52" stroke-width="24"/>
    <path d="M525 1510L1280 665" stroke="#aba59a" stroke-width="6"/>`
  )
}

const layouts = [
  place(buds, -8, 407, -3) + place(graphite, 553, 422, 6, 0.95) + place(ivory, 306, 328, -8),
  place(laptop, -277, -226, 8) + place(phone, 695, 470, 14, 0.9) + place(pen, -106, 1119, -22),
  place(buds, 677, 299, 15) + place(graphite, 131, 939, -12, 1.04) + place(pen, -13, 687, 11),
  place(phone, 198, 205, -74, 1.04) + place(ivory, 346, 951, 14, 0.91) + place(buds, 15, 919, 9),
  place(laptop, 613, -22, 24, 0.94) +
    place(graphite, 43, 681, -84, 0.88) +
    place(pen, 172, 1115, -4),
  place(ivory, -116, 245, -17, 0.91) + place(graphite, 844, 26, 66) + place(buds, -96, 584, 6),
  place(buds, 581, 940, -18) + place(phone, 56, 691, -18, 1.05) + place(pen, 575, 806, -78),
  place(laptop, -572, 743, -14) + place(phone, 743, 532, -15) + place(ivory, 92, 169, -4, 0.9),
]
const surfaces = [
  '#efede5',
  '#ae7b52',
  '#485457',
  '#d4c4a8',
  '#71442d',
  '#a6bfc2',
  '#dbdad5',
  '#827877',
]

// Layout, surface, clockwise quarter-turns of the camera, then [print, cx, cy, width, angle].
const cases = [
  [0, 0, 0, [0, 437, 936.5, 356, 5]],
  [0, 0, 1, [1, 314, 944, 319, -19]],
  [0, 2, 0, [3, 552, 892, 383, 17]],
  [0, 5, 2, [0, 380, 954, 290, -9]],
  [0, 3, 0, [4, 455, 870, 425, 6]],
  [1, 1, 0, [5, 263, 754, 384, -25]],
  [1, 6, 3, [0, 321, 712, 333, 14]],
  [1, 4, 0, [2, 385, 740, 304, 77]],
  [2, 6, 2, [3, 355, 388, 394, -10]],
  [2, 4, 0, [1, 276, 365, 332, 32]],
  [2, 0, 1, [4, 372, 480, 298, -84]],
  [3, 2, 0, [5, 460, 660, 404, 11]],
  [3, 1, 3, [2, 432, 670, 361, -31]],
  [3, 7, 0, [0, 223, 598, 311, 85]],
  [4, 6, 0, [2, 594, 861, 404, -12]],
  [4, 1, 1, [1, 377, 817, 318, -29]],
  [5, 0, 0, [0, 513, 703, 281, 3]],
  [5, 7, 2, [5, 580, 896, 412, -24]],
  [5, 2, 0, [4, 427, 725, 338, 28]],
  [6, 3, 1, [2, 351, 329, 397, 8]],
  [6, 5, 0, [3, 291, 465, 378, -22]],
  [6, 0, 3, [0, 593, 233, 345, 175]],
  [7, 4, 0, [1, 346, 487, 317, -9]],
  [7, 6, 0, [5, 511, 463, 292, -2]],
  [0, 0, 0, [0, 254, 911, 323, 5], [1, 665, 871, 323, -11]],
  [2, 5, 1, [2, 285, 253, 356, 8], [3, 381, 529, 333, 6]],
  [3, 4, 0, [5, 229, 653, 331, -20], [4, 694, 738, 361, 23]],
  [5, 1, 3, [0, 389, 505, 301, -8], [5, 425, 859, 327, 22], [3, 763, 820, 284, 82]],
  [6, 2, 0, [1, 438, 300, 376, -4], [2, 313, 525, 368, -4]],
  [0, 0, 0],
  [1, 4, 3],
  [2, 6, 0],
  [3, 2, 2],
  [5, 0, 1],
]

// The plane-to-camera map is inverted for sampling and applied forward to the labels.
async function render([layout, surface, turns, ...cards], index) {
  let seed = index + 7265
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const ref = layout === 0 && surface === 0 && turns === 0
  const p = ref ? 0 : (random() - 0.5) * 0.00023
  const q = ref ? 0 : (random() - 0.5) * 0.00019
  const shear = ref ? -0.012 : (random() - 0.5) * 0.14
  const scale = ref ? 0.995 : 0.92 + random() * 0.08
  const truth = cards.map(([, cx, cy, span, angle]) => {
    const a = (angle * Math.PI) / 180
    return [
      [-180, -100],
      [180, -100],
      [180, 100],
      [-180, 100],
    ].map(([u, v]) => {
      const x = cx - 480 + ((u * Math.cos(a) - v * Math.sin(a)) * span) / 360
      const y = cy - 640 + ((u * Math.sin(a) + v * Math.cos(a)) * span) / 360
      const d = 1 + p * x + q * y
      const X = 480 + (x + shear * y) / d,
        Y = 640 + (scale * y) / d
      const [px, py] = [
        [X, Y],
        [1280 - Y, X],
        [960 - X, 1280 - Y],
        [Y, 960 - X],
      ][turns]
      return { x: px, y: py }
    })
  })
  const art = cards.map(([id, x, y, span, a]) => place(prints[id], x, y, a, span / 360)).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1360" height="1680" viewBox="-200 -200 1360 1680" font-family="Liberation Sans">
    ${defs}${desk(surfaces[surface], random)}${layouts[layout]}${art}</svg>`
  const board = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer()
  const rgb = new Uint8ClampedArray(960 * 1280 * 3)
  const stride = 1360 * 3,
    tilt = (random() - 0.5) * 0.00028
  let dst = 0
  for (let row = 0; row < 1280; row++) {
    const y = (row - 639.5) / scale
    for (let col = 0; col < 960; col++) {
      const x = col - 479.5 - shear * y
      const d = 1 - p * x - q * y
      const u = 679.5 + x / d,
        v = 839.5 + y / d
      const i = Math.floor(u),
        j = Math.floor(v),
        fx = u - i,
        fy = v - j
      let src = j * stride + i * 3
      const grain = (random() - 0.5) * 16
      const light = 1.025 + tilt * x - (x * x + y * y) * 0.00000029
      for (let c = 0; c < 3; c++, src++) {
        const top = board[src] * (1 - fx) + board[src + 3] * fx
        const bottom = board[src + stride] * (1 - fx) + board[src + stride + 3] * fx
        rgb[dst++] = ((1 - fy) * top + fy * bottom) * light + grain
      }
    }
  }
  const {
    data: bytes,
    info: { width, height },
  } = await sharp(rgb, { raw: { width: 960, height: 1280, channels: 3 } })
    .rotate(turns * 90)
    .jpeg({ quality: 82 + (index % 12) })
    .toBuffer({ resolveWithObject: true })
  const group = ['empty', 'single'][cards.length] || 'multi'
  const key = `desk-${group}-${String(index + 1).padStart(2, '0')}`
  return { key, bytes, truth, width, height }
}

/** Full card quads clockwise in print order, using the returned JPEG's pixel coordinates. */
export async function deskScenes() {
  const results = []
  for (const [index, scene] of cases.entries()) results.push(await render(scene, index))
  return results
}
