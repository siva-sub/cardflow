import assert from 'node:assert/strict'
import { site } from './site.js'

// Headless Chromium does not provide system install UI. Drive only the browser's
// signals, not the app's state; exercise the production bundle and dialogs.
await site(async (page, url) => {
  const context = page.context()
  await page.setViewportSize({ width: 375, height: 812 })
  await context.addInitScript(() => {
    window.addEventListener(
      'beforeinstallprompt',
      (event) => {
        if (event.isTrusted) {
          event.preventDefault()
          event.stopImmediatePropagation()
        }
      },
      true,
    )
    const mode = window.name
    if (mode === 'ios' || mode === 'home') {
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel' })
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 })
      Object.defineProperty(navigator, 'standalone', { value: mode === 'home' })
    }
    const match = window.matchMedia.bind(window)
    window.matchMedia = (query) => {
      const m = match(query)
      if (query.includes('display-mode: standalone')) {
        window.display = m
        Object.defineProperty(m, 'matches', { get: () => window.inApp || mode === 'app' })
      }
      return m
    }
    navigator.getInstalledRelatedApps = async () =>
      mode === 'related'
        ? [{ platform: 'webapp', url: new URL('./manifest.webmanifest', location.href).href }]
        : []
    window.calls = 0
    window.offer = (outcome) => {
      const event = new Event('beforeinstallprompt', { cancelable: true })
      event.prompt = async () => {
        window.calls++
        if (outcome === 'error') throw new Error('Unavailable')
      }
      event.userChoice = Promise.resolve({ outcome })
      return !window.dispatchEvent(event)
    }
  })
  const open = async (mode = 'web') => {
    await page.evaluate((value) => {
      window.name = value
    }, mode)
    const response = await page.goto(url)
    assert.equal(response.status(), 200)
    await page.getByText('Offline ready', { exact: true }).waitFor({ timeout: 90000 })
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const install = button('Install app')
  const click = (name) => button(name).click()
  const shot = (name) =>
    page.screenshot({ path: `test-results/install-${name}.png`, animations: 'disabled' })
  const offer = async (value) => assert.ok(await page.evaluate((outcome) => window.offer(outcome), value))
  const hidden = async () => {
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))),
    )
    assert.equal(await page.locator('header .install').count(), 0)
    assert.equal(await page.locator('.install-sheet').count(), 0)
  }
  const reset = () =>
    page.evaluate(() =>
      localStorage.removeItem('cardflow:' + new URL('./', location.href).href + ':install'),
    )
  await open()
  await hidden()
  await click('Settings')
  assert.equal(await button('Install Cardflow').count(), 0)
  await click('Close')
  await offer('accepted')
  await install.click()
  await button('Not now').waitFor()
  await shot('native')
  await click('Not now')
  await hidden()
  assert.equal(await page.evaluate(() => window.calls), 0)
  await open()
  await offer('dismissed')
  await hidden()
  await click('Settings')
  await click('Install Cardflow')
  await click('Install Cardflow')
  await hidden()
  assert.equal(await page.evaluate(() => window.calls), 1)
  await reset()
  await open()
  await offer('error')
  await install.click()
  await click('Install Cardflow')
  await page.getByText(/Install unavailable/).waitFor()
  await hidden()
  await open()
  await offer('accepted')
  const second = await context.newPage()
  await second.goto(url)
  await second.getByText('Offline ready', { exact: true }).waitFor()
  await second.evaluate(() => window.offer('accepted'))
  await second.locator('header .install').click()
  await second.locator('.install-sheet').waitFor()
  await install.click()
  await click('Install Cardflow')
  await hidden()
  await second.locator('.install-sheet').waitFor({ state: 'detached' })
  assert.equal(await second.locator('header .install').count(), 0)
  await second.close()
  await open()
  await hidden()
  await reset()
  await open()
  await offer('accepted')
  await install.click()
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  await page.getByText('Cardflow installed', { exact: true }).waitFor()
  await hidden()
  await offer('dismissed')
  await hidden()
  await reset()
  await open()
  await offer('accepted')
  await install.waitFor()
  await page.evaluate(() => {
    window.inApp = true
    window.display.dispatchEvent(new Event('change'))
  })
  await hidden()
  for (const mode of ['related', 'app', 'home']) {
    await reset()
    await open(mode)
    await offer('accepted')
    await hidden()
    await click('Settings')
    assert.equal(await button('Add to Home Screen').count(), 0)
    assert.equal(await button('Install Cardflow').count(), 0)
    await click('Close')
  }
  await reset()
  await open('ios')
  await hidden()
  await click('Settings')
  await click('Add to Home Screen')
  await button('Already added').waitFor()
  await shot('apple')
  await click('Already added')
  await open('ios')
  await click('Settings')
  assert.equal(await button('Add to Home Screen').count(), 0)
  console.log(
    'Install states: no prompt, accepted, dismissed, failure, other tab, related app, standalone, iPad and Safari help OK',
  )
})
