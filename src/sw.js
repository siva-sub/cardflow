// Versioned, scope-local caches. Keep the existing worker if any asset fails or
// GitHub Pages serves a mixture of builds while its CDN is updating.
const prefix = `cardflow:${self.registration.scope}:`
const version = prefix + VERSION
const urls = ASSETS.map((file) => new URL(file, self.registration.scope).href)
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      try {
        await cache.addAll(
          urls.map((url, i) => new Request(url, { cache: 'reload', integrity: DIGESTS[i] })),
        )
      } catch (error) {
        await caches.delete(version)
        throw error
      }
      // Even clients predating the update UI must get the new app on their next navigation.
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== version) await caches.delete(name)
      }
    })(),
  )
})
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CARDFLOW_VERSION') {
    event.source?.postMessage({ type: 'CARDFLOW_VERSION', build: VERSION, release: RELEASE })
  }
})
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const url =
    e.request.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : e.request.url
  if (!urls.includes(url)) return
  e.respondWith(caches.open(version).then(async (cache) => (await cache.match(url)) || fetch(e.request)))
})
