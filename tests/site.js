import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname } from 'node:path'

export async function site(run, asset = (file) => readFile(`dist/${file}`)) {
  await mkdir('test-results', { recursive: true })
  const types = {
    '.mjs': 'text/javascript',
    '.js': 'text/javascript',
    '.html': 'text/html',
    '.wasm': 'application/wasm',
    '.css': 'text/css',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml',
  }
  const server = createServer(async (req, res) => {
    if (!/^\/cards\/[a-zA-Z0-9.\-_%]*$/.test(req.url)) return res.writeHead(404).end()
    const file = req.url.slice(7) || 'index.html'
    try {
      const data = await asset(file)
      res
        .writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' })
        .end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  let browser
  try {
    browser = await chromium.launch()
    const context = await browser.newContext({ viewport: { width: 1440, height: 920 } })
    const page = await context.newPage()
    const base = `http://127.0.0.1:${server.address().port}/cards/`
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(String(e))
      console.error(e)
    })
    page.on('console', (m) => {
      if (m.type() !== 'debug') console.log(m.type(), m.text().slice(0, 500))
    })
    page.on('request', (r) => {
      if (!r.url().startsWith(base) && /^https?:/.test(r.url())) errors.push(r.url())
    })
    await run(page, base)
    if (errors.length) throw new Error(errors.join('\n'))
  } finally {
    await browser?.close()
    server.close()
  }
}
