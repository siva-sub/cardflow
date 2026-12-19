// Independent synthetic test images. All coordinates below live on a 900 × 1200 desk plane.
import sharp from 'sharp'

function random(seed) {
  let s = seed | 0
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
}
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const box = (x, y, w, h, r, fill, opacity = 1) =>
  `<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='${r}' fill='${fill}' opacity='${opacity}'/>`
const path = (d, stroke, w, opacity = 1) =>
  `<path d='${d}' stroke='${stroke}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round' fill='none' opacity='${opacity}'/>`
const dot = (x, y, r, fill, opacity = 1) =>
  `<circle cx='${x}' cy='${y}' r='${r}' fill='${fill}' opacity='${opacity}'/>`
const text = (
  x,
  y,
  s,
  t,
  c = '#303234',
  weight = 400,
  anchor = 'start',
  family = 'Liberation Sans',
) =>
  `<text x='${x}' y='${y}' font-family='${family}' font-size='${s}' font-weight='${weight}' fill='${c}' text-anchor='${anchor}'>${t}</text>`
const group = (x, y, a, s, content) =>
  `<g transform='translate(${x} ${y}) rotate(${a}) scale(${s})'>${content}</g>`
const g = (id) => `url(#${id})`
function grad(id, colors, axis = 'y') {
  const tag = axis === 'r' ? 'radialGradient' : 'linearGradient'
  const dir = axis === 'y' ? `x2='0%' y2='100%'` : axis === 'd' ? `x2='89%' y2='100%'` : ''
  return `<${tag} id='${id}' ${dir}>${colors
    .split(' ')
    .map((color, i, a) => `<stop offset='${i / (a.length - 1)}' stop-color='#${color}'/>`)
    .join('')}</${tag}>`
}
const defs = [
  grad('ivory', '797771 dbd9d1 f7f6ee efeee7 e9e8de dad9d1 bbbcb9 888984'),
  grad('black', '14151a 424247 333338 303036 26262a 17181c 0b0d10'),
  grad('steel', '43444a 808387 fbfefa b3b9b7 62656a 3f4148 818890'),
  grad('rubber', '88868a 4a494d 323137 2d2d30'),
  grad('pale', 'f8f8f4 e8e9e4 d2d3cd b1b2ae'),
  grad('lcd', '5f6c65 98a998 afbcab c1cabb a6b5a6', 'd'),
  grad('glass', '121b25 313140 06090e 18171b', 'd'),
  grad('screen', '163039 255462 849e9e e1b697 c18a7a 445161', 'd'),
  grad('red', 'c1523a a72b27 7a1919'),
  grad('case', '595342 0e1115 24272c 4d4b4b 030709'),
  grad('cord', 'aaaaa9 fefdf8 d1d1cc a2a1a0'),
  grad('coffee', '2a1813 271810 220f08 4d2515 865536', 'r'),
  grad('cup', '757475 a9a6a1 f8f6f1 eaeae8 c7c4bf 8f8989', 'r'),
  grad('pages', '908477 ddd7c6 f7efdc bfb8a5'),
  grad('floor', '68554a 382b24 251e1c 392d25', 'd'),
  grad('amber', 'ab6930 fde287 f0b341 b06829 894617'),
  grad('blue', '283b4c a0afbf 537696 1e3446 0d1a29'),
  grad('ink', '273543 132337 111c2e', 'd'),
  grad('night', '2e292f 211d25 161517', 'd'),
  grad('pine', '214346 17363b 0c2528', 'd'),
  grad('white', 'fffcf6 f4f1e9 e6e4db', 'd'),
  grad('cream', 'fff6de e8dfcc e1d8c5', 'd'),
  grad('ice', 'f1f5f4 e1eaed d5dcdf', 'd'),
].join('')

// Offset penumbra and narrow contact darkening. The shadow direction stays in desk coordinates.
function shadow(w, h, r, z, a) {
  const angle = ((61 - a) * Math.PI) / 180
  return repeat(13, (i) => {
    const b = (z * i * i) / 160,
      dx = Math.cos(angle) * (z + b) * 0.66,
      dy = Math.sin(angle) * (z + b) * 0.66
    return box(
      dx - b - w / 2,
      dy - b - h / 2,
      w + 2 * b,
      h + 2 * b,
      r + b,
      '#1a100b',
      0.085 - i * 0.0056,
    )
  })
}

