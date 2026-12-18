import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { extname } from 'node:path'

const browser = await chromium.launch()
const origin = 'https://cardflow.work'
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  for (const file of ['index.html', 'privacy/index.html', '404.html']) {
    const html = await readFile('site/' + file, 'utf8')
    assert.doesNotMatch(html, /github\s+pages|github\.io/i, file)
  }
  const thirdParties = []
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const { origin: host, pathname } = new URL(route.request().url())
    if (host !== origin) {
      thirdParties.push(route.request().url())
      return route.fulfill({ contentType: 'application/javascript', body: '' })
    }
    const file = 'site' + pathname + (pathname.endsWith('/') ? 'index.html' : '')
    const type = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.woff2': 'font/woff2',
      '.webp': 'image/webp',
    }[extname(file)]
    await route.fulfill({ body: await readFile(file), contentType: type })
  })
  const click = (label) => page.getByRole('button', { name: label, exact: true }).click()
  await page.goto(origin)
  assert.deepEqual(thirdParties, [])
  const checkLinks = async () => {
    const links = await page.locator('a[data-launch]').evaluateAll((items) => items.map((a) => a.href))
    assert.ok(links.length && links.every((url) => url === 'https://app.cardflow.work/'))
  }
  await checkLinks()
  await click('Decline')
  await page.reload()
  assert.equal(await page.locator('.cf-consent').isVisible(), false)
  assert.deepEqual(thirdParties, [])
  await click('Privacy settings')
  await Promise.all([
    page.waitForRequest('https://www.googletagmanager.com/gtm.js?id=GTM-P76RFJ76'),
    click('Allow analytics'),
  ])
  assert.equal(thirdParties.length, 1)
  const events = await page.evaluate(() => {
    document.querySelector('[data-launch=hero]').addEventListener('click', (e) => e.preventDefault())
    document.querySelector('[data-launch=hero]').click()
    return window.dataLayer.map((event) => event.event || Array.from(event))
  })
  assert.equal(events[0][2].ad_storage, 'denied')
  assert.equal(events[0][2].analytics_storage, 'granted')
  assert.deepEqual(events.at(-1), ['event', 'open_scanner', { send_to: 'G-C5026S57T0' }])
  await page.goto(origin + '/privacy/')
  await checkLinks()
  await page.goto(origin + '/?test=private')
  assert.equal(thirdParties.length, 1)
  await page.goto(origin)
  assert.equal(thirdParties.length, 2)
  await click('Privacy settings')
  await Promise.all([page.waitForEvent('load'), click('Decline')])
  assert.equal(thirdParties.length, 2)
  await page.addInitScript(() => {
    localStorage.clear()
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })
  })
  await page.reload()
  assert.equal(await page.locator('.cf-consent').isVisible(), false)
  assert.equal(thirdParties.length, 2)
  assert.deepEqual(errors, [])
  console.log(
    'Public website privacy tests: opt-in, refusal, withdrawal, private URLs, GPC and scanner-launch events passed.',
  )
} finally {
  await browser.close()
}
