import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { posts } from '../scripts/guides/catalog.mjs'
import { checkFavicon } from './favicon.js'

const origin = 'https://cardflow.work'
const live = process.argv.includes('--live')
const photos = process.argv.includes('--screenshots')
const browser = await chromium.launch()
const localPath = (path) => 'site' + path + (path.endsWith('/') ? 'index.html' : '')
const xml = await readFile('site/sitemap.xml', 'utf8')
const agentIndex = await readFile('site/llms.txt', 'utf8')
const feed = await readFile('site/guides/feed.xml', 'utf8')
const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)
assert.equal(new Set(paths).size, posts.length + 3)
const images = new Set()
const titles = new Set()
const descriptions = new Set()
const unexpected = []
try {
  const page = await browser.newPage({ javaScriptEnabled: false })
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.origin !== origin) {
      unexpected.push(u.host)
      return route.abort()
    }
    if (live) return route.continue()
    const file = localPath(u.pathname)
    const type = {
      '.html': 'text/html',
      '.css': 'text/css',
      '.woff2': 'font/woff2',
      '.webp': 'image/webp',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
    }[extname(file)]
    await route.fulfill({ body: await readFile(file), contentType: type })
  })
  for (const path of paths) {
    const canonical = origin + path
    const response = await page.goto(canonical)
    assert.equal(response.status(), 200, path)
    assert.equal(response.url(), canonical)
    const source = await response.text()
    assert.equal(
      source === (await readFile(localPath(path), 'utf8')),
      true,
      'Live content differs: ' + path,
    )
    assert.doesNotMatch(source, /github\.io|github\s+pages|noindex|nosnippet/i)
    assert.doesNotMatch(source, /[\u2013\u2014]|&(?:[mn]dash|#821[12]|#x201[34]);/i, path)
    assert.equal(await page.locator('h1').count(), 1)
    await checkFavicon(page, origin + '/favicon.png', live ? null : 'site')
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonical)
    const meta = (key) => page.locator(`[name="${key}"],[property="${key}"]`).getAttribute('content')
    assert.equal(await meta('og:url'), canonical)
    assert.equal(await meta('twitter:card'), 'summary_large_image')
    const image = await meta('og:image')
    assert.equal(await meta('twitter:image'), image)
    assert.ok(await meta('og:image:alt'))
    const { width, height, format } = await sharp(
      await readFile(localPath(new URL(image).pathname)),
    ).metadata()
    assert.deepEqual([width, height, format], [1200, 630, 'jpeg'])
    titles.add(await page.title())
    descriptions.add(await meta('description'))
    const links = await page.locator('a[href]').evaluateAll((as) => as.map((a) => a.href))
    for (const link of links) {
      const u = new URL(link)
      if (u.origin !== origin) continue
      if (u.pathname.endsWith('/')) assert.ok(paths.includes(u.pathname), link)
      else await readFile(localPath(u.pathname))
      if (u.hash && u.pathname !== path) {
        const target = await readFile(localPath(u.pathname), 'utf8')
        assert.ok(target.includes(`id="${u.hash.slice(1)}"`), link)
      }
      if (u.hash && u.pathname === path) assert.equal(await page.locator(u.hash).count(), 1, link)
    }
    assert.ok(links.includes(origin + '/guides/'))
    assert.ok(links.includes('https://app.cardflow.work/'))
    const installGuide = origin + '/guides/install-cardflow/'
    assert.ok(links.includes(installGuide), path)
    if (path === '/') {
      assert.match(await page.title(), /^Cardflow .+Business Card Scanner/i)
      assert.match(await page.locator('h1').innerText(), /cardflow/i)
      const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())[
        '@graph'
      ]
      const website = graph.find((e) => e['@type'] === 'WebSite')
      const app = graph.find((e) => e['@type'] === 'WebApplication')
      assert.equal(website.name, await meta('og:site_name'))
      assert.ok(website.alternateName.includes('cardflow.work'))
      assert.equal(app.installUrl, 'https://app.cardflow.work/')
      assert.equal(app.softwareHelp.url, installGuide)
    }
    if (path.startsWith('/guides/')) {
      const { '@graph': graph } = JSON.parse(
        await page.locator('script[type="application/ld+json"]').textContent(),
      )
      assert.equal(graph[0].url, canonical)
      assert.equal(graph[1]['@type'], 'BreadcrumbList')
      assert.equal(graph[1].itemListElement.at(-1).item, canonical)
      assert.ok(!images.has(image))
      images.add(image)
      if (path === '/guides/') {
        for (const p of posts) assert.ok(links.includes(origin + '/guides/' + p.slug + '/'))
      } else {
        assert.ok(agentIndex.includes(canonical) && feed.includes(canonical))
        assert.equal(graph[0]['@type'], 'BlogPosting')
        const topics = await page
          .locator('meta[property="article:tag"]')
          .evaluateAll((tags) => tags.map((t) => t.content))
        assert.deepEqual(topics, graph[0].keywords)
        assert.ok(topics.length >= 2)
        assert.equal(graph[0].about.url, 'https://app.cardflow.work/')
        if (path === '/guides/cardflow-features/')
          assert.equal(await page.locator('.prose tbody tr').count(), 8)
        assert.equal(await meta('og:type'), 'article')
        assert.equal(await page.locator('.prose').count(), 1)
        assert.ok((await page.locator('.prose').textContent()).length > 1200)
        assert.ok((await page.locator('.prose :is(table,.tip,.example,ol)').count()) > 0)
        assert.ok(links.filter((h) => h === 'https://app.cardflow.work/').length >= 2)
      }
    }
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 920 })
      const [size, broken] = await page.evaluate(async () => {
        await document.fonts.ready
        return [
          document.documentElement.scrollWidth,
          [...document.images].filter((img) => img.complete && !img.naturalWidth).map((img) => img.src),
        ]
      })
      assert.deepEqual(broken, [])
      assert.equal(size, width, `${path} overflow at ${width}`)
      if (photos && (width === 390 || width === 1440)) {
        const label = path.split('/').filter(Boolean).at(-1) || 'home'
        await page.screenshot({
          path: `.cache/upgrade/preview-${label}-${width}.png`,
          fullPage: width === 1440 && path === '/guides/',
        })
      }
    }
    console.log('Validated', canonical)
  }
  assert.deepEqual(unexpected, [])
  for (const set of [titles, descriptions]) assert.equal(set.size, paths.length)
  for (const data of [xml, feed])
    assert.ok(
      await page.evaluate(
        (s) => !new DOMParser().parseFromString(s, 'text/xml').querySelector('parsererror'),
        data,
      ),
    )
} finally {
  await browser.close()
}
