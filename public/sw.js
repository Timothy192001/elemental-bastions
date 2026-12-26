// Offline cache. Bump VERSION when you ship a new build so phones drop old files.
const VERSION = 'elemental-bases-phone-refresh-v1'

// The character models (~16 MB of .glb) live in their own cache that outlives VERSION: a new build used to
// throw them away and phones downloaded all of them again, though they rarely change. Each model is checked
// once per VERSION with a conditional request (ETag / Last-Modified): "not modified" keeps the copy, a
// changed file is downloaded. Offline, the kept copy is used.
const MODELS = 'bastions-models'
const CHECKED = 'x-eb-checked'

// The character file for Trial 2 (docs/v68-drop-in.md). One picked on this device is kept by the game itself in
// DROPIN (bending-body.ts): leave it alone. The site's own may be put there, changed or taken away at any time
// without a new VERSION, so it is asked for every time (`dropIn`).
const DROPIN = 'bastions-dropin'

// character-forge's export (docs/forge-drop-in.md): the build lists the files with a hash that changes with each of them
// (models/forge/index.json), and the game asks for them by it (`?v=<hash>`). So a kept file never goes stale, the list
// itself is asked for every time, and what a new list does not name any more is thrown away (`forgeList`, `forgeFile`).
const FORGE = '/models/forge/'

function isModel(url) {
  return url.pathname.includes('/models/') && url.pathname.endsWith('.glb')
}

function isDropIn(url) {
  return url.pathname.endsWith('/models/V68.glb')
}

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      const models = await caches.open(MODELS)
      for (const k of keys) {
        if (k === VERSION || k === MODELS || k === DROPIN) continue
        // keep the models an older build cached (they are checked against the server before use)
        try {
          const old = await caches.open(k)
          for (const req of await old.keys()) {
            if (!isModel(new URL(req.url)) || (await models.match(req))) continue
            const res = await old.match(req)
            if (res) await models.put(req, res).catch(() => {})
          }
        } catch {
          // a cache that cannot be read (a full phone) goes all the same, and does not keep the others here
        }
        await caches.delete(k).catch(() => {})
      }
      await self.clients.claim()
    })(),
  )
})

// A copy of a model response marked as checked under this VERSION.
async function stamped(res) {
  const headers = new Headers(res.headers)
  headers.set(CHECKED, VERSION)
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers })
}

async function model(req) {
  const models = await caches.open(MODELS)
  const kept = await models.match(req)
  if (kept && kept.headers.get(CHECKED) === VERSION) return kept
  const headers = new Headers()
  const tag = kept && kept.headers.get('etag')
  const date = kept && kept.headers.get('last-modified')
  if (tag) headers.set('If-None-Match', tag)
  if (date) headers.set('If-Modified-Since', date)
  try {
    const res = await fetch(req.url, { headers, cache: 'no-store', credentials: 'same-origin' })
    if (res.status === 304 && kept) {
      const fresh = await stamped(kept)
      await models.put(req, fresh.clone()).catch(() => {})
      return fresh
    }
    if (res.ok) {
      const fresh = await stamped(res)
      await models.put(req, fresh.clone()).catch(() => {})
      return fresh
    }
    return kept || res
  } catch {
    if (kept) return kept
    throw new Error('offline')
  }
}

// The site's character file: the network first, with a conditional request (an unchanged file costs nothing). Only a
// real .glb is kept, for playing offline: a "not found", or a start page sent in its place, never is, and once the
// site has the file no more the kept copy goes too.
async function dropIn(req) {
  const models = await caches.open(MODELS)
  const kept = await models.match(req)
  const headers = new Headers()
  const tag = kept && kept.headers.get('etag')
  const date = kept && kept.headers.get('last-modified')
  if (tag) headers.set('If-None-Match', tag)
  if (date) headers.set('If-Modified-Since', date)
  let res
  try {
    res = await fetch(req.url, { headers, cache: 'no-store', credentials: 'same-origin' })
  } catch {
    if (kept) return kept
    throw new Error('offline')
  }
  if (kept && (res.status === 304 || res.status >= 500)) return kept
  if (res.ok) {
    const body = await res.blob()
    const glb = (await body.slice(0, 4).text()) === 'glTF'
    const answer = new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })
    if (glb) await models.put(req, answer.clone()).catch(() => {})
    else await models.delete(req)
    return answer
  }
  if (res.status === 404 || res.status === 410) await models.delete(req)
  return res
}

