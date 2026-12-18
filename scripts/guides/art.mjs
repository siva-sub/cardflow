// Render offline, using the same local type and mark as the website.
import { readFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import sharp from 'sharp'
import QRCode from 'qrcode'

const themes = {
  install: ['#edf0ff', '#accef9', '#295bed', '#1c3989'],
  batch: ['#eff5ff', '#a7d6ff', '#295bf0', '#23418b'],
  local: ['#ebfff8', '#96dbca', '#00847b', '#105457'],
  language: ['#fff2eb', '#ffb6be', '#d44c5a', '#883052'],
  features: ['#f2edff', '#bab8ff', '#6757e4', '#33267e'],
  phone: ['#eff7ff', '#aecfff', '#2655ed', '#1137ad'],
  tools: ['#f4eeff', '#c1b6fa', '#704ade', '#43239d'],
  sheet: ['#ecfffb', '#9ee2d9', '#008378', '#075a5d'],
  files: ['#fff6eb', '#ffd1aa', '#ed693d', '#b33922'],
  vegas: ['#fff2dd', '#ffac92', '#c94449', '#862657'],
  bay: ['#effaff', '#a9d6fa', '#1478c7', '#19419b'],
}
const rect = (x, y, w, h, r, fill) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
const text = (x, y, s, size, fill = '#14203b', weight = 740) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" letter-spacing="-.035em" fill="${fill}">${s}</text>`
const at = (x, y, angle, scale, content) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${content}</g>`
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
const shadow = (content) => `<g filter="url(#shadow)">${content}</g>`
const check = `<circle r="27" fill="#09a77e" stroke="white" stroke-width="5"/><path d="M-11 0l8 8L12-8" fill="none" stroke="white" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/>`
const spark = `<path d="M0-23Q1-2 19 0Q1 2 0 23Q-1 2-19 0Q-1-2 0-23" fill="white"/>`
const avatar = (c) =>
  `<circle r="25" fill="${c}"/><circle cy="-6" r="8" fill="white"/><path d="M-14 13a14 12 0 0 1 28 0" fill="white"/>`
function card(c, name = 'Maya Chen') {
  return shadow(
    [
      rect(-137, -82, 274, 164, 13, 'white'),
      at(-99, -43, 0, 0.8, avatar(c)),
      text(-67, -42, name, 20),
      text(-67, -23, 'Northline Studio', 13, '#566781', 540),
      rect(-114, 5, 156, 8, 4, '#96abd0'),
      rect(-114, 24, 117, 8, 4, '#ced9eb'),
      rect(-114, 43, 97, 8, 4, '#ced9eb'),
      `<path d="M46 82L137 -9V68Q137 82 123 82Z" fill="${c}"/><path d="M80 82l57-56v14L95 82Z" fill="white" opacity=".55"/>`,
    ].join(''),
  )
}
function phone(c, d) {
  return [
    at(151, 258, -11, 0.89, card(d, 'Eli Chen')),
    at(442, 116, 13, 0.78, card('#12ad98', 'Alex Rossi')),
    at(
      300,
      185,
      7,
      1,
      shadow(
        [
          rect(-106, -174, 212, 348, 32, '#111f3f'),
          rect(-99, -167, 198, 334, 26, 'white'),
          rect(-36, -159, 72, 14, 8, '#111f3f'),
          text(-81, -106, 'Card scanner', 21),
          rect(-88, -87, 176, 146, 15, '#2b4168'),
          at(0, -14, 0, 0.48, card(c)),
          `<path d="M-55-61h-18v18M55-61h18v18M-55 33h-18v-18M55 33h18v-18" fill="none" stroke="#31e7bc" stroke-width="4" stroke-linecap="round"/>`,
          rect(-85, 80, 170, 60, 10, '#eff5ff'),
          at(-57, 110, 0, 0.68, avatar(c)),
          text(-31, 108, 'Maya Chen', 16),
          text(-31, 125, 'Northline Studio', 11, '#55698e'),
        ].join(''),
      ),
    ),
    at(427, 266, 0, 1.32, shadow(check)),
  ].join('')
}
function tools(c, d) {
  const tile = (x, y, r, accent, label, symbol) =>
    at(
      x,
      y,
      r,
      1,
      shadow(
        [
          rect(-81, -112, 162, 224, 17, 'white'),
          rect(-68, -98, 136, 130, 12, accent),
          at(0, -35, 0, 1, symbol),
          text(-55, 67, label, 20),
          rect(-55, 81, 88, 7, 3, '#d6e1ee'),
        ].join(''),
      ),
    )
  return [
    tile(
      143,
      186,
      -14,
      d,
      'Live Text',
      `<path d="M-31-18v-12h14m34 0h14v12m0 36v12H17m-34 0h-14V18M-16-11h32m-32 12h32m-32 12H4" stroke="white" stroke-linecap="round" stroke-width="5" fill="none"/>`,
    ),
    tile(455, 186, 14, '#e9603d', 'HubSpot', at(0, 0, 0, 1.6, avatar('#b6341a'))),
    tile(
      300,
      204,
      0,
      '#275aec',
      'Cardflow',
      `<g transform="rotate(-12)"><rect x="-45" y="-27" width="75" height="46" rx="8" fill="#b7d5ff"/></g>${rect(-34, -19, 77, 49, 8, 'white')}${rect(-21, -6, 49, 6, 3, '#275aec')}${rect(-21, 6, 32, 6, 3, '#275aec')}`,
    ),
  ].join('')
}
function sheet(c, d) {
  const grid = shadow(
    [
      rect(-191, -117, 382, 234, 16, 'white'),
      rect(-191, -117, 382, 51, 15, c),
      rect(-191, -92, 382, 26, 0, c),
      text(-167, -84, 'Full name', 17, 'white'),
      text(-11, -84, 'Company', 17, 'white'),
      text(123, -84, 'Scans', 17, 'white'),
      `<path d="M-25-66v183M106-66v183M-191-5h382M-191 56h382" stroke="#d8e6eb" stroke-width="2"/>`,
      ...['Maya Chen', 'Alex Rossi', 'Sam Green'].map((name, i) =>
        at(
          -167,
          i * 61 - 30,
          0,
          1,
          text(0, 0, name, 18) +
            rect(157, -10, 93 - i * 9, 9, 4, '#b0c9d1') +
            text(312, 0, i ? 1 : 2, 18, d),
        ),
      ),
    ].join(''),
  )
  return (
    at(325, 170, -5, 1, grid) + at(145, 263, 12, 0.78, card(c)) + at(491, 246, 0, 1.25, shadow(check))
  )
}
function files(c, d) {
  const doc = (x, y, r, label, color, inner) =>
    at(
      x,
      y,
      r,
      1,
      shadow(
        [
          rect(-99, -123, 198, 246, 16, 'white'),
          rect(-77, -97, 154, 127, 8, '#eef4ff'),
          inner,
          rect(-72, 52, 144, 49, 10, color),
          text(-39, 86, label, 28, 'white', 800),
        ].join(''),
      ),
    )
  return (
    doc(
      187,
      189,
      -9,
      '.VCF',
      '#2c60ee',
      at(0, -45, 0, 1.24, avatar('#2c60ee')) + rect(-42, 0, 84, 9, 4, '#9bb9eb'),
    ) +
    doc(
      415,
      187,
      9,
      '.CSV',
      '#117c70',
      repeat(3, (i) =>
        repeat(4, (j) => rect(-59 + i * 41, -81 + j * 25, 36, 20, 2, j ? '#afddd3' : '#198676')),
      ),
    ) +
    shadow(`<circle cx="300" cy="190" r="37" fill="${d}"/>${text(277, 199, 'VS', 29, 'white')}`)
  )
}
function conference(bay, c, d) {
  const buildings = [
    62, 79, 85, 40, 70, 94, 55, 54, 114, 65, 100, 154, 92, 143, 128, 97, 52, 133, 105, 149, 80,
  ]
  const skyline = buildings.map((h, i) => rect(i * 30, 325 - h, 25, h, 2, c)).join('')
  const badge = at(
    193,
    195,
    bay ? -9 : 9,
    1,
    `<path d="M-72-253L-37-109H37L72-253" fill="none" stroke="${d}" stroke-width="24"/>` +
      shadow(
        [
          rect(-112, -125, 224, 250, 18, 'white'),
          rect(-35, -112, 70, 13, 6, '#cfddee'),
          rect(-96, -83, 192, 81, 10, c),
          text(bay ? -68 : -77, -30, bay ? 'SINGAPORE' : 'LAS VEGAS', 29, 'white', 830),
          at(-65, 42, 0, 0.96, avatar(d)),
          text(-26, 41, 'Visitor', 24),
          rect(-26, 53, 103, 8, 4, '#cad8e9'),
          repeat(40, (i) => rect(-91 + i * 4.6, 83, i % 3 === 1 ? 1 : 3, 23, 0, d)),
        ].join(''),
      ),
  )
  const hotel = `<path fill="${d}" d="M322 276l11-132h33l16 132zm77 0 10-132h34l14 132zm77 0 11-132h33l12 132zM305 123Q415 111 559 118Q550 146 507 147H340Q317 147 305 123"/><path stroke="white" stroke-width="3" opacity=".6" d="M345 148l-5 79m80-79-5 79m85-79-4 79"/>`
  const wheel = at(
    435,
    173,
    0,
    1,
    `<circle r="99" fill="none" stroke="${d}" stroke-width="6"/>${repeat(16, (i) => at(0, 0, i * 22.5, 1, `<path d="M0 0V-99" stroke="${d}" stroke-width="2"/><circle cy="-99" r="8" fill="${d}"/>`))}<path d="M-53 139L0 0l53 139" stroke="${d}" stroke-width="10" fill="none"/><circle r="13" fill="white"/>`,
  )
  return `<circle cx="463" cy="120" r="80" fill="#fff6cd"/><g opacity=".36">${skyline}</g>${bay ? hotel : wheel}${rect(0, 310, 600, 65, 0, d)}${badge}${at(387, 274, -9, 0.95, card(c))}`
}
function batch(c, d) {
  const grid = at(
    300,
    187,
    -6,
    1,
    shadow(
      [
        rect(-217, -149, 434, 298, 25, d),
        ...[
          [-104, -62, c, 'Amy Chen'],
          [104, -62, '#08a17a', 'Kiran Das'],
          [-104, 62, '#eb6845', 'Eli Tan'],
          [104, 62, '#6453be', 'Jamie Ng'],
        ].map(([x, y, col, n]) => at(x, y, 0, 0.704, card(col, n))),
        `<path d="M-191-110h-19v18M191-110h19v18M-191 110h-19v-18M191 110h19v-18" fill="none" stroke="#6cffe4" stroke-width="4"/>`,
      ].join(''),
    ),
  )
  return grid + at(495, 271, 0, 1.42, shadow(check))
}
function local(c, d) {
  const safe = [
    `<rect x="-56" y="-102" width="112" height="150" rx="55" fill="none" stroke="${d}" stroke-width="26"/>`,
    rect(-98, -33, 196, 155, 21, c),
    `<circle cy="28" r="23" fill="white"/>`,
    rect(-10, 26, 20, 52, 9, 'white'),
  ].join('')
  return (
    at(263, 176, -11, 1.43, card(d)) +
    at(419, 221, 5, 0.9, shadow(safe)) +
    at(479, 309, 0, 0.91, shadow(check))
  )
}
function language(c, d) {
  const panel = (x, y, r, col, title, sub) =>
    at(
      x,
      y,
      r,
      1,
      shadow(
        [
          rect(-153, -96, 306, 192, 17, 'white'),
          at(-104, -41, 0, 1.15, avatar(col)),
          text(-57, -26, title, 43, col),
          text(-126, 34, sub, 24, d),
          rect(-126, 54, 134, 9, 4, '#c1cce1'),
          rect(50, 47, 78, 23, 11, col),
        ].join(''),
      ),
    )
  return (
    panel(207, 133, -10, c, '林欣怡', 'Lim Xin Yi') + panel(385, 243, 7, d, '박서연', 'Seo-yeon Park')
  )
}
function features(c, d) {
  const qr = QRCode.create('https://cardflow.work/guides/cardflow-features/', {
    errorCorrectionLevel: 'M',
  }).modules
  const glyph = repeat(qr.size, (y) =>
    repeat(qr.size, (x) => (qr.get(y, x) ? rect(x * 5, y * 5, 5, 5, 0, d) : '')),
  )
  const pdf = at(
    435,
    134,
    11,
    1,
    shadow(
      [
        rect(-90, -111, 180, 222, 15, 'white'),
        rect(-71, -89, 142, 66, 10, c),
        text(-41, -45, 'CSV', 39, 'white'),
        ...[1, 2, 3].map((n) => rect(-65, n * 25 - 15, 135, 10, 5, '#c6d6ea')),
      ].join(''),
    ),
  )
  return (
    pdf +
    at(
      249,
      214,
      -7,
      1,
      shadow(
        [
          rect(-181, -117, 362, 234, 19, 'white'),
          at(-150, -73, 0, 1, glyph),
          at(85, -46, 0, 1.52, avatar(c)),
          text(29, 25, 'Contact', 28, d),
          rect(32, 43, 107, 9, 4, '#b6cae0'),
          rect(32, 66, 69, 9, 4, '#b6cae0'),
        ].join(''),
      ),
    ) +
    at(431, 262, 0, 1.27, shadow(check))
  )
}
function install(c, d) {
  const icon = [
    rect(-44, -44, 88, 88, 22, '#285bed'),
    at(-7, -5, -12, 1, rect(-26, -18, 52, 36, 7, '#b5d6ff')),
    rect(-26, -14, 56, 39, 7, 'white'),
    rect(-16, -3, 36, 5, 2, c),
    rect(-16, 9, 19, 5, 2, c),
  ].join('')
  const desktop = shadow(
    [
      rect(-189, -104, 378, 228, 14, d),
      rect(-181, -95, 362, 204, 10, '#eaf4ff'),
      rect(-211, 120, 422, 18, 9, 'white'),
      rect(-54, 120, 108, 7, 3, '#c0d3ef'),
      at(-102, -29, -8, 0.7, card(c)),
      at(27, 18, 5, 0.9, card('#047d79', 'Alex Lee')),
    ].join(''),
  )
  const device = shadow(
    [
      rect(-74, -124, 148, 248, 24, '#111f3f'),
      rect(-68, -118, 136, 236, 19, '#fff'),
      rect(-24, -110, 48, 10, 5, '#111f3f'),
      at(0, -20, 0, 1, icon),
      text(-45, 57, 'Cardflow', 21, d),
      rect(-41, 78, 82, 8, 4, '#c0d3ef'),
    ].join(''),
  )
  return (
    at(270, 174, -4, 0.98, desktop) + at(446, 193, 8, 1.14, device) + at(490, 301, 0, 1.06, shadow(check))
  )
}
function art(kind) {
  const [bg, sky, c, d] = themes[kind]
  const scene = (
    { phone, tools, sheet, files, batch, local, language, features, install }[kind] ||
    ((c, d) => conference(kind === 'bay', c, d))
  )(c, d)
  return [
    `<svg viewBox="0 0 600 375" xmlns="http://www.w3.org/2000/svg" width="600" height="375">`,
    `<defs><linearGradient id="wash" x2=".83" y2="1"><stop stop-color="${bg}"/><stop offset="1" stop-color="${sky}"/></linearGradient>`,
    `<filter id="shadow" x="-70%" y="-70%" width="240%" height="260%"><feDropShadow dx="0" dy="10" stdDeviation="11" flood-color="${d}" flood-opacity=".2"/></filter></defs>`,
    rect(0, 0, 600, 375, 0, 'url(#wash)'),
    `<path d="M-45 205Q144 -66 310 109T666 39" fill="none" stroke="white" opacity=".8" stroke-dasharray="5 9" stroke-width="2"/>`,
    at(50, 104, 0, 0.8, spark),
    at(544, 244, 0, 0.65, spark),
    at(76, 83, 0, 0.4, spark),
    scene,
    `</svg>`,
  ].join('')
}

export async function draw(covers) {
  await mkdir('site/images/guides', { recursive: true })
  const font = (await readFile('site/images/dm-sans.woff2')).toString('base64')
  const mark = await readFile('site/images/mark.svg', 'utf8')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 })
    for (const { slug, kind, share, category } of covers) {
      const [bg, sky, c, d] = themes[kind]
      const basename = `site/images/guides/${slug || 'index'}`
      await page.setContent(
        [
          `<style>@font-face{font-family:DM;src:url(data:font/woff2;base64,${font});font-weight:100 1000} body{margin:0;color:#14203b;font-family:DM,sans-serif;background:linear-gradient(120deg,#fff 10%,${bg} 65%,${sky});}main{height:630px;display:flex;align-items:center;position:relative;overflow:hidden}aside{width:540px;padding-left:64px}header{display:flex;align-items:center;gap:12px;font-size:36px;letter-spacing:-2px;font-weight:800}header svg{width:54px;height:54px}h1{font-size:63px;line-height:1.04;letter-spacing:-.06em;font-weight:790;margin:18px 0 43px;text-wrap:balance}p{color:${d};font-size:21px;font-weight:790;letter-spacing:.11em;text-transform:uppercase;margin:55px 0 0}footer{font-weight:620;font-size:25px;color:#50617d}section{position:absolute;right:-32px;width:600px;clip-path:inset(0 round 28px);box-shadow:0 20px 80px ${d}33}svg{display:block}</style>`,
          `<main><aside><header>${mark} Cardflow</header><p>${category}</p><h1>${share}</h1><footer>cardflow.work/guides</footer></aside><section>${art(kind)}</section></main>`,
        ].join(''),
      )
      await page.evaluate(async () => {
        await document.fonts.ready
        const title = document.querySelector('h1')
        let size = 63
        while ((title.offsetHeight > 265 || title.scrollWidth > title.clientWidth) && size > 40)
          title.style.fontSize = --size + 'px'
      })
      const svg = page.locator('section svg')
      await page.addStyleTag({ content: 'section{right:0;clip-path:none}' })
      if (slug)
        await sharp(await svg.screenshot())
          .resize(960, 600)
          .webp({ quality: 91 })
          .toFile(`${basename}.webp`)
      await page.addStyleTag({ content: 'section{right:-32px;clip-path:inset(0 round 28px)}' })
      await sharp(await page.screenshot())
        .resize(1200, 630)
        .jpeg({ quality: 92, mozjpeg: true })
        .toFile(`${basename}.jpg`)
    }
  } finally {
    await browser.close()
  }
}
