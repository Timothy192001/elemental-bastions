// Offline cache. Bump VERSION when you ship a new build so phones drop old files.
const VERSION = 'game-v1' // bump for EVERY deploy, or phones keep the old files

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// waitUntil keeps the worker alive until the write finishes. A bare cache.put
// can be dropped when the page moves on, and the big model files go with it.
function remember(cache, req, res) {
  return cache.put(req, res.clone()).catch(() => {})
}

// Network first for the page, cache first for everything else (hashed assets and the big GLBs).
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  const isPage = req.mode === 'navigate'
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION)
      if (!isPage) {
        const hit = await cache.match(req)
        if (hit) return hit
      }
      try {
        const res = await fetch(req)
        if (res.ok) event.waitUntil(remember(cache, req, res))
        return res
      } catch {
        const hit = await cache.match(req)
        if (hit) return hit
        throw new Error('offline')
      }
    })(),
  )
})
