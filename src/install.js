import { useLayoutEffect, useRef, useState } from 'preact/hooks'

const manifest = new URL(document.querySelector('link[rel=manifest]').href)
const scope = new URL('./', manifest).href
const key = `cardflow:${scope}:install`
const later = 30 * 24 * 60 * 60 * 1000
const apple =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const appWindow = matchMedia(
  '(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)',
)
const standalone = () => appWindow.matches || navigator.standalone === true

function preference() {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

// Only an actual browser offer can enable native installation. Safari has no
// install event and may isolate Home Screen storage, so its help lives in Settings.
export function useInstall(report) {
  const [offer, setOffer] = useState(null)
  const [hidden, setHidden] = useState(preference)
  const [installed, setInstalled] = useState(standalone)
  const consumed = useRef(null)
  function remember(value) {
    setHidden(value)
    try {
      localStorage.setItem(key, value)
    } catch {
      /* Session-only in private browsing. */
    }
  }
  const dismiss = () => remember(String(Date.now() + later))
  function finish() {
    setInstalled(true)
    setOffer(null)
    remember('installed')
  }
  useLayoutEffect(() => {
    let active = true
    function installedNow() {
      finish()
      report('Cardflow installed')
    }
    function eligible(event) {
      event.preventDefault()
      if (!standalone()) setOffer(event)
    }
    function sync(event) {
      if (event.key !== key) return
      setHidden(event.newValue)
      if (event.newValue === 'installed') {
        setInstalled(true)
        setOffer(null)
      }
    }
    async function detect() {
      if (standalone()) return finish()
      if (!navigator.getInstalledRelatedApps) return
      try {
        const apps = await navigator.getInstalledRelatedApps()
        if (
          active &&
          apps.some((a) => a.platform === 'webapp' && (a.url === manifest.href || a.id === scope))
        )
          finish()
      } catch {
        /* Some browsers expose this API only in trusted top-level contexts. */
      }
    }
    window.addEventListener('beforeinstallprompt', eligible)
    window.addEventListener('appinstalled', installedNow)
    window.addEventListener('storage', sync)
    window.addEventListener('pageshow', detect)
    appWindow.addEventListener('change', detect)
    detect()
    return () => {
      active = false
      window.removeEventListener('beforeinstallprompt', eligible)
      window.removeEventListener('appinstalled', installedNow)
      window.removeEventListener('storage', sync)
      window.removeEventListener('pageshow', detect)
      appWindow.removeEventListener('change', detect)
    }
  }, [])
  async function install() {
    if (!offer || offer === consumed.current || installed || standalone()) return
    consumed.current = offer
    setOffer(null)
    try {
      const result = await offer.prompt()
      const choice = result ?? (await offer.userChoice)
      if (choice?.outcome === 'accepted') finish()
      else dismiss()
    } catch {
      report('Install unavailable. Try your browser’s app menu.')
    }
  }
  // A fresh native offer on a later visit also lets users reinstall after removal.
  const kind = installed ? null : offer ? 'native' : apple && hidden !== 'installed' ? 'apple' : null
  const promote = kind === 'native' && !(Number(hidden) > Date.now()) && hidden !== 'installed'
  return { kind, promote, install, dismiss, done: finish }
}
