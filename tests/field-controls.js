import sharp from 'sharp'
import { normalize } from '../src/contacts.js'

// These fictional layouts are independent of the COCO region labels. No vCards or QR overrides.
const people = [
  ['Amelia Hart', 'Silver Branch', 'Marketing Director'],
  ['MARCUS TAN', 'Saffron Design', 'Sales Manager'],
  ['Nina Reyes', 'North Peak', 'Founder'],
  ['Jordan Lee', 'Bright Cell Labs', 'Software Engineer'],
  ['ISABEL FERNANDES', 'Green Forest', 'Account Manager'],
  ['David King', 'Harbor Systems', 'Consultant'],
]

export async function fixtures() {
  const cards = []
  for (const [i, [name, company, title]] of people.entries()) {
    const email = `${['amelia', 'sales', 'nina', 'office', 'isabel', 'dking'][i]}@${['silver', 'studio', 'northpeak', 'bright', 'forest', 'hq'][i]}.example`
    const phone = `+1 415 555 013${i}`
    const expected = normalize({ name, company, title, email, phone })
    // x, baseline y, size. Rotate through heading-first, brand-first, split and centered styles.
    const layouts = [
      [
        [92, 162, 74],
        [92, 376, 50],
        [92, 242, 46],
        [92, 537, 44],
        [92, 615, 44],
      ],
      [
        [85, 292, 59],
        [85, 140, 77],
        [85, 363, 43],
        [85, 540, 42],
        [85, 605, 42],
      ],
      [
        [76, 218, 50],
        [720, 335, 46],
        [76, 295, 37],
        [76, 485, 37],
        [76, 557, 37],
      ],
      [
        [650, 297, 60],
        [650, 144, 68],
        [650, 370, 44],
        [650, 568, 41],
        [650, 634, 41],
      ],
    ]
    for (const [j, coords] of layouts.entries()) {
      const dark = j === 3
      const svg = [
        '<svg width="1300" height="730" xmlns="http://www.w3.org/2000/svg">',
        `<rect width="100%" height="100%" fill="${dark ? '#11293e' : '#fffcf9'}"/>`,
        `<rect x="${j === 2 ? 670 : 0}" width="${j === 2 ? 6 : 24}" height="100%" fill="#3560a1"/>`,
        ...[name, company, title, email, phone].map((value, k) => {
          const [x, y, size] = coords[k]
          const fill = dark ? '#ffffff' : k === 1 ? '#135981' : '#14202c'
          return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="DejaVu Sans" font-weight="${k === (j === 1 ? 1 : 0) ? 700 : 400}" text-anchor="${dark ? 'middle' : 'start'}">${value}</text>`
        }),
        '</svg>',
      ].join('')
      cards.push({
        bytes: await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer(),
        expected,
      })
    }
  }
  return cards
}
