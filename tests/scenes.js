import sharp from 'sharp'
import QRCode from 'qrcode'
import { mkdir, writeFile } from 'node:fs/promises'

export async function scenes() {
  await mkdir('test-results', { recursive: true })
  const width = 1800,
    height = 1300
  const out = 'test-results/'
  const sheet = [
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">`,
    '<rect width="100%" height="100%" fill="#795b45"/><rect x="55" y="54" width="1690" height="1192" fill="#e2e1db"/>',
    '<g fill="#535452" font-family="sans-serif" font-size="23">',
    '<text x="120" y="150" font-size="48">Quarterly review</text><text x="1100" y="145" font-size="26">backdrop@example.org</text>',
    ...Array.from(
      { length: 23 },
      (_, i) =>
        `<text x="110" y="${222 + i * 44}">Review the meeting agenda, the delivery dates and projections for this quarter. Printed notes are for internal discussion only.</text>`,
    ),
    '</g></svg>',
  ].join('')
  const svg = [
    '<svg width="1500" height="850" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#f9fbff"/>',
    '<rect width="1500" height="70" fill="#12514a"/><g font-family="sans-serif" font-size="54" fill="#193f3c">',
    '<text x="100" y="250" font-size="86" font-weight="bold">Alex Lee</text><text x="100" y="360">Software Engineer</text>',
    '<text x="100" y="470">Forest Labs</text><text x="100" y="655">alex@forest.example</text><text x="100" y="750">+44 20 7946 0123</text></g></svg>',
  ].join('')
  const qr = await QRCode.toBuffer(
    'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Alex Lee\r\nEMAIL:alex@forest.example\r\nEND:VCARD',
    { width: 440 },
  )
  const b = await sharp(Buffer.from(svg))
    .composite([{ input: qr, left: 982, top: 256 }])
    .png()
    .toBuffer()
  await writeFile(out + 'alex.png', b)
  const a = 'dist/sample.png'
  async function render(file, base, items) {
    const layers = []
    for (const [input, left, top, angle = 0] of items) {
      const pic = await sharp(input).resize(728).png().toBuffer()
      const turned = await sharp(pic).rotate(angle, { background: 'transparent' }).png().toBuffer()
      const shadow = await sharp(turned)
        .flatten({ background: '#50483f' })
        .linear(0.22)
        .blur(5)
        .png()
        .toBuffer()
      if (!angle) layers.push({ input: shadow, left: left + 5, top: top + 6 })
      layers.push({ input: turned, left, top })
    }
    await sharp(base)
      .composite(layers)
      .png()
      .toFile(out + file + '.png')
  }
  const desk = { create: { width, height, channels: 3, background: '#60584d' } }
  const pair = [
    [a, 118, 443],
    [b, 955, 443],
  ]
  await render('one', desk, [pair[0]])
  await render('other', desk, [[b, 118, 443]])
  await render('two', desk, pair)
  await render('angled', desk, [
    [a, 86, 342, 5],
    [b, 938, 510, -4],
  ])
  await render('document', Buffer.from(sheet), [])
  await render('paper', Buffer.from(sheet), pair)
  await render('paper-one', Buffer.from(sheet), [pair[0]])
  await render('grid', desk, [
    [a, 115, 162],
    [b, 955, 162],
    [b, 115, 720],
    [a, 955, 720],
  ])
}