function card(i, a) {
  const light = i >= 6,
    ink = light ? '#1c3344' : '#fffdfa',
    small = light ? '#283339' : '#dee2e5'
  const accent = [
    '#f7ad7d',
    '#9fd8c4',
    '#d5b58e',
    '#b5c7ed',
    '#efb45e',
    '#baadb1',
    '#864740',
    '#246b70',
    '#a14824',
    '#313e63',
  ][i]
  const stock = ['ink', 'night', 'pine', 'ink', 'night', 'ink', 'white', 'cream', 'ice', 'white'][i]
  const [first, last] = [
    'ELIO VARIN',
    'SOLA MARNE',
    'RUE KEST',
    'VEYA KORIN',
    'LYRA OLEN',
    'REN DALVA',
    'ZIA VALO',
    'TORI MEREL',
    'ALEK KIV',
    'KIRI DOVEN',
  ][i].split(' ')
  const role = [
    'Spatial Designer',
    'Studio Director',
    'Creative Lead',
    'Project Designer',
    'Design Director',
  ][i % 5]
  let s =
    shadow(360, 206, 1, 4, a) +
    box(-180, -100, 360, 205, 0, '#aca79d') +
    box(-180, -103, 360, 206, 0, g(stock))
  const right = i === 3 || i === 7,
    x = right ? -12 : -156,
    logo = right ? -99 : 110
  if (i === 6 || i === 9) {
    s +=
      box(-180, -103, 12, 206, 0, accent) +
      text(-150, -40, 26, first + ' ' + last, ink, 700, 'start', 'Liberation Serif')
    s += text(-149, -19, 13, role, accent, 700) + path('M-149 0 H150', accent, 1)
  } else {
    s +=
      text(x, -50, 31, first, ink, 700) +
      text(x, -22, 31, last, ink, 700) +
      text(x, -1, 12.5, role, small)
  }
  const lines = [
    `+1 202 555 01${13 + i * 7}`,
    `${first.toLowerCase()}@atelier${i}.example`,
    `atelier${i}.example`,
  ]
  lines.forEach((line, k) => {
    const y = 43 + k * 16
    s += dot(x + 3, y - 3.5, 2.4, accent) + text(x + 12, y, 11.8, line, small, 400)
  })
  if (i === 6 || i === 9) {
    s += text(151, 72, 18, 'ATELIER / 0' + i, accent, 700, 'end')
  } else {
    let mark =
      i % 2
        ? repeat(4, (j) => path(`M${j * 10 - 32} 12 l21 -34 l20 34`, accent, 3))
        : repeat(6, (j) =>
            group(0, 0, 60 * j, 1, path('M0 0 C-24 -8 0 -41 6 -18 Q10 -10 0 0', accent, 2.8)),
          )
    s += group(
      logo,
      -11,
      0,
      1,
      mark +
        text(0, 46, 12, 'A T E L I E R', ink, 700, 'middle') +
        text(0, 59, 7.7, 'D E S I G N   /   0' + i, small, 400, 'middle'),
    )
  }
  return s
}

function keycap(x, y, w, h, r, label, pale = false, power = false) {
  const labelColor = pale && !power ? '#323331' : '#f2f1ea'
  return (
    box(x - w / 2 - 1, y - h / 2 - 1, w + 3, h + 5, r + 1, '#121114', 0.65) +
    box(x - w / 2, y - h / 2, w, h, r, g(power ? 'red' : pale ? 'pale' : 'rubber')) +
    text(x, y + 3.8, 10.4, label, labelColor, 700, 'middle')
  )
}

