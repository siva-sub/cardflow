// Fixed evaluation-only scenes. No training assets, app code, network or disk I/O.
import sharp from 'sharp'
import QRCode from 'qrcode'

const width = 1200,
  height = 810
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const text = (x, y, size, label, style = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" ${style}>${label}</text>`
const bold = 'font-weight="bold"'
const serif = 'font-family="Liberation Serif"'
const center = 'text-anchor="middle"'

// Use a real, scannable code and reserved contact details (.example, 555-01xx).
function qr() {
  const { size, data } = QRCode.create('mailto:sol@irisline.example').modules
  const cells = repeat(data.length, (i) =>
    data[i] ? `M${i % size} ${Math.floor(i / size)}h1v1h-1Z` : '',
  )
  return `<svg x="585" y="212" width="230" height="230" viewBox="-4 -4 ${size + 8} ${size + 8}">
    <path d="${cells}" fill="#0b224f"/></svg>`
}

// Each print is 840 x 480 before placement. The last design reads vertically.
const prints = {
  loom: [
    '#075451',
    '#fff8dc',
    `
    <path fill="#ff956d" d="M0 0h840v130Q660 5 477 110T0 81Z"/>
    ${repeat(6, (i) => `<path d="M0 ${102 + i * 11}q245 131 477 16t363 14" fill="none" stroke="#ffe8a6" stroke-width="4"/>`)}
    ${text(53, 302, 65, 'Kelp + Loom', serif)}
    ${text(54, 351, 30, 'Nori Bell  /  Textile designer')}
    ${text(54, 427, 30, 'nori@kelploom.example')}
    ${text(540, 427, 30, '212 555 0149', bold)}`,
  ],
  kiln: [
    '#fff2d9',
    '#842e21',
    `
    <path d="M0 0h271v480H0Z" fill="#c75130"/>
    <circle cx="136" cy="188" r="97" fill="#fdac75"/>
    <path fill="#fff2d9" d="M34 210h204a102 102 0 0 1-204 0M52 335h168v11H52Z"/>
    ${text(318, 98, 37, 'HALF MOON CERAMICS', bold)}
    ${text(318, 227, 66, 'Asha Quill', serif)}
    ${text(320, 272, 32, 'Potter and instructor')}
    ${text(320, 375, 32, '+1 415 555 0153')}
    ${text(320, 421, 32, 'asha@halfmoon.example')}`,
  ],
  jet: [
    '#d5fb30',
    '#18191a',
    `
    <path d="M480 0h63l-92 163h-63zm96 0h63l-92 163h-63zm96 0h63l-92 163h-63zM0 187h840v9H0Z"/>
    ${text(37, 135, 110, 'RUSH', bold)}
    ${text(41, 293, 53, 'Tao Crest', bold)}
    ${text(41, 347, 37, 'Bike courier')}
    ${text(41, 433, 33, 'tao@rushcycle.example', 'font-family="Liberation Mono"')}
    ${text(563, 433, 33, '646.555.0187', bold)}`,
  ],
  strings: [
    '#3e1429',
    '#ffebcb',
    `
    <rect x="21" y="21" width="798" height="438" stroke="#e7bd84" stroke-width="3" fill="none"/>
    ${repeat(4, (i) => `<path d="M60 ${95 + 12 * i}H780" stroke="#e7bd84" stroke-width="3"/>`)}
    <circle cx="420" cy="112" r="67" fill="#e7bd84"/>
    ${text(420, 142, 94, 'S', `${center} ${serif} fill="#3e1429"`)}
    ${text(420, 246, 58, 'Sable Violins', `${center} ${serif}`)}
    ${text(420, 299, 33, 'Mira Vale   ·   Luthier', center)}
    ${text(420, 394, 31, 'mira@sableviolin.example   /   503 555 0126', center)}`,
  ],
  solar: [
    '#fbfaff',
    '#182b57',
    `
    <circle fill="#ffbc25" cx="655" cy="240" r="158"/>
    <path fill="#182b57" d="M0 310L840 201v279H0Z"/>
    ${text(46, 91, 52, 'SUNSHIFT', bold)}
    ${text(46, 198, 46, 'Elio Moss')}
    ${text(47, 244, 31, 'Solar engineer')}
    <g fill="#fff">${text(47, 404, 33, 'elio@sunshift.example')}
    ${text(545, 404, 33, '720 555 0118')}</g>`,
  ],
  herb: [
    '#f6fcdf',
    '#245139',
    `
    ${repeat(7, (i) => `<path transform="translate(676 207) rotate(${i * 51})" fill="${i % 2 ? '#a7c23d' : '#32804d'}" d="M0 0Q75 -115 0 -152Q-47 -133 0 0"/>`)}
    <circle cx="676" cy="207" r="33" fill="#edab3f"/>
    ${text(51, 113, 64, 'Fieldfold', `${serif} ${bold}`)}
    ${text(51, 174, 38, 'Ivy Mere', bold)}
    ${text(51, 220, 34, 'Landscape architect')}
    ${text(51, 365, 32, '+1 (206) 555-0142')}
    ${text(51, 415, 32, 'ivy@fieldfold.example')}`,
  ],
  iris: [
    '#fff',
    '#0b224f',
    `
    <path fill="#0061da" d="M0 0h840v148H0Z"/>
    <path fill="#fff" d="M586 74q100-102 200 0q-100 102-200 0"/>
    <circle cx="686" cy="74" r="42" fill="#0061da"/>
    ${text(44, 98, 62, 'Irisline Optical', `${bold} fill="white"`)}
    ${text(44, 251, 54, 'Sol Finch', bold)}
    ${text(44, 302, 36, 'Optometrist')}
    ${text(44, 381, 33, '617 555 0198')}
    ${text(44, 430, 33, 'sol@irisline.example')}${qr()}`,
  ],
  audio: [
    '#2c216f',
    '#faf8ff',
    `
    ${repeat(40, (i) => `<rect x="${12 + 21 * i}" y="0" width="11" height="${33 + Math.abs(100 * Math.sin(i * 0.46) * Math.cos(i))}" fill="#ff72d4"/>`)}
    ${text(46, 231, 63, 'ECHO / NORTH', bold)}
    ${text(46, 303, 40, 'Zia West  ·  Sound editor')}
    ${text(46, 417, 31, 'zia@echonorth.example')}
    ${text(546, 417, 31, '312 555 0161')}`,
  ],
  ink: [
    '#ff4138',
    '#211811',
    `
    <path d="M0 0h840v319L0 187Z" fill="#fffaf7"/>
    ${text(43, 126, 90, 'Type Cabin', `${serif} ${bold}`)}
    <path d="M647 65h136v136H647Z" fill="none" stroke="#211811" stroke-width="8"/>
    ${text(715, 171, 119, 'T', `${serif} ${center}`)}
    ${text(43, 325, 40, 'Uma Rill   /   Printmaker', bold)}
    ${text(43, 422, 33, 'uma@typecabin.example')}
    ${text(536, 422, 33, '718 555 0173')}`,
  ],
  dune: [
    '#f4dec3',
    '#4c2c25',
    `
    <g transform="translate(0 480) rotate(-90)">
      <circle cx="240" cy="197" r="142" fill="#e78d52"/>
      <path d="M0 217Q240 140 480 325V383Q240 281 0 349Z" fill="#98513e"/>
      ${text(240, 489, 53, 'Dune Travel', `${serif} ${center}`)}
      ${text(240, 570, 38, 'Tess Park', `${bold} ${center}`)}
      ${text(240, 611, 31, 'Tour planner', center)}
      ${text(240, 732, 30, '510 555 0138', center)}
      ${text(240, 779, 29, 'tess@dune.example', center)}
    </g>`,
  ],
}

// Distractors also appear in scenes with cards: a receipt, notes, a keyboard and coffee.
const receipt = `<rect width="366" height="686" fill="#222" opacity=".2" x="9" y="7"/>
  <rect width="366" height="686" fill="#faf9ee"/>
  <g fill="#545451" font-family="Liberation Mono">
    ${text(183, 70, 32, 'MARKET NO. 8', center)}
    ${text(183, 120, 22, 'SALES RECEIPT', center)}
    ${repeat(7, (i) => text(23, 197 + i * 40, 20, ['Flour', 'Tea', 'Bread', 'Honey', 'Coffee', 'Milk', 'Ginger'][i]) + text(285, 197 + i * 40, 20, `${i + 1}.95`))}
    ${text(23, 513, 26, 'TOTAL')}${text(263, 513, 26, '34.65')}
    ${repeat(40, (i) => `<rect x="${50 + i * 7}" y="563" width="${1 + ((i * 3) % 5)}" height="65"/>`)}
  </g>`
const pencil = `<path fill="#000" opacity=".25" d="M-56 26L5 5H605V44H5Z"/>
  <path fill="#e7ce97" d="M-60 19L0 0H65V38H0Z"/>
  <path fill="#edab0d" d="M0 0H600V38H0Z"/><path fill="#fece3d" d="M0 5H600V22H0Z"/>
  <path fill="#363335" d="M-60 19L-38 12V26ZM552 0H567V38H552Z"/>`
const memo = `<rect x="6" y="9" width="361" height="360" fill="#222" opacity=".26"/>
  <path fill="#ffeb73" d="M0 0h360v306l-54 54H0Z"/><path fill="#e7ba53" d="M360 306h-54v54Z"/>
  <g fill="#2d456b" font-family="Liberation Serif" font-style="italic">
    ${text(42, 82, 43, 'To do')}${text(42, 158, 34, '1. Pick up prints')}
    ${text(42, 216, 34, '2. Edit cover')}${text(42, 274, 34, '3. Order paper')}
  </g>`
const keys = `<rect width="1010" height="400" rx="27" fill="#c8c6c3" stroke="#777" stroke-width="6"/>
  ${repeat(5, (row) => repeat(13, (col) => `<rect x="${20 + col * 75}" y="${15 + row * 75}" width="66" height="66" rx="8" fill="#282726"/>`))}
  <rect x="235" y="310" width="463" height="76" rx="8" fill="#272627" stroke="#c8c6c3" stroke-width="10"/>`
const cup = `<circle r="194" cx="13" cy="19" opacity=".25"/><circle r="190" fill="#ccc4ba"/>
  <circle r="183" fill="#e7e0da"/><rect x="87" y="-40" width="119" height="80" rx="31" fill="#f1ecea"/>
  <circle r="145" cx="7" cy="6" fill="#b7afa8"/><circle r="137" fill="#fcf7f1"/>
  <circle r="124" fill="#a56939"/><circle r="116" fill="#4f2919"/>
  <path d="M-91 55Q-114 -30 -62 -76" stroke="#ffe8be" stroke-width="9" opacity=".32" fill="none"/>`

const desks = {
  mist: '#ecebe4',
  slate: '#292c37',
  sand: '#bfa680',
  mat: '#17605b',
  oak: '#90522e',
  cloth: '#4a729d',
}
// Long strokes instead of tiled SVG patterns keep rasterization cheap.
function background(surface) {
  const paper = `<rect x="-240" y="-195" width="1680" height="1200" fill="${desks[surface]}"/>`
  const strokes = (path, color, thickness, opacity) =>
    `<path d="${path}" transform="rotate(-7)" fill="none" stroke="${color}" stroke-width="${thickness}" opacity="${opacity}"/>`
  const grid = (step) =>
    repeat(Math.ceil(2060 / step), (i) => {
      const pos = i * step - 460
      return `M-460 ${pos}H1600M${pos} -460V1250`
    })
  if (surface === 'mat') return paper + strokes(grid(30), '#bfe8cc', 1, 0.55)
  if (surface === 'cloth') return paper + strokes(grid(6), '#fff', 1.5, 0.1)
  if (surface === 'oak') {
    const grain = repeat(
      420,
      (i) =>
        `M-460 ${4 * i - 460}q150 ${Math.sin(i) * 24} 300 0t300 0t300 0t300 0t300 0t300 0t300 0`,
    )
    const seams = repeat(9, (i) => `M-460 ${196 * i - 425}H1600`)
    return paper + strokes(grain, '#29180e', 1, 0.3) + strokes(seams, '#29180e', 4, 0.25)
  }
  return paper
}

const place = (object, x, y, angle) =>
  `<g transform="translate(${x} ${y}) rotate(${angle})">${object}</g>`
const coffee = place(cup, 1080, 47, 45)
const notes = place(memo, -136, 475, 13)
const lead = place(pencil, 694, 778, -9)
const laptop = place(keys, -290, -285, -11)
const slip = place(receipt, 1122, 255, 11)

// Each row: desktop, props, then cards in painter's order (print, center x/y, long side, degrees).
// Whole rows share a camera, so touching edges stay coincident after projection.
const scenes = {
  negative: [
    ['oak', place(receipt, 388, 101, -8) + place(cup, 937, 336, 22)],
    ['mist', place(keys, 119, 99, 6) + place(pencil, 315, 702, -4)],
    ['cloth', place(memo, 172, 172, 12) + place(memo, 668, 316, -8) + coffee],
    ['mat', place(pencil, 277, 249, 34) + place(pencil, 468, 653, -33) + laptop],
    ['slate', place(receipt, 820, 26, 17) + place(memo, 53, 256, -9) + lead],
  ],
  single: [
    ['mist', '', ['iris', 593, 396, 905, -7]],
    ['oak', coffee, ['strings', 534, 410, 723, 19]],
    ['sand', laptop, ['dune', 687, 427, 626, 85]],
    ['slate', slip, ['audio', 465, 401, 590, -41]],
    ['cloth', notes, ['jet', 793, 345, 438, 158]],
    ['mat', lead, ['kiln', 511, 354, 534, -75]],
    ['oak', '', ['ink', 581, 405, 854, 6]],
  ],
  separate: [
    ['mist', coffee, ['herb', 323, 264, 500, -12], ['loom', 815, 546, 506, 17]],
    ['slate', '', ['jet', 384, 401, 580, 69], ['dune', 839, 377, 588, 94]],
    ['mat', laptop, ['solar', 328, 485, 492, 6], ['audio', 857, 357, 484, -6]],
    [
      'sand',
      lead,
      ['iris', 325, 225, 455, -8],
      ['strings', 337, 577, 421, 12],
      ['ink', 858, 374, 556, -63],
    ],
    [
      'cloth',
      '',
      ['loom', 328, 239, 455, -2],
      ['kiln', 848, 236, 465, 3],
      ['herb', 311, 560, 455, -1],
      ['solar', 837, 558, 456, 0],
    ],
    [
      'oak',
      '',
      ['jet', 244, 264, 320, 0],
      ['iris', 600, 264, 320, 0],
      ['ink', 956, 264, 320, 0],
      ['audio', 244, 532, 320, 0],
      ['herb', 600, 532, 320, 0],
      ['loom', 956, 532, 320, 0],
    ],
  ],
  touching: [
    ['sand', notes, ['jet', 369, 375, 462, 0], ['ink', 831, 375, 462, 0]],
    ['mist', lead, ['solar', 556, 249, 518, 0], ['iris', 556, 545, 518, 0]],
    ['mat', coffee, ['dune', 421, 418, 574, 90], ['kiln', 749, 418, 574, -90]],
    [
      'slate',
      '',
      ['audio', 390, 285, 420, 0],
      ['strings', 810, 285, 420, 0],
      ['iris', 390, 525, 420, 0],
      ['herb', 810, 525, 420, 0],
    ],
  ],
  overlap: [
    ['mist', lead, ['solar', 413, 279, 583, -13], ['iris', 757, 488, 582, 15]],
    ['cloth', '', ['loom', 748, 314, 620, -22], ['jet', 425, 507, 572, -9]],
    ['mat', notes, ['ink', 604, 272, 648, 8], ['herb', 620, 517, 626, -6]],
    ['oak', slip, ['kiln', 420, 455, 531, -27], ['strings', 688, 334, 568, 29]],
    ['slate', '', ['strings', 496, 403, 620, 83], ['audio', 754, 415, 597, -79]],
    ['sand', coffee, ['herb', 403, 398, 543, -49], ['dune', 660, 425, 559, 103]],
    ['mist', laptop, ['jet', 476, 477, 655, 171], ['kiln', 799, 311, 564, 14]],
    ['slate', lead, ['loom', 625, 261, 656, 1], ['ink', 655, 489, 672, 2]],
    ['oak', '', ['audio', 479, 439, 628, -11], ['iris', 758, 343, 500, 71]],
    ['cloth', coffee, ['dune', 784, 388, 552, 67], ['solar', 462, 450, 652, 17]],
    ['sand', notes, ['ink', 526, 329, 507, 37], ['jet', 774, 490, 482, 143]],
    ['mat', '', ['iris', 675, 385, 638, -11], ['herb', 406, 467, 592, 8]],
    [
      'oak',
      '',
      ['kiln', 334, 295, 468, -23],
      ['iris', 803, 315, 509, 22],
      ['loom', 605, 516, 557, 4],
    ],
    [
      'mist',
      coffee,
      ['audio', 324, 480, 486, 15],
      ['herb', 798, 506, 520, -17],
      ['jet', 589, 320, 478, -4],
    ],
    [
      'slate',
      lead,
      ['solar', 356, 351, 510, -55],
      ['strings', 824, 368, 556, 56],
      ['ink', 586, 448, 510, -1],
    ],
    [
      'mat',
      '',
      ['loom', 320, 358, 480, 12],
      ['kiln', 573, 464, 497, -9],
      ['audio', 843, 315, 478, 6],
    ],
    [
      'sand',
      slip,
      ['herb', 568, 224, 505, -1],
      ['jet', 444, 429, 512, -5],
      ['iris', 703, 580, 516, 5],
    ],
    [
      'cloth',
      notes,
      ['dune', 445, 346, 478, 90],
      ['solar', 750, 278, 521, -17],
      ['strings', 671, 542, 516, 18],
    ],
    [
      'mist',
      '',
      ['ink', 670, 503, 538, 11],
      ['iris', 344, 359, 475, 44],
      ['kiln', 775, 284, 483, -23],
    ],
    [
      'oak',
      coffee,
      ['strings', 382, 327, 474, 158],
      ['audio', 789, 470, 530, 28],
      ['herb', 577, 449, 441, -62],
    ],
  ],
}

function printCard([name, x, y, span, angle], lightSide) {
  const [paper, ink, art] = prints[name]
  const placed = (content) =>
    place(`<g transform="scale(${span / 840}) translate(-420 -240)">${content}</g>`, x, y, angle)
  const shadow = repeat(
    8,
    (i) =>
      `<rect x="${-2 * i}" y="${-2 * i}" width="${840 + 4 * i}" height="${480 + 4 * i}" rx="${2 * i}" opacity=".045"/>`,
  )
  const face = `<rect width="840" height="480" fill="${paper}"/><g fill="${ink}">${art}</g>`
  return `<g transform="translate(${6 * lightSide} 7)">${placed(shadow)}</g>${placed(face)}`
}

// Perspective across width and height, horizontal shear, vertical foreshortening.
const cameras = [
  [0.09, -0.03, 0.05, 0.95],
  [-0.06, 0.08, -0.03, 0.92],
  [0.035, 0.07, 0.02, 0.98],
  [-0.085, -0.055, 0.07, 0.88],
  [0.08, 0.05, -0.04, 0.93],
  [-0.03, -0.075, 0.04, 0.94],
  [0.055, -0.08, -0.055, 0.89],
  [-0.065, 0.045, 0.01, 0.97],
  [0.025, 0.03, -0.06, 0.96],
].map(([p, q, shear, scale]) => [p / 600, q / 405, shear, scale])

function corners([, cx, cy, span, angle], [p, q, shear, scale]) {
  const a = (angle * Math.PI) / 180
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const dx = (u * span) / 2,
      dy = (v * span * 2) / 7
    const x = cx - 600 + dx * Math.cos(a) - dy * Math.sin(a)
    const y = cy - 405 + dx * Math.sin(a) + dy * Math.cos(a)
    const d = 1 + p * x + q * y
    return { x: 600 + (x + shear * y) / d, y: 405 + (scale * y) / d }
  })
}

