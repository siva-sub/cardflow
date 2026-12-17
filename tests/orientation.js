import { site } from './site.js'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import { extract } from '../src/contacts.js'
import { warpPerspective } from '@quannqit/doc-scanner'
import { locate } from '../src/regions.js'

await site(async (page, url) => {
  await page.goto(url)
  await page.evaluate(() => {
    window.reader = new Worker('./reader.js', { type: 'module' })
  })
  const check = async (file, label) => {
    const result = await page.evaluate(
      (encoded) =>
        new Promise((resolve, reject) => {
          window.reader.onmessage = (e) =>
            resolve({ lines: e.data.lines, qr: e.data.qr, error: e.data.error, degrees: e.data.degrees })
          window.reader.onerror = reject
          window.reader.postMessage({
            blob: new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
          })
        }),
      file.toString('base64'),
    )
    const fields = extract(result.lines, [])
    console.log(label, result.degrees || 0, fields.name, fields.email, result.qr.length)
    assert.ok(!result.error)
    assert.equal(fields.email, 'maya@northline.example')
    assert.equal(fields.name, 'Maya Chen')
    assert.equal(result.qr.length, 1)
  }
  for (const angle of [0, 90, 180, 270, 7, -9]) {
    const image = await sharp('dist/sample.png')
      .rotate(angle, { background: 'white' })
      .jpeg({ quality: 94 })
      .toBuffer()
    await check(image, angle)
  }
  // Inverse-map a projective trapezoid onto a dark table. Its top edge is shorter.
  const warped = await page.evaluate(async () => {
    const img = new Image()
    img.src = './sample.png'
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 1800
    c.height = 1200
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#3c3934'
    ctx.fillRect(0, 0, c.width, c.height)
    for (let y = 0; y < 810; y++) {
      const p = y / 810,
        t = (p * 1.22) / (1 + p * 0.22)
      ctx.drawImage(img, 0, t * 849, 1500, 1.2, 305 - 144 * p, 170 + y, 1180 + 260 * p, 1)
    }
    return c.toDataURL('image/png').split(',')[1]
  })
  const { data, info } = await sharp(Buffer.from(warped, 'base64'))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const image = { ...info, data },
    boxes = locate(image, null)
  assert.equal(boxes.length, 1)
  const flat = warpPerspective(image, boxes[0])
  const output = await sharp(flat.data, { raw: { width: flat.width, height: flat.height, channels: 4 } })
    .jpeg()
    .toBuffer()
  await check(output, 'perspective')
})