function climate(a, dark) {
  let s =
    shadow(610, 190, 32, 27, a) +
    box(-305, -89, 610, 192, 33, dark ? '#0d0d0f' : '#797974') +
    box(-305, -95, 610, 190, 33, g(dark ? 'black' : 'ivory'))
  s += box(-286, -79, 568, 156, 25, dark ? '#37373b' : '#e6e5df', 0.44)
  s += box(-269, -72, 187, 144, 8, '#363934') + box(-263, -66, 175, 132, 5, g('lcd'))
  const lcd = '#323e35'
  s +=
    text(-251, -43, 12, 'COOL      AUTO      FAN', lcd, 700) +
    text(-246, 16, 66, dark ? '23' : '26', lcd, 400, 'start', 'DejaVu Sans') +
    text(-162, -13, 20, '°C', lcd, 700)
  s +=
    text(-249, 49, 14, 'ON    12:30     TIMER', lcd, 700) +
    repeat(4, (j) => box(-133 + j * 8, 14 - j * 6, 6, 7 + j * 6, 0, lcd))
  s += `<path d='M-259 -63 H-133 L-190 64 H-259Z' fill='white' opacity='.1'/>`
  const c = dark ? '#deddda' : '#484743'
  s +=
    keycap(-39, -41, 44, 35, 17, 'I / O', false, true) +
    keycap(-39, 23, 43, 28, 13, 'ECO', !dark) +
    text(-39, 53, 9, 'SLEEP', c, 700, 'middle')
  s +=
    dot(39, 0, 51, '#171515', 0.72) +
    dot(39, -1, 49, g(dark ? 'rubber' : 'pale')) +
    dot(39, -1, 25, dark ? '#1e1d20' : '#babbb8')
  s +=
    text(39, 4, 13, 'SET', c, 700, 'middle') +
    text(39, -30, 18, '+', c, 700, 'middle') +
    text(39, 42, 20, '−', c, 700, 'middle')
  ;['MODE', 'FAN', 'SWING', 'LOCK', 'TIMER', 'QUIET'].forEach((label, j) => {
    s += keycap(141 + (j % 2) * 65, -44 + Math.floor(j / 2) * 45, 53, 23, 10, label, !dark)
  })
  return (
    s +
    path('M247 -76 V76', c, 1, 0.55) +
    group(270, 0, -90, 1, text(0, 0, 14, 'AIRLUX', c, 700, 'middle'))
  )
}

function tv(a) {
  let s =
    shadow(637, 150, 39, 24, a) +
    box(-318, -69, 637, 150, 38, '#0b0b0e') +
    box(-318, -75, 637, 150, 38, g('black'))
  s += keycap(-279, -35, 36, 36, 18, 'I/O', false, true) + keycap(-279, 34, 35, 24, 10, 'TV')
  ;['1', '2', '3', '4', '5', '6', '7', '8', '9', '−', '0', '+'].forEach((n, j) => {
    s += keycap(-216 + Math.floor(j / 3) * 41, -44 + (j % 3) * 44, 31, 35, 10, n)
  })
  s +=
    dot(8, 0, 61, '#151517') +
    dot(8, -2, 57, g('rubber')) +
    dot(8, -2, 30, '#161619') +
    dot(8, -4, 26, g('black')) +
    text(8, 1, 13, 'OK', '#e4e4e3', 700, 'middle')
  s += repeat(4, (j) => group(8, -2, j * 90, 1, path('M-6 -40 L0 -46 L6 -40', '#ddd', 2)))
  s += repeat(4, (j) =>
    box(88, -58 + j * 32, 16, 25, 6, ['#b33936', '#8cad74', '#c5af36', '#4469a2'][j]),
  )
  ;['VOL', 'INFO', 'CH', 'EXIT', 'HOME', 'BACK', 'MENU', 'APP', 'GUIDE'].forEach((n, j) => {
    s += keycap(143 + Math.floor(j / 3) * 55, -43 + (j % 3) * 43, 45, 26, 9, n)
  })
  return s
}

