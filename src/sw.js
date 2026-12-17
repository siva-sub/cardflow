// Namespacing matters for multiple Pages apps on one origin.
const prefix = `cardflow:${self.registration.scope}:`
const version = prefix + VERSION
const urls = ASSETS.map((file) => new URL(file, self.registration.scope).href)
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(urls.map((url) => new Request(url, { cache: 'reload' })))),
  )
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== version) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const url =
    e.request.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : e.request.url
  if (!urls.includes(url)) return
  e.respondWith(caches.open(version).then(async (cache) => (await cache.match(url)) || fetch(e.request)))
})