// Inverse-project pixel centers into an overscanned desktop, bilinearly sample,
// and add a light falloff and deterministic sensor grain before JPEG encoding.
function photograph(board, [p, q, shear, scale], seed) {
  const rgb = new Uint8ClampedArray(width * height * 3)
  const stride = 1680 * 3
  let dst = 0
  for (let row = 0; row < height; row++) {
    const y = (row + 0.5 - 405) / scale
    for (let col = 0; col < width; col++) {
      const x = col + 0.5 - 600 - shear * y
      const d = 1 - p * x - q * y
      const u = 839.5 + x / d,
        v = 599.5 + y / d
      const i = Math.floor(u),
        j = Math.floor(v)
      const fx = u - i,
        fy = v - j
      let src = j * stride + i * 3
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const grain = (seed / 2 ** 32 - 0.5) * 15
      const light = 1.02 - 0.00000032 * (x * x + y * y) - 0.00006 * x
      for (let channel = 0; channel < 3; channel++, src++) {
        const top = board[src] * (1 - fx) + board[src + 3] * fx
        const bottom = board[src + stride] * (1 - fx) + board[src + stride + 3] * fx
        rgb[dst++] = (top * (1 - fy) + bottom * fy) * light + grain
      }
    }
  }
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer()
}

/** Return JPEG buffers and full card quads, clockwise in print order, back to front. */
export async function challenge() {
  const result = []
  for (const [group, rows] of Object.entries(scenes)) {
    for (const [i, [surface, props, ...cards]] of rows.entries()) {
      const camera = cameras[result.length % cameras.length]
      const key = `${group}-${String(i + 1).padStart(2, '0')}`
      const truth = cards.map((card) => corners(card, camera))
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1680" height="1200"
        viewBox="-240 -195 1680 1200" font-family="Liberation Sans">
        ${background(surface)}${props}${cards.map((card) => printCard(card, i % 2 ? -1 : 1)).join('')}</svg>`
      const board = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer()
      const bytes = await photograph(board, camera, result.length + 1)
      result.push({ key, group, width, height, bytes, truth })
    }
  }
  return result
}