// The list of dropped-in files: from the network whenever there is one, else as it was last seen.
async function forgeList(req) {
  const models = await caches.open(MODELS)
  let res
  try {
    res = await fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
  } catch {
    const kept = await models.match(req)
    if (kept) return kept
    throw new Error('offline')
  }
  try {
    const list = res.ok ? await res.clone().json() : null
    if (list && Array.isArray(list.files)) {
      await models.put(req, res.clone()).catch(() => {}) // (no room: what is not listed any more goes all the same)
      const named = new Set(list.files.map((f) => `${f.path}?v=${f.hash}`))
      for (const old of await models.keys()) {
        const url = new URL(old.url)
        const at = url.pathname.indexOf(FORGE)
        if (at < 0 || url.pathname === new URL(req.url).pathname) continue
        if (!named.has(decodeURIComponent(url.pathname.slice(at + FORGE.length)) + url.search)) await models.delete(old)
      }
    }
  } catch {
    // no list (an older site, or a web page in its place), or no room to keep it
  }
  return res
}

// A dropped-in file: the kept copy when there is one, else the network. Only a real .glb is kept.
async function forgeFile(req) {
  const models = await caches.open(MODELS)
  // ("reload": the game has found the copy to be another one than the list says)
  const kept = req.cache === 'reload' ? undefined : await models.match(req)
  if (kept) return kept
  const res = await fetch(req)
  if (!res.ok) return res
  const body = await res.blob()
  const answer = new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers })
  if ((await body.slice(0, 4).text()) === 'glTF') await models.put(req, answer.clone()).catch(() => {})
  return answer
}

// The build puts a hash in the name of everything under assets/, so such a file never changes. The page and what lies in
// public/ keep their names from build to build, and GitHub Pages lets the browser hold on to them for ten minutes: a
// plain fetch right after an update could bring back the old one, and VERSION's cache would then keep it. So the
// server is asked whether they have changed (a 304 when not).
function fromNetwork(req, isPage) {
  // (by its address: not every browser fetches a page's own request again with options of ours)
  if (isPage) return fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' })
  if (new URL(req.url).pathname.includes('/assets/')) return fetch(req)
  return fetch(req, { cache: 'no-cache' })
}

// waitUntil keeps the worker alive until the write finishes. A bare cache.put
// can be dropped when the page moves on, and the big captain files go with it.
function remember(cache, req, res) {
  return cache.put(req, res.clone()).catch(() => {})
}

// Network first for the page, cache first for everything else (hashed assets and the big GLBs).
self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  // video (the loading screen's film) is fetched in ranges; Safari will not play a whole-file answer to a range
  // request, so it goes straight to the network (and the browser's own cache)
  if (/\.(mp4|webm)$/.test(new URL(req.url).pathname)) return
  const isPage = req.mode === 'navigate'
  const path = new URL(req.url).pathname
  if (!isPage && path.includes(FORGE) && /\.(glb|json)$/i.test(path)) {
    event.respondWith(path.endsWith(`${FORGE}index.json`) ? forgeList(req) : forgeFile(req))
    return
  }
  if (!isPage && isDropIn(new URL(req.url))) {
    event.respondWith(dropIn(req))
    return
  }
  if (!isPage && isModel(new URL(req.url))) {
    event.respondWith(model(req))
    return
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION)
      if (!isPage) {
        const hit = await cache.match(req)
        if (hit) return hit
      }
      try {
        const res = await fromNetwork(req, isPage)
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
