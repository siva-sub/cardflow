import { readFile, writeFile, readdir } from 'node:fs/promises'
import { site } from './site.js'

const root = '.cache/kaggle'
await site(async (page, url) => {
  await page.goto(url)
  await page.evaluate(() => {
    window.reader = new Worker('./reader.js', { type: 'module' })
  })
  for (const split of process.argv.slice(2)) {
    const images =
      split === 'doctor'
        ? (await readdir(`${root}/doctor`)).sort().map((file_name, id) => ({ file_name, id }))
        : JSON.parse(await readFile(`${root}/${split}/merged_annotations.coco.json`, 'utf8')).images
    const results = []
    for (const { file_name, id } of images) {
      const bytes = await readFile(`${root}/${split}/${file_name}`, 'base64')
      const result = await page.evaluate(
        (encoded) =>
          new Promise((resolve, reject) => {
            window.reader.onmessage = (event) => resolve(event.data)
            window.reader.onerror = reject
            window.reader.postMessage(new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]))
          }),
        bytes,
      )
      if (result.error) throw new Error(result.error)
      results.push({ id, ...result })
    }
    await writeFile(`${root}/${split}-ocr.json`, JSON.stringify(results, null, 2))
    console.log(
      split,
      results.length,
      'images',
      results.reduce((n, r) => n + r.lines.length, 0),
      'lines',
      results.filter((r) => r.qr.length).length,
      'with QR',
    )
  }
})
