import sharp from 'sharp'

// Fixed blind holdout. Each stack is ordered back to front; x, y are centres.
const stacks = [
  [
    [410, 310, 540, -14],
    [763, 468, 507, 22],
  ],
  [
    [760, 285, 518, 12],
    [446, 464, 556, -5],
  ],
  [
    [570, 274, 580, -6],
    [600, 510, 600, 9],
  ],
  [
    [337, 427, 450, 27],
    [598, 294, 460, -12],
    [858, 496, 452, 4],
  ],
  [
    [475, 472, 543, -24],
    [793, 343, 531, -7],
  ],
  [
    [470, 313, 472, 5],
    [681, 441, 478, -16],
  ],
  [
    [485, 378, 555, -71],
    [713, 390, 534, 8],
  ],
  [
    [401, 262, 455, -12],
    [789, 306, 474, 23],
    [553, 508, 488, -11],
  ],
  [
    [493, 520, 493, 17],
    [552, 311, 496, 18],
  ],
  [
    [393, 325, 570, -23],
    [774, 466, 608, 13],
  ],
  [
    [768, 413, 553, -24],
    [370, 359, 540, -8],
  ],
  [
    [813, 510, 493, -12],
    [393, 480, 485, 20],
    [618, 298, 480, 11],
  ],
  [
    [583, 292, 620, 11],
    [601, 517, 599, -6],
  ],
  [
    [756, 523, 504, 21],
    [558, 325, 468, -15],
  ],
  [
    [406, 443, 534, 10],
    [751, 385, 520, -60],
  ],
  [
    [316, 333, 458, -23],
    [839, 298, 460, 9],
    [550, 462, 453, -14],
  ],
  [
    [688, 372, 638, 28],
    [417, 454, 611, 2],
  ],
  [
    [380, 435, 529, -16],
    [783, 391, 558, 5],
  ],
  [
    [511, 391, 425, 36],
    [725, 452, 435, -36],
  ],
  [
    [857, 390, 475, -12],
    [401, 452, 442, 13],
    [575, 298, 436, 17],
  ],
]

