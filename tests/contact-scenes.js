import sharp from 'sharp'

// Fictional contacts only. Indices 48–63 use a separate review layout and names.
const names = [
  'Nila Rao', 'Simon Lim', 'Minh Vo', 'Jade Cruz', 'Asha Nair', 'Isla Ong', 'Ravi Koh', 'Leo Aziz',
  'Mina Park', 'Elif Tran', 'Ivy Tan', 'Ari Noor', 'Neel Shah', 'Dan Wu', 'Ava Yap', 'Arun Das',
  'Nora Ng', 'Mai Lin', 'Kai Cook', 'Priya Lau', 'Amir Goh', 'Rina Gill', 'Jin Cho', 'Dion Ng',
  'Ezra Bell', 'Tara Miles', 'Cole Hart', 'Hana Petit', 'Lea Wolf', 'Alma Reid', 'Jules Hill', 'Suri Cole',
  'Maya Fox', 'Ray Kim', 'Dara Park', 'Evan Lo', 'Aria Wells', 'Ira Khan', 'Cora Ali', 'Levi Hall',
  'Ali Heng', 'Aya Neo', 'Sam Chia', 'Noor Low', 'Omar Yeo', 'Kim Rai', 'Jay Teo', 'Luis Mak',
  'Mira Sen', 'Felix Webb', 'Zara Chen', 'Dev Malik', 'Ada Price', 'Vera Holt', 'Ian Ames', 'Aliya Tay',
  'Ren Wong', 'Elsa Mo', 'Jae Song', 'Troy Diaz', 'Ann Li', 'Ida Finch', 'Niko Mori', 'Karim Leong',
]
const roles = [
  'Account Manager', 'Design Director', 'Senior Consultant', 'Sales Executive', 'Project Lead',
  'Product Designer', 'Managing Partner', 'Business Development Manager', 'Principal Engineer',
]
const international = [
  ['+44 20 7946 01', 'co.uk'], ['+1 202 555-01', 'com'], ['+61 2 5550 01', 'com.au'],
  ['+33 1 99 00 00 ', 'fr'], ['+49 30 23125 0', 'de'],
]

function scene(i) {
  const id = i % 64
  const group =
    id < 24 ? 'tiny' : id < 40 ? 'international' : id < 44 ? 'light' : id < 48 ? 'negative' : 'review'
  const review = group === 'review'
  const dark = group === 'tiny' || (group !== 'light' && id % 3 === 0)
  const stacked = !review && (dark || id % 4 === 1)
  const [first, last] = names[id].split(' ')
  const name = stacked ? `${first} ${last}`.toUpperCase() : names[id]
  const title = roles[i % roles.length]
  const [prefix, suffix] = group === 'international' || (review && id % 2)
    ? international[(i + 1) % international.length]
    : [id % 4 === 3 ? '+65 9555 01' : '+65 8555 01', 'sg']
  const contact = group !== 'negative'
  const number = contact ? prefix + String((i * 37 + 16) % 100).padStart(2, '0') : ''
  const local = [first, `${first}.${last}`, `${first[0]}${last}`, `${first}_${last}`][i % 4]
  const mail = ['ink', 'unit', 'arc'][i % 3]
  const email = contact ? `${local.toLowerCase()}@${mail}.example.${suffix}` : ''
  const website = contact ? `${i % 2 ? 'www.' : ''}fold.example.${suffix}` : ''

  const paper = dark ? ['#102642', '#202330', '#15383b'][i % 3] : '#faf8f0'
  const ink = dark ? '#ffffff' : '#172545'
  const accent = dark ? '#ffad78' : '#22777d'
  const font = ['Liberation Sans', 'Roboto', 'DejaVu Sans', 'Carlito'][i % 4]
  const point = review ? 9 : [9, 8.5, 9.5, 8, 10][i % 5]
  const text = (x, y, size, value, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}">${value}</text>`
  const heading = stacked
    ? text(26, 75, 17, first.toUpperCase(), 700) + text(26, 91, 17, last.toUpperCase(), 700)
    : text(19, review ? 62 : 49, review ? 16 : 20, name, 700)
  const labels = review ? ['Tel:', 'Mail:', 'Web:'] : dark || i % 2 ? ['M', 'E', 'W'] : ['Mobile', 'Email', 'Web']
  const details = contact
    ? [number, email, website].map((s, j) => `${labels[j]}  ${s}`)
    : ['Ref. 2026-01-28', 'Studio @ Example Yard', ['Phase 2', '#04-15', '9 AM - 6 PM', 'Room 08.12'][i % 4]]
  const x = review ? 161 : stacked ? 26 : 19
  const y = review ? 64 : stacked ? 126 : 95
  const step = stacked ? 12 : 16
  const mark = review ? 18 : 247
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1420" height="800" viewBox="0 0 355 200">
    <rect width="355" height="200" fill="${paper}"/>
    <g transform="translate(${mark} ${review ? 120 : 32})" fill="${accent}">
      <path d="M0 0H72L36 36Z M0 8L32 40L0 72Z"/><path opacity=".5" d="M72 9L9 72H72Z"/>
    </g>
    <g font-family="${font}, sans-serif" fill="${ink}" xml:space="preserve">
      ${heading}${text(stacked ? 26 : 19, stacked ? 107 : review ? 80 : 66, review ? 8.5 : 10, title)}
      ${details.map((s, j) => text(x, y + step * j, point, s)).join('')}
      ${text(x, 172, 8, '17 Sample Way, #05-09')}${text(x, 183, 8, 'Atrium @ Example Quay 000000')}
      ${review ? '' : text(247, 126, 12, 'FOLD LAB', 700)}
    </g></svg>`
  const phone = number.replace(/[^+0-9]/g, '')
  return { svg, fields: { key: `contact-${i}`, name, title, phone, email, website, group } }
}

export async function contactScenes(count = 64) {
  const scenes = []
  for (let i = 0; i < count; i++) {
    const { svg, fields } = scene(i)
    const widths = fields.group === 'tiny' ? [355, 340, 385, 420, 355] : [500, 680, 380, 800, 460, 355]
    const image = sharp(Buffer.from(svg)).resize(widths[i % widths.length])
    if (i % 4 === 2 || i % 7 === 3) image.blur(i % 2 === 0 ? 0.5 : 0.65)
    const bytes = await image.jpeg({ quality: [92, 80, 88, 72, 95, 85, 76][i % 7] }).toBuffer()
    scenes.push({ ...fields, bytes })
  }
  return scenes
}