function phone(a, lit) {
  let s =
    shadow(560, 278, 42, 20, a) +
    box(-280, -133, 560, 278, 41, '#141318') +
    box(-280, -139, 560, 278, 41, g('steel')) +
    box(-277, -136, 554, 272, 39, '#0d0e10')
  s += box(-266, -126, 532, 252, 29, g(lit ? 'screen' : 'glass'))
  if (lit) {
    s += group(
      0,
      0,
      -90,
      1,
      text(0, -124, 61, '19:42', '#fff', 400, 'middle') +
        text(0, -99, 14, 'Friday, May 23', '#fff', 400, 'middle') +
        box(-114, 10, 228, 81, 14, '#16161d', 0.54) +
        box(-104, 21, 34, 34, 6, g('blue')) +
        text(-62, 33, 12, 'Low Distance', '#fff', 700) +
        text(-62, 49, 10, 'Night signal', '#ddd') +
        path('M-102 69 H102', '#a8adaf', 3) +
        path('M-102 69 H-10', '#eee', 3) +
        dot(-10, 69, 4, 'white') +
        dot(-82, 207, 20, '#161619', 0.55) +
        dot(82, 207, 20, '#161619', 0.55) +
        text(-82, 211, 11, 'SOS', '#fff', 700, 'middle') +
        box(73, 200, 18, 14, 3, '#ccc') +
        dot(82, 207, 5, '#343438'),
    )
  }
  s +=
    box(248, -51, 5, 102, 2.5, '#ddd') +
    box(-258, -35, 19, 70, 9, '#080809') +
    dot(-249, 22, 6, '#24252c') +
    dot(-251, 21, 2, '#4c596a')
  return (
    s +
    `<path d='M-235 -126 H-111 L31 126 H-118Z M-83 -126 H-50 L88 126 H58Z' fill='white' opacity='.069'/>` +
    box(-99, -142, 72, 4, 2, g('steel'))
  )
}

function notebook(a, lined) {
  let s =
    shadow(712, 488, 15, 30, a) +
    box(-356, -223, 712, 488, 15, '#2a1d16') +
    box(-351, -239, 700, 498, 13, g('pages'))
  s += repeat(8, (i) => path(`M-344 ${239 + i * 2.2} h680`, '#776857', 0.75, 0.6))
  s +=
    box(-356, -244, 712, 488, 16, lined ? '#f5eedb' : '#613931') +
    box(-354, -243, 707, 483, 14, lined ? '#fff7de' : '#77524b', 0.47)
  if (lined) {
    s +=
      repeat(17, (i) => path(`M-346 ${-196 + 25 * i} H345`, '#8091a9', 1, 0.56)) +
      path('M-251 -240 V240', '#cc6f61', 1.6, 0.66)
    s +=
      text(-216, -151, 31, 'Field notes   /   03', '#4a5260', 400, 'start', 'Liberation Serif') +
      text(-212, -104, 17, '01    Materials   +   trials', '#4d5563') +
      text(-212, -54, 17, '02    Adjust scale', '#4d5563')
    s += repeat(
      16,
      (i) =>
        dot(-334, -216 + i * 29, 7, '#685b50') + box(-368, -219 + i * 29, 39, 7, 3, g('steel')),
    )
  } else {
    s += path('M-322 -241 V241', '#3f271e', 4, 0.62) + path('M-318 -241 V241', '#ae8770', 3, 0.56)
    s +=
      box(225, -246, 26, 491, 4, '#392723') +
      text(-242, -76, 64, 'ÉTUDES', '#d2b08a', 400, 'start', 'Liberation Serif') +
      text(-242, -36, 20, 'P A P E R    W O R K S', '#d1ae84', 700) +
      text(-242, 157, 25, 'No. 04', '#d1ae84', 400)
    s += repeat(17, (j) => path(`M${-205 + j * 20} 94 l39 -65`, '#d9b68d', 1.4, 0.7))
  }
  return s
}

function keyboard(a) {
  let s =
    shadow(1100, 408, 28, 25, a) +
    box(-550, -200, 1100, 412, 29, '#646568') +
    box(-550, -204, 1100, 408, 28, g('pale'))
  ;['1234567890−=', 'QWERTYUIOP[]', 'ASDFGHJKL;', 'ZXCVBNM,./'].forEach((row, j) => {
    const y = -151 + j * 76
    s += keycap(-492 + j * 12, y, 71 + j * 24, 66, 9, ['esc', 'tab', 'caps', 'shift'][j])
    ;[...row].forEach((n, i) => {
      s += keycap(-420 + i * 74 + j * 24, y, 65, 66, 8, n)
    })
    s += keycap(496, y, 76, 66, 9, ['del', '|', 'enter', 'shift'][j])
  })
  return (
    s +
    keycap(0, 153, 548, 65, 9, '') +
    repeat(6, (j) =>
      keycap((j >= 3 ? 316 : -496) + (j % 3) * 89, 153, 81, 65, 9, ['ctrl', 'opt', 'cmd'][j % 3]),
    )
  )
}

