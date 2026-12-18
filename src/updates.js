import { useEffect, useRef, useState } from 'preact/hooks'

// A build fingerprint, not just the release number, catches republished assets.
const build = document.querySelector('meta[name=cardflow-build]')?.content
const interval = 60 * 60 * 1000

export function useUpdates() {
  const [offline, setOffline] = useState('Preparing offline mode')
  const [available, offer] = useState('')
  const [status, setStatus] = useState('')
  const check = useRef()
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (DEV || !sw) {
      setOffline('Online mode')
      return
    }
    let reg,
      last = 0,
      disposed = false,
      checking = null
    function version() {
      sw.controller?.postMessage({ type: 'CARDFLOW_VERSION' })
    }
    function message(event) {
      if (event.source !== sw.controller || event.data?.type !== 'CARDFLOW_VERSION') return
      offer(event.data.build === build ? '' : event.data.release)
    }
    function watch() {
      const update = reg.installing
      if (!update) return
      if (reg.active) setStatus('Downloading update…')
      update.addEventListener('statechange', () => {
        if (disposed) return
        if (update.state === 'redundant') {
          if (!reg.active) setOffline('Cache unavailable')
          setStatus('Download failed. Reconnect and try again.')
        } else if (update.state === 'activated') {
          setStatus('')
          version()
        }
      })
    }
    async function checkNow(manual = false) {
      if (!reg || reg.installing) return
      if (!navigator.onLine) {
        if (manual) setStatus('Connect to the internet to check for updates.')
        return
      }
      last = Date.now()
      if (manual) setStatus('Checking…')
      try {
        // A manual check can join an in-flight startup check.
        checking ??= reg.update()
        await checking
        if (!disposed && !reg.installing && !reg.waiting && manual) {
          version()
          setStatus('Up to date')
        }
      } catch {
        if (!disposed && manual) setStatus('Could not check. Try again when connected.')
      } finally {
        checking = null
      }
    }
    function visible() {
      if (document.hidden) return
      version()
      if (Date.now() - last >= interval) checkNow()
    }
    const online = () => checkNow()
    sw.addEventListener('message', message)
    sw.addEventListener('controllerchange', version)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', online)
    window.addEventListener('pageshow', visible)
    const timer = setInterval(visible, interval)
    sw.register('./sw.js', { updateViaCache: 'none' })
      .then(async (registration) => {
        if (disposed) return
        reg = registration
        reg.addEventListener('updatefound', watch)
        watch()
        if (reg.active) checkNow()
        check.current = () => checkNow(true)
        await sw.ready
        if (!disposed) {
          setOffline('Offline ready')
          version()
        }
      })
      .catch(() => {
        if (!disposed) setOffline('Online mode')
      })
    return () => {
      disposed = true
      clearInterval(timer)
      sw.removeEventListener('message', message)
      sw.removeEventListener('controllerchange', version)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', online)
      window.removeEventListener('pageshow', visible)
      reg?.removeEventListener('updatefound', watch)
    }
  }, [])
  return { offline, available, status, check: check.current }
}
