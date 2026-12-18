// Only the public, query-free homepage can load optional tags. Never bundle this with the scanner.
const key = 'cardflow:website-analytics:v1'
const home = location.origin === 'https://cardflow.work' && location.pathname === '/'
const clean = () =>
  !location.search &&
  (!location.hash || ['#main', '#how-it-works', '#exports', '#faq'].includes(location.hash))
const allowed = home && clean() && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== '1'
let running = false
function choice() {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function google() {
  window.dataLayer.push(arguments)
}
function clearMetrics() {
  for (const pair of document.cookie.split(';')) {
    const name = pair.trim().split('=')[0]
    if (!/^(_ga(?:_\w+)?|_clck|_clsk|_gid|_gat)$/.test(name)) continue
    for (const suffix of ['', '; Domain=cardflow.work'])
      document.cookie = `${name}=; Max-Age=0; Path=/${suffix}`
  }
}
function start() {
  if (!allowed || !clean() || running) return
  running = true
  window.dataLayer = []
  google('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  })
  google('set', {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: 'none',
    page_location: 'https://cardflow.work/',
    page_referrer: '',
  })
  // Queue consent for the official Microsoft template. Only GTM loads Clarity.
  window.clarity = function () {
    ;(window.clarity.q ||= []).push(arguments)
  }
  window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' })
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
  const script = document.createElement('script')
  script.async = true
  script.referrerPolicy = 'no-referrer'
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-P76RFJ76'
  document.head.append(script)
  for (const link of document.querySelectorAll('a[data-launch][href="https://app.cardflow.work/"]')) {
    link.addEventListener('click', () => {
      if (running && clean()) google('event', 'open_scanner', { send_to: 'G-C5026S57T0' })
    })
  }
}
function stop() {
  if (running) {
    running = false
    window['ga-disable-G-C5026S57T0'] = true
    google('consent', 'update', { analytics_storage: 'denied' })
    window.clarity?.('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' })
    clearMetrics()
    location.reload()
  } else clearMetrics()
}
const preference = document.querySelector('[data-privacy-settings]')
const notice = document.createElement('aside')
notice.className = 'cf-consent'
notice.setAttribute('aria-label', 'Optional website analytics')
notice.setAttribute('data-clarity-mask', 'true')
notice.innerHTML =
  '<div><strong>Help improve this page?</strong><p>Allow Google Analytics and masked Microsoft Clarity recordings on the homepage? The scanner is never tracked. <a href="/privacy/">Privacy details</a></p></div><div><button type="button" value="off">Decline</button><button type="button" value="on">Allow analytics</button></div>'
notice.hidden = true
document.body.append(notice)
function showChoice() {
  notice.hidden = false
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1') {
    notice.querySelector('strong').textContent = 'Analytics are off.'
    notice.querySelector('p').textContent = 'Cardflow respects your browser’s privacy signal.'
    notice.querySelector('[value=on]').hidden = true
    notice.querySelector('[value=off]').textContent = 'OK'
  }
}
preference?.addEventListener('click', () => {
  showChoice()
  notice.querySelector('button').focus()
})
notice.addEventListener('click', (e) => {
  if (e.target.tagName !== 'BUTTON') return
  const value = e.target.value
  try {
    localStorage.setItem(key, value)
  } catch {
    /* Blocked storage: applies to this page only. */
  }
  notice.hidden = true
  if (value === 'on') start()
  else stop()
})
function sync() {
  if (choice() !== 'on') {
    if (running) stop()
  } else start()
}
window.addEventListener('storage', (e) => {
  if (e.key === key || e.key === null) {
    notice.hidden = true
    sync()
  }
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) sync()
})
if (choice() === 'on') start()
else if (allowed && !choice()) showChoice()