function cup(a) {
  let s =
    shadow(320, 320, 160, 43, a) +
    group(
      160,
      0,
      0,
      1,
      box(-10, -41, 86, 100, 28, '#1b1512', 0.45) +
        path('M-30 -46 H33 Q63 -46 63 -11 V11 Q63 44 33 44 H-30', '#c9c6c2', 30) +
        path('M-30 -49 H33 Q63 -49 63 -14 V8 Q63 41 33 41 H-30', '#f0ede3', 18),
    )
  s +=
    dot(0, 0, 161, g('cup')) +
    dot(0, 0, 151, '#f2efe9') +
    dot(0, 0, 145, g('cup')) +
    dot(2, 3, 136, g('coffee'))
  s +=
    path('M-133 2 A135 135 0 0 1 82 -105', '#fcfaf3', 6, 0.34) +
    path('M-109 -31 A116 116 0 0 1 -69 -90', '#ecdcd5', 13, 0.17)
  return (
    s +
    repeat(68, (i) =>
      dot(128 * Math.cos(i * i), 128 * Math.sin(i * i), (i % 4) + 0.5, '#e5b588', 0.45),
    )
  )
}

function pens(a, fat, blue) {
  const h = fat ? 66 : 38
  let s =
    shadow(472, h, h / 3, 13, a) +
    box(-237, -h / 2, 467, h, h / 4, g(fat ? 'ivory' : blue ? 'blue' : 'amber'))
  if (!fat)
    s +=
      `<path d='M-278 0 L-224 -18 V18Z' fill='url(#steel)'/>` +
      path('M-276 0 h-9', '#262027', 4) +
      repeat(7, (i) => box(-218 + i * 12, -19, 5, 38, 2, g('steel')))
  s +=
    box(83, -h * 0.54, 161, h * 1.08, 9, g(fat ? (blue ? 'blue' : 'black') : 'steel')) +
    box(70, -h / 2, 10, h, 1, g('steel'))
  s += box(35, -h * 0.38, 184, 10, 5, 'black', 0.56) + box(29, -h * 0.45, 189, 9, 5, g('steel'))
  return (
    s +
    text(
      fat ? -209 : -111,
      6,
      fat ? 19 : 10,
      fat ? 'BRUSH    /   05' : 'FLOW   •   0.7',
      blue && !fat ? '#e4ecef' : '#28262c',
      700,
    )
  )
}

function earbuds(black) {
  const color = black ? '#292a30' : '#dfdfd8',
    hi = black ? '#767880' : '#fafaf9',
    shade = black ? '#07070b' : '#93918e'
  const cable =
    'M-198 120 C-52 145 -110 -167 71 -103 S-72 168 -162 -9 S71 85 115 85 S235 -111 127 -32 C-69 133 -63 -177 -166 -127 M-77 16 C51 97 -18 183 110 158 S171 -128 34 -127 L-167 -86 C-256 -71 -175 54 -78 44 S112 -196 183 -125'
  let s = repeat(4, (j) => group(3 + j, 6 + j, 0, 1, path(cable, '#261c17', 10 + j * 3, 0.105)))
  s +=
    path(cable, shade, 10) +
    group(-0.7, -1, 0, 1, path(cable, color, 8)) +
    group(-1, -2, 0, 1, path(cable, hi, 2.3, 0.79))
  const bud =
    box(-15, -11, 35, 96, 15, '#271f14', 0.32) +
    box(-10, -7, 20, 83, 9, color) +
    box(-7, 17, 4, 55, 2, hi) +
    dot(2, 3, 33, shade) +
    dot(0, 0, 32, black ? g('black') : g('cup')) +
    box(-26, -10, 22, 31, 11, '#27272b') +
    box(10, -18, 6, 17, 3, '#454545')
  s += group(-203, -188, -28, 1, bud) + group(229, -178, 40, 1, bud)
  return (
    s +
    group(
      -206,
      119,
      9,
      1,
      box(-20, -11, 63, 22, 7, color) +
        box(-61, -5, 43, 10, 1, g('steel')) +
        repeat(3, (i) => box(-54 + i * 11, -5, 2, 10, 0, '#333')),
    )
  )
}

