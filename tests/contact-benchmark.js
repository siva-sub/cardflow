// Run after building. --mild repeats the 64 layouts after shrinking and re-encoding.
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { extract } from '../src/contacts.js'
import { site } from './site.js'
import { contactScenes } from './contact-scenes.js'

const mild = process.argv.includes('--mild')
const rows = await contactScenes()
const exact = { name: 0, title: 0, phone: 0, email: 0, website: 0 }
const empty = rows.filter((r) => !r.phone).length
await site(async (page, url) => {
  await page.goto(url)
  await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.context().setOffline(true)
  await page.evaluate(() => {
    window.reader = new Worker('./reader.js', { type: 'module' })
  })
  for (const { bytes, ...truth } of rows) {
    const image = mild
      ? await sharp(bytes).resize(355).blur(0.55).jpeg({ quality: 78 }).toBuffer()
      : bytes
    const { lines, qr, error } = await page.evaluate(
      (s) =>
        new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Reader timeout')), 30000)
          window.reader.onerror = (e) => reject(new Error(e.message))
          window.reader.onmessage = ({ data }) => {
            clearTimeout(timeout)
            resolve(data)
          }
          window.reader.postMessage({
            blob: new Blob([Uint8Array.fromBase64(s)], { type: 'image/jpeg' }),
          })
        }),
      image.toString('base64'),
    )
    assert.ok(!error, truth.key + ': ' + error)
    const fields = extract(lines, qr)
    if (!truth.phone) {
      assert.equal(fields.phone, '')
      assert.equal(fields.email, '')
      assert.equal(fields.website, '')
    }
    for (const k of Object.keys(exact)) {
      const value = k === 'website' ? fields[k].replace(/^https?:\/\//, '') : fields[k]
      if (value.toLowerCase() === truth[k].toLowerCase()) exact[k]++
    }
  }
  await page.evaluate(() => window.reader.terminate())
})
console.log({ mild, rows: rows.length, empty, exact })
assert.ok(exact.phone >= (mild ? 59 : 63))
assert.ok(exact.email >= (mild ? 55 : 61))
assert.ok(exact.website >= (mild ? 49 : 55))
