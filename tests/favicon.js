import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

// Search engines fetch icons by hostname, so check the website and the app separately.
export async function checkFavicon(page, url, localDir) {
  const icon = page.locator('head link[rel="icon"]')
  assert.equal(await icon.evaluate((el) => el.href), url)
  assert.equal(await icon.getAttribute('type'), 'image/png')
  assert.equal(await icon.getAttribute('sizes'), '192x192')
  if (page.url() !== new URL('.', url).href) return

  // Playwright doesn't intercept /favicon.ico through page.route in the static site fixture.
  async function asset(href) {
    if (localDir) return readFile(localDir + new URL(href).pathname)
    const res = await page.request.get(href)
    assert.equal(res.status(), 200, href)
    assert.match(res.headers()['content-type'], /^image\//)
    return res.body()
  }
  const { width, height, format } = await sharp(await asset(url)).metadata()
  assert.deepEqual([width, height, format], [192, 192, 'png'])
  const ico = await asset(new URL('favicon.ico', url).href)
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0])
}