const props = {
  R: (a) => climate(a, false),
  D: (a) => climate(a, true),
  T: tv,
  P: (a) => phone(a, true),
  F: (a) => phone(a, false),
  B: (a) => notebook(a, false),
  L: (a) => notebook(a, true),
  K: keyboard,
  C: cup,
  N: (a) => pens(a, false, true),
  Y: (a) => pens(a, false, false),
  M: (a) => pens(a, true, false),
  H: (a) => pens(a, true, true),
  E: () => earbuds(false),
  W: () => earbuds(true),
}

// [surface, exposed corner, [center x, center y, angle, physical width, artwork][], props].
// Props use the same plane, but their last parameter is scale relative to the full-sized asset.
const scenes = [
  [
    0,
    2,
    [[381, 826, 12, 345, 0]],
    'T 778 212 34 1.1; R 570 357 -14 1; W 89 510 28 .88; Y 741 766 -61 .74',
  ],
  [
    1,
    1,
    [[593, 683, -17, 302, 6]],
    'B 45 218 56 .92; P 744 175 -51 .98; E 155 819 -19 .91; N 623 954 17 1',
  ],
  [
    2,
    0,
    [[481, 474, 6, 272, 1]],
    'L 874 33 28 .87; T 421 983 -37 1; D 476 860 21 1; H 92 379 82 .93',
  ],
  [
    3,
    2,
    [[277, 692, -23, 386, 7]],
    'F 722 498 67 1; R 366 124 8 .89; E 378 1105 -8 .85; M 103 393 -45 .85',
  ],
  [
    4,
    3,
    [[362, 404, 32, 317, 2]],
    'K 219 -24 -13 .93; W 715 655 72 .93; P 288 979 24 .91; Y 111 609 77 .68',
  ],
  [
    5,
    0,
    [[647, 834, 7, 352, 8]],
    'T 515 248 12 1; R 435 341 -20 1.12; F 62 814 81 .91; M 611 1095 -5 .82',
  ],
  [
    0,
    1,
    [[442, 594, -9, 462, 4]],
    'K 689 63 14 1; C 10 447 65 .97; H 658 334 -3 .66; T 588 1037 -24 1.15',
  ],
  [
    3,
    3,
    [[299, 330, 4, 362, 6]],
    'N 47 171 80 .88; D 603 747 -23 1.15; T 350 833 33 .96; E 40 989 -1 .89',
  ],
  [
    1,
    2,
    [[551, 746, 16, 294, 5]],
    'L 773 158 -20 1; Y 665 255 33 1; C 177 261 29 1; P 83 797 74 .94; N 406 1043 -3 .9',
  ],
  [
    2,
    1,
    [[624, 376, -32, 337, 0]],
    'C 66 209 43 1.02; W 121 619 65 .75; R 550 877 6 1; D 489 1002 -22 1',
  ],
  [
    4,
    0,
    [[338, 810, 18, 396, 9]],
    'F 718 209 -49 1.15; H 576 365 -28 .95; R 876 884 70 .94; W 94 462 26 .75',
  ],
  [
    5,
    3,
    [[338, 582, -11, 261, 3]],
    'K 124 26 4 1; P 761 689 80 1; N 311 805 16 .83; Y 300 852 14 .83; L 296 1283 -11 1',
  ],
  [
    0,
    0,
    [[603, 930, -8, 350, 2]],
    'R 535 346 28 1; T 580 196 -14 .95; W 195 591 22 1.03; C 53 1116 -55 .94',
  ],
  [
    3,
    3,
    [[290, 478, 19, 398, 1]],
    'P 201 36 -19 .91; N 692 392 69 1.2; L 752 978 10 1; H 587 932 15 .87; C 77 1082 46 1',
  ],
  [
    3,
    2,
    [[549, 575, -15, 445, 8]],
    'D 492 126 13 1; E 116 313 -18 .72; B 25 1043 25 1.06; Y 642 833 -26 .84',
  ],
  [
    2,
    0,
    [[472, 306, 24, 310, 4]],
    'T 72 606 78 1; P 551 756 38 1; C 815 1116 -111 .9; M 419 1042 2 .89',
  ],
  [
    4,
    1,
    [[353, 750, -27, 286, 6]],
    'N 104 400 80 .86; F 409 193 11 1; E 775 670 -19 .85; T 605 1124 -4 1',
  ],
  [
    5,
    2,
    [[335, 929, -4, 355, 0]],
    'R 298 266 -16 1; F 712 356 54 1; W 184 558 -31 .78; M 672 788 -63 .88',
  ],
  [
    1,
    3,
    [[531, 496, 11, 376, 5]],
    'C 145 119 -5 1; Y 529 189 -14 .74; N 132 687 65 1; P 586 997 -37 1.08',
  ],
  [
    0,
    1,
    [[519, 683, 35, 306, 7]],
    'R 515 157 4 .93; T 352 251 -16 .96; W 35 623 -18 .9; B 815 1114 -12 .9',
  ],

  [
    2,
    2,
    [
      [295, 582, 19, 319, 0],
      [563, 889, -11, 331, 9],
    ],
    'K 505 46 -8 1; N 810 469 -75 .95; W 115 1034 30 .85',
  ],
  [
    1,
    0,
    [
      [528, 346, -9, 330, 7],
      [352, 715, -19, 340, 2],
    ],
    'P 816 68 38 1; H 89 571 84 .88; R 456 1059 -7 1',
  ],
  [
    5,
    3,
    [
      [232, 445, -16, 272, 4],
      [619, 634, 26, 278, 1],
    ],
    'R 265 102 11 1; E 160 842 18 .76; T 611 1076 15 .98',
  ],
  [
    3,
    2,
    [
      [329, 636, 5, 376, 8],
      [330, 925, 9, 384, 6],
    ],
    'F 177 148 -25 1; D 747 530 78 1; N 363 373 -4 .82',
  ],
  [
    0,
    1,
    [
      [269, 781, -22, 305, 3],
      [647, 524, 8, 301, 0],
    ],
    'W 149 312 44 .92; T 653 116 12 .97; H 655 1019 34 .88',
  ],

  [0, 2, [], 'E 190 478 18 .93; T 667 188 29 1; R 548 353 -21 1.06; N 395 982 21 1'],
  [1, 0, [], 'B 755 100 28 .93; P 400 569 -28 1.06; Y 221 893 14 .98; E 772 997 23 .92'],
  [2, 1, [], 'K 325 165 -8 .99; C 103 648 38 .96; D 526 806 27 .98; R 438 958 -16 .99'],
  [3, 3, [], 'L 263 124 21 .88; M 730 360 83 1.12; P 512 748 21 1; W 246 1006 -30 .87'],
  [4, 0, [], 'T 694 298 55 .94; E 133 623 47 .89; H 437 689 23 .91; R 533 970 -17 1.03'],
  [5, 2, [], 'F 152 204 45 .91; R 581 480 -8 .97; W 117 1052 19 1.09; N 373 916 -29 1.06'],
]

