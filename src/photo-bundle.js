import { Zip, ZipPassThrough } from 'fflate'
import { contactRows, csvRows } from './contacts.js'
import { sideKey } from './sides.js'

const header = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'">
<title>Card photos · Cardflow</title>
<style>
body{margin:auto;padding:1rem;max-width:60rem;font:1rem/1.5 system-ui,sans-serif;color:#14203b;background:#f6f8fc}
article{background:white;border:1px solid #e1e6ef;border-radius:1rem;padding:1rem;margin:1rem 0}
h1,h2,figure{margin:0;overflow-wrap:anywhere}
figure{min-width:0}
a,small{color:#244fc0}
div{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-top:1rem}
img{display:block;width:100%;aspect-ratio:1.6;object-fit:contain;background:#f1f5fb;border-radius:.5rem}
figcaption{color:#526078;font-size:.9rem;margin-top:.3rem}
@media(max-width:36rem){div{grid-template-columns:1fr}}
</style></head><body>
<h1>Card photos</h1>
<p>Rows refer to <a href="contacts.csv">contacts.csv</a>. Select a photo to see it full size.</p>`

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeText = (value) => value.replace(/[&<>"']/g, (ch) => entities[ch])
const number = (i, digits) => String(i + 1).padStart(digits, '0')

function manifest(list, sessions) {
  const rows = contactRows(list, sessions)
  rows[0].push('Front photos', 'Back photos')
  const page = [header]
  const photos = []
  for (const [i, { fields, members }] of list.entries()) {
    const title = [fields.name, fields.company].filter(Boolean).join(' · ') || 'Unnamed contact'
    page.push(
      `<article><small>Contact ${i + 1} · CSV row ${i + 2}</small><h2>${escapeText(title)}</h2>`,
    )
    const paths = { front: [], back: [] }
    for (const [j, card] of members.entries()) {
      page.push('<div>')
      for (const side of card.back ? ['front', 'back'] : ['front']) {
        const path = `photos/${number(i, 4)}-${number(j, 2)}-${side}.jpg`
        paths[side].push(path)
        photos.push([path, sideKey(card.id, side)])
        const caption = `Scan ${j + 1} · ${side === 'front' ? 'Front' : 'Back'}`
        page.push(
          `<figure><a href="${path}"><img src="${path}" alt="${caption}" loading="lazy"></a>`,
          `<figcaption>${caption}</figcaption></figure>`,
        )
      }
      page.push('</div>')
    }
    page.push('</article>')
    rows[i + 1].push(paths.front.join('\n'), paths.back.join('\n'))
  }
  page.push('</body></html>')
  return { photos, table: new Blob([csvRows(rows)]), gallery: new Blob(page) }
}

export async function photoBundle(list, sessions, imageFor) {
  // Stay within classic ZIP limits, including the two root files and directory records.
  let entries = 2
  for (const { members } of list) {
    for (const card of members) entries += card.back ? 2 : 1
    if (entries >= 0xffff) throw new RangeError('Too many photos for one ZIP')
  }
  const { photos, table, gallery } = manifest(list, sessions)
  const parts = []
  const zip = new Zip((error, chunk) => {
    if (error) throw error
    // Release the JS buffers as we go rather than building a ZIP-sized byte array.
    parts.push(new Blob([chunk]))
  })
  let size = 22 // End of central directory
  async function add(path, blob) {
    // Local header, data descriptor, central header, two ASCII names and stored data.
    size += 30 + 16 + 46 + 2 * path.length + blob.size
    if (size >= 0xffffffff) throw new RangeError('Photos too large for one ZIP')
    const file = new ZipPassThrough(path)
    zip.add(file)
    const step = 512 * 1024
    for (let start = 0; start < blob.size; start += step) {
      const end = Math.min(start + step, blob.size)
      const chunk = new Uint8Array(await blob.slice(start, end).arrayBuffer())
      if (chunk.length !== end - start) throw new Error(`Could not read ${path}`)
      file.push(chunk, end === blob.size)
    }
  }
  await add('contacts.csv', table)
  await add('index.html', gallery)
  for (const [path, key] of photos) {
    const image = await imageFor(key)
    if (!(image instanceof Blob) || !image.size) throw new Error(`Missing photo: ${path}`)
    await add(path, image)
  }
  zip.end()
  return new Blob(parts, { type: 'application/zip' })
}
