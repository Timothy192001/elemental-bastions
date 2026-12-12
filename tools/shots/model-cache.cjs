// Dev-only (speed pass): a new build must not make phones download the ~16 MB of character models again.
// Serves dist/ with a server that answers conditional requests (ETag / Last-Modified, like GitHub Pages),
// opens the game, plays a moment, then ships a "new build" (sw.js VERSION changed) and opens it again:
// the models must come back as 304 "not modified" (a few hundred bytes), not whole files. Then the network
// is cut and the game must still open. Usage: npm run build && node tools/shots/model-cache.cjs [port]
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const port = Number(process.argv[2] || 47410)
const root = path.join(__dirname, '../../dist')
const log = []
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
let swVersion = null // when set, sw.js is served with this VERSION (a "new build")
let changed = null // a file name the server reports as changed (a new ETag and date)
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (file.endsWith('/')) file += 'index.html'
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  let body = fs.readFileSync(file)
  if (swVersion && file.endsWith('sw.js')) body = Buffer.from(body.toString().replace(/const VERSION = '[^']*'/, `const VERSION = '${swVersion}'`))
  const salt = changed && file.endsWith(changed) ? 'changed' : ''
  const tag = '"' + crypto.createHash('md5').update(body).update(salt).digest('hex') + '"'
  const date = salt ? new Date().toUTCString() : fs.statSync(file).mtime.toUTCString()
  const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', ETag: tag, 'Last-Modified': date, 'Cache-Control': 'max-age=600' }
  if (req.headers['if-none-match'] === tag) {
    log.push({ url: req.url, status: 304, bytes: 0 })
    res.writeHead(304, headers)
    return res.end()
  }
  log.push({ url: req.url, status: 200, bytes: body.length })
  res.writeHead(200, { ...headers, 'Content-Length': body.length })
  res.end(body)
})
const models = (from) => log.slice(from).filter((l) => l.url.endsWith('.glb'))
const sum = (list) => list.reduce((n, l) => n + l.bytes, 0)
;(async () => {
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const url = `http://127.0.0.1:${port}/`
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true })) })
  const play = async (label) => {
    await p.waitForFunction(() => window.__bastions, null, { timeout: 120000 })
    await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 300000 })
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="water"]')
    await p.click('.ebq-start')
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.evaluate(() => window.__bastions.advanceSim(2))
    const s = await p.evaluate(() => ({ state: window.__bastions.snapshot().state, captainTris: window.__bastions.perfInfo().captainTris }))
    const caches_ = await p.evaluate(async () => { const n = []; for (const k of await caches.keys()) n.push(k + ':' + (await (await caches.open(k)).keys()).length); return n.join(' ') })
    console.log(label, JSON.stringify(s), 'caches', caches_)
  }
  // 1. first visit: the worker installs; the second load is the controlled one that fills the caches
  await p.goto(url)
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  let at = log.length
  await p.reload()
  await play('first')
  console.log('  models downloaded:', models(at).filter((l) => l.status === 200).length, 'files,', (sum(models(at)) / 1e6).toFixed(1), 'MB')
  // 2. a new build ships: new VERSION; the new worker takes over, then the game is opened again
  swVersion = 'model-cache-test-2'
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()))
  await p.waitForFunction(() => navigator.serviceWorker.controller && navigator.serviceWorker.getRegistration().then((r) => !r.installing && !r.waiting), null, { timeout: 60000 })
  at = log.length
  await p.reload()
  await play('new build')
  const after = models(at)
  console.log('  models:', after.filter((l) => l.status === 304).length, 'not modified (304),', after.filter((l) => l.status === 200).length, 'downloaded,', (sum(after) / 1e6).toFixed(2), 'MB')
  // 3. the same build again: models come from the cache with no request at all
  at = log.length
  await p.reload()
  await play('again')
  console.log('  model requests:', models(at).length)
  // 4. another build in which one model really changed: only that one is downloaded
  swVersion = 'model-cache-test-3'
  changed = 'Fire.glb'
  await p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()))
  await p.waitForFunction(() => navigator.serviceWorker.getRegistration().then((r) => !r.installing && !r.waiting), null, { timeout: 60000 })
  at = log.length
  await p.reload()
  await play('one changed')
  const third = models(at)
  console.log('  models:', third.filter((l) => l.status === 304).length, 'not modified,', third.filter((l) => l.status === 200).map((l) => l.url.split('/').pop()).join(' ') || 'none', 'downloaded,', (sum(third) / 1e6).toFixed(2), 'MB')
  // 5. offline
  await ctx.setOffline(true)
  await p.reload()
  await play('offline')
  await ctx.setOffline(false)
  console.log(JSON.stringify({ errors }))
  await b.close()
  server.close()
})()