function desk(surface, corner, rng) {
  const tones = ['#e4ded3', '#ba885c', '#c5c4bc', '#5c483d', '#8c9190', '#d2c5af']
  const wood = surface === 1 || surface === 3 || surface === 5
  let s = box(-400, -400, 1700, 2000, 0, tones[surface])
  const grain = repeat(wood ? 630 : 94, (i) => {
    const y = rng() * 2400 - 1200,
      alpha = rng() * (wood ? 0.13 : 0.075),
      col = rng() > 0.53 ? '#fff5e8' : '#452f21'
    if (wood)
      return path(
        `M-1300 ${y} q370 ${rng() * 14 - 7} 715 0 t715 0 t715 0 t715 0`,
        col,
        rng() ** 4 * 5 + 0.25,
        alpha,
      )
    let d = `M${rng() * 2400 - 1300} ${y}`
    for (let j = 0; j < 12; j++) d += ` l${rng() * 80} ${rng() * 55 - 18}`
    return path(d, col, 7, alpha * 0.49) + path(d, col, 0.8, alpha)
  })
  s += group(450, 600, wood ? [-14, 17, 76][(surface - 1) / 2] : -32, 1, grain)
  // A broad, oblique shadow and a streak of reflected window light.
  s += group(
    450,
    600,
    33 + rng() * 35,
    1,
    repeat(21, (j) => box(-1160, -1240, 710 + j * 16, 2480, 0, '#2f1e17', 0.009)) +
      repeat(18, (j) => box(40 + j * 8, -1150, 227, 2300, 0, '#fff7de', 0.005)),
  )
  const X = corner >= 2 ? 900 : 0,
    Y = corner === 1 || corner === 2 ? 1200 : 0
  let floor = `<path d='M-460 -460 H750 L-460 750Z' fill='url(#floor)'/>`
  floor +=
    path('M-460 745 L745 -460', '#554234', 23) +
    path('M-460 757 L757 -460', '#ab8d70', 12) +
    path('M-460 766 L766 -460', '#e9ddc8', 4)
  return s + `<g transform='translate(${X} ${Y}) scale(${X ? -1 : 1} ${Y ? -1 : 1})'>${floor}</g>`
}