const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const box = (x, y, w, h, fill, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const text = (x, y, n, str, bold = 400) =>
  `<text x="${x}" y="${y}" font-size="${n}" font-weight="${bold}">${str}</text>`
const at = (svg, x, y, angle, scale = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${svg}</g>`
const shadow = (w, h, r = 0) =>
  repeat(6, (i) => box(3 - i, 6 - i, w + i * 2, h + i * 2, '#16131912', r + i))

// Brand, department, stock, ink and spot colour. All contacts are placeholders.
const brands = [
  ['Skylark', 'Sound production', '#11204a', '#fff7ed', '#256dc6'],
  ['Pebble', 'Garden design', '#fff9ef', '#162d25', '#448359'],
  ['Loft 8', 'Architects', '#f4ece3', '#381a14', '#bd452d'],
  ['Meter', 'Logistics', '#202329', '#fcfaf3', '#d54e2a'],
  ['Vesper', 'Editorial studio', '#ead5cc', '#481320', '#9a4462'],
  ['Orbit', 'Systems lab', '#fefefe', '#242049', '#454e97'],
  ['Aster', 'Ceramics', '#154846', '#fcf2df', '#398581'],
  ['Bend', 'Bike repair', '#ffcf56', '#212423', '#714520'],
  ['Cove', 'Travel services', '#f7fcff', '#212332', '#007c99'],
]

function print(id) {
  const [brand, dept, stock, ink, spot] = brands[id % brands.length]
  const url = brand.toLowerCase().replace(' ', '') + '.example'
  const style = id % 5
  const logo = repeat(3, (i) => `<path d="M${10 * i} 0 l12 -30h7l-12 30z"/>`)
  const details =
    text(0, 0, 16, `+1 202 555 01${10 + id}`) +
    text(0, 23, 16, `desk@${url}`) +
    text(0, 46, 16, `www.${url}`)
  const title = text(0, 0, 42, brand, 700) + text(1, 26, 18, dept)
  const artwork = [
    box(0, 0, 500, 88, spot) +
      `<g fill="white">${at(logo, 28, 58, 0)}${text(92, 61, 49, brand, 700)}</g>` +
      text(30, 151, 24, dept, 700) +
      at(details, 30, 197, 0),
    box(0, 0, 158, 290, spot) +
      `<g fill="white">${at(logo, 42, 170, 0, 1.8)}</g>` +
      at(title, 190, 85, 0) +
      at(details, 193, 192, 0),
    text(27, 94, 73, brand.toUpperCase(), 900) +
      box(33, 119, 430, 4, spot) +
      text(33, 176, 19, dept, 700) +
      at(details, 275, 176, 0),
    `<g font-family="serif">${at(title, 36, 75, 0)}${at(details, 39, 195, 0)}</g>` +
      dot(400, 203, 67, spot) +
      dot(385, 180, 40, stock),
    box(0, 0, 15, 290, spot) +
      at(title, 42, 81, 0) +
      at(details, 45, 192, 0) +
      `<g fill="${spot}">${at(logo, 381, 104, 0, 2)}</g>`,
  ]
  return shadow(500, 290) + box(0, 0, 500, 290, stock) + `<g fill="${ink}">${artwork[style]}</g>`
}

function card([x, y, w, degrees], id, truth) {
  const radians = (degrees * Math.PI) / 180
  const a = (w / 500) * Math.cos(radians),
    b = (w / 500) * Math.sin(radians)
  truth.push(
    [
      [-250, -145],
      [250, -145],
      [250, 145],
      [-250, 145],
    ].map(([u, v]) => ({ x: x + a * u - b * v, y: y + b * u + a * v })),
  )
  return at(`<g transform="translate(-250 -145)">${print(id)}</g>`, x, y, degrees, w / 500)
}

// Desk objects. The eight negatives use larger, more central arrangements.
const mug =
  box(65, -29, 112, 56, '#dfdbd2', 18) +
  dot(8, 11, 133, '#13131355') +
  dot(0, 0, 129, '#f5f4ee') +
  dot(0, 0, 114, '#bfb9b1') +
  dot(1, 2, 109, '#875333') +
  dot(5, 3, 102, '#492817')
const pen =
  shadow(440, 30, 13) +
  box(0, 0, 415, 30, '#28292f', 12) +
  box(25, 3, 360, 6, '#747884', 3) +
  box(123, 0, 8, 30, '#b8b9be') +
  `<path fill="#a6a6ab" d="M407 0l48 15-48 15z"/>`
const memo =
  shadow(286, 286) +
  box(0, 0, 286, 286, '#fff094') +
  text(25, 55, 27, 'To do:') +
  ['Flowers', 'Paint', 'Lunch'].map((v, i) => text(39, 109 + i * 53, 22, '–  ' + v)).join('')
const pad =
  shadow(455, 575) +
  box(0, 0, 455, 575, '#fffbf2') +
  box(61, 0, 2, 575, '#df9a8a') +
  repeat(
    16,
    (i) => box(0, 68 + i * 32, 455, 1, '#95bad2') + box(-17, 34 + i * 33, 43, 7, '#63666a', 3),
  )
const ruler =
  shadow(650, 68) +
  box(0, 0, 650, 68, '#cca064') +
  repeat(
    101,
    (i) =>
      box(21 + 6 * i, 0, 2, i % 5 ? 13 : 25, '#503319') +
      (i % 10 ? '' : text(17 + i * 6, 49, 15, i / 10)),
  )
const keys =
  shadow(860, 332, 20) +
  box(0, 0, 860, 332, '#c2c3c6', 20) +
  repeat(52, (i) =>
    at(
      box(0, 0, 57, 65, '#24262b', 6) +
        `<g fill="white">${text(19, 39, 19, '1234567890-=+QWERTYUIOP[]|ASDFGHJKL:;{}ZXCVBNM?!,./*'[i])}</g>`,
      18 + (i % 13) * 64,
      21 + Math.floor(i / 13) * 74,
      0,
    ),
  )
const slip =
  shadow(251, 606) +
  box(0, 0, 251, 606, '#f6f5eb') +
  text(58, 56, 30, 'Market', 700) +
  repeat(
    13,
    (i) =>
      text(21, 111 + i * 27, 15, `Item #${101 + i}`) + text(185, 111 + i * 27, 15, `${i + 2}.00`),
  ) +
  text(23, 485, 19, 'TOTAL           104.00', 700) +
  repeat(40, (i) => box(28 + i * 5, 523, 1 + (i % 4), 50, '#222'))

const clutter = [
  [
    [pad, 260, 118, -11],
    [pen, 618, 139, 65],
    [mug, 963, 499, -27],
  ],
  [
    [keys, 74, 5, 5],
    [memo, 694, 419, -13],
    [pen, 99, 485, 23],
  ],
  [
    [slip, 392, 54, 16],
    [mug, 937, 240, 14],
    [ruler, 462, 552, 8],
  ],
  [
    [pad, 830, -26, 31],
    [ruler, 61, 145, 48],
    [memo, 436, 312, 6],
  ],
  [
    [keys, 164, 304, -14],
    [slip, 836, 24, -18],
    [pen, 270, 700, -12],
  ],
  [
    [memo, 390, 140, 31],
    [memo, 662, 447, -21],
    [mug, 230, 631, -94],
  ],
  [
    [pad, 256, 404, -42],
    [slip, 657, 65, 12],
    [pen, 213, 518, -29],
  ],
  [
    [ruler, 459, 551, -25],
    [keys, -146, -40, 16],
    [mug, 849, 587, 32],
  ],
]

function desk(i) {
  const wood = i % 3 === 0
  const colour = [
    '#95634b',
    '#909698',
    '#262934',
    '#d6aa7d',
    '#52706b',
    '#e3ded8',
    '#6c4a34',
    '#aabac7',
  ][i % 8]
  const texture = wood
    ? repeat(
        182,
        (j) =>
          `<path d="M0 ${j * 4.6}q371 ${(j % 21) - 10} 1200 ${j % 15}" stroke="#331e1020" stroke-width="${1 + (j % 3)}" fill="none"/>`,
      )
    : ''
  const edges = [
    at(mug, 43, 45, 30),
    at(pen, 1167, 182, 109),
    at(pad, 962, 625, -19),
    at(keys, -170, -228, 6, 0.81),
    at(ruler, 0, 735, -9),
    at(memo, 901, -124, 14),
    at(slip, 16, 344, 8, 0.86),
    at(mug, 1098, 752, -127),
  ]
  const props = stacks[i]
    ? edges[i % 8] + edges[(i + 3) % 8]
    : clutter[i - stacks.length].map((args) => at(...args)).join('')
  return box(0, 0, 1200, 810, colour) + texture + props
}

export async function audit() {
  const scenes = [],
    width = 1200,
    height = 810
  for (let i = 0; i < stacks.length + clutter.length; i++) {
    const truth = [],
      group = stacks[i] ? 'overlap' : 'negative'
    const art = (stacks[i] || [])
      .map((pose, j) => card(pose, (i * 7 + j * 11) % 45, truth))
      .join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="Liberation Sans, sans-serif">
      <linearGradient id="light" x2="${i % 2 ? 1 : 0}" x1="${i % 2 ? 0 : 1}" y2="1">
        <stop stop-color="white" stop-opacity=".12"/><stop offset="1" stop-color="#241811" stop-opacity=".23"/>
      </linearGradient>${desk(i)}${art}${box(0, 0, width, height, 'url(#light)')}</svg>`
    const pixels = await sharp(Buffer.from(svg))
      .removeAlpha()
      .blur(0.45 + (i % 4) * 0.17)
      .raw()
      .toBuffer()
    let seed = 347 + i
    for (let p = 0; p < pixels.length; p += 3) {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0
      const grain = seed >> 28
      for (let k = p; k < p + 3; k++) pixels[k] = Math.min(255, Math.max(0, pixels[k] + grain))
    }
    const bytes = await sharp(pixels, { raw: { width, height, channels: 3 } })
      .jpeg({ quality: 79 + (i % 15) })
      .toBuffer()
    scenes.push({ key: `audit-${group}-${i + 1}`, group, width, height, bytes, truth })
  }
  return scenes
}