async function render([surface, corner, cards, items], i) {
  const rng = random(0x41f7632d ^ ((i + 1) * 831789))
  const width = [900, 960, 810, 864, 930][i % 5],
    height = (width * 4) / 3,
    scale = width / 900
  const skew = rng() * 0.13 - 0.065,
    f = 0.89 + 0.14 * rng(),
    kx = (rng() - 0.5) * 0.00026,
    ky = (rng() - 0.5) * 0.0003
  const project = (x, y) => {
    const z = 1 + kx * x + ky * y
    return { x: scale * (450 + (x + skew * y) / z), y: scale * (600 + (f * y) / z) }
  }
  let svg = desk(surface, corner, rng)
  for (const str of items.split(';')) {
    const [id, ...p] = str.trim().split(' '),
      [x, y, a, s] = p.map(Number)
    svg += group(x, y, a, s, props[id](a))
  }
  const truth = cards.map(([cx, cy, a, w, style]) => {
    svg += group(cx, cy, a, w / 360, card(style, a))
    const c = (Math.cos((a * Math.PI) / 180) * w) / 360,
      s = (Math.sin((a * Math.PI) / 180) * w) / 360
    return [
      [-180, -103],
      [180, -103],
      [180, 103],
      [-180, 103],
    ].map(([x, y]) => project(cx - 450 + c * x - s * y, cy - 600 + s * x + c * y))
  })
  const W = 1380,
    H = 1740
  const source = Buffer.from(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='-240 -270 ${W} ${H}'><defs>${defs}</defs>${svg}</svg>`,
  )
  const data = await sharp(source).removeAlpha().raw().toBuffer()
  const raw = Buffer.allocUnsafe(width * height * 3)
  const light = 0.88 + 0.24 * rng(),
    warmth = 0.09 * rng() - 0.015,
    noise = 6 + rng() * 13,
    direction = rng() - 0.5
  // Inverse planar projection with bilinear reconstruction, lens falloff, lighting and sensor texture.
  let o = 0
  for (let row = 0; row < height; row++) {
    const v = ((row + 0.5) / scale - 600) / f
    for (let col = 0; col < width; col++) {
      const u = (col + 0.5) / scale - 450 - skew * v,
        d = 1 - kx * u - ky * v
      const x = W / 2 + u / d - 0.5,
        y = H / 2 + v / d - 0.5,
        ix = x | 0,
        iy = y | 0,
        dx = x - ix,
        dy = y - iy
      if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) throw Error('Desk bleed too small: ' + i)
      const q = 3 * (iy * W + ix),
        j = q + 3 * W
      const gain =
        light * (1.047 - (u * u + v * v) * 0.000000245 + u * 0.00041 * direction - v * 0.000083)
      const grain = (rng() + rng() - 1) * noise
      for (let channel = 0; channel < 3; channel++) {
        const t = q + channel,
          b = j + channel
        const value =
          ((1 - dx) * data[t] + dx * data[t + 3]) * (1 - dy) +
          ((1 - dx) * data[b] + dx * data[b + 3]) * dy
        raw[o++] = Math.max(
          0,
          Math.min(255, value * gain * (1 + (1 - channel) * warmth) + grain + 0.5),
        )
      }
    }
  }
  const bytes = await sharp(raw, { raw: { width, height, channels: 3 } })
    .blur(0.48 + rng() * 0.76)
    .jpeg({ quality: 73 + Math.floor(rng() * 19) })
    .toBuffer()
  return { key: `blind-${String(i + 1).padStart(2, '0')}`, bytes, truth, width, height }
}

export async function deskScenes() {
  const out = []
  for (const [i, scene] of scenes.entries()) out.push(await render(scene, i))
  return out
}
