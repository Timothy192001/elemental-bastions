// The loading screen (Tim 16 Dec, load-plan.ts): opens a built game fresh as a phone, takes pictures of the boot
// screen and the match screen, and reports when each lifted and how the first seconds of play ran once the match
// was in view (frame times, long tasks). Works on an old build too (no screen: in view at once), to compare.
// usage: npm run build && [ROOT=dist] [WARM=1] [MODE=trial MAP=drowned-field EL=earth FOE=fire] [SHOTS=dir] node tools/shots/loading-check.cjs [port]
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const port = Number(process.argv[2] || 47425)
const root = path.join(__dirname, '../..', process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' }
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (file.endsWith('/')) file += 'index.html'
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  const body = fs.readFileSync(file)
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length })
  res.end(body)
})
const SHOTS = process.env.SHOTS
const mode = process.env.MODE || 'trial'
const map = process.env.MAP || (mode === 'trial' ? 'drowned-field' : 'bastions')
;(async () => {
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 160)) })
  await p.addInitScript(([mode, map, el, foe]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('eb_match', JSON.stringify({ map, mode, teams: 'ffa', duel: { foe, rounds: 3, standoff: false, dojo: null } }))
    window.__long = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  }, [mode, map, process.env.EL || 'earth', process.env.FOE || 'fire'])
  const t0 = Date.now()
  await p.goto(`http://127.0.0.1:${port}/`)
  if (SHOTS) {
    await p.waitForTimeout(1500)
    await p.screenshot({ path: `${SHOTS}/boot-early.jpg`, quality: 80, type: 'jpeg' })
  }
  await p.waitForFunction(() => window.__bastions, null, { timeout: 600000, polling: 100 })
  const hookMs = Date.now() - t0
  const isNew = await p.evaluate(() => typeof window.__bastions.loadInfo === 'function')
  if (SHOTS && isNew) await p.screenshot({ path: `${SHOTS}/boot-mid.jpg`, quality: 80, type: 'jpeg' })
  if (isNew) await p.waitForFunction(() => !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 100 })
  const menuMs = Date.now() - t0
  await p.waitForTimeout(600)
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/menu.jpg`, quality: 80, type: 'jpeg' })
  // WARM=1: wait in the menu until the warm-up is done (as on a quick device), so both builds start warm
  if (process.env.WARM) await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 600000, polling: 200 })
  await p.waitForFunction((e) => window.__bastions.menuSide(e), process.env.EL || 'earth', { timeout: 120000, polling: 200 })
  const s0 = Date.now()
  await p.evaluate(() => document.querySelector('.ebq-start').click())
  if (SHOTS && isNew) {
    await p.waitForTimeout(1200)
    await p.screenshot({ path: `${SHOTS}/match-load.jpg`, quality: 80, type: 'jpeg' })
  }
  // in view: the new build once the screen lifts; the old one once the match has started
  if (isNew) await p.waitForFunction(() => !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 100 })
  else await p.waitForFunction(() => window.__bastions.snapshot().state !== 'menu', null, { timeout: 600000, polling: 100 })
  const startMs = Date.now() - s0
  // the first seconds in view: frame gaps and long tasks
  const run = await p.evaluate(async (secs) => {
    window.__long.length = 0
    const gaps = []
    let last = performance.now()
    const end = last + secs * 1000
    await new Promise((res) => {
      const f = (t) => { gaps.push(t - last); last = t; if (t < end) requestAnimationFrame(f); else res() }
      requestAnimationFrame(f)
    })
    gaps.sort((a, b) => a - b)
    const long = window.__long.slice().sort((a, b) => b[1] - a[1])
    return { frames: gaps.length, p50: Math.round(gaps[Math.floor(gaps.length / 2)]), worst: Math.round(gaps[gaps.length - 1]), longTasks: long.length, longest: long.slice(0, 5).map((l) => l[1]) }
  }, Number(process.env.SECS || 12))
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/in-match.jpg`, quality: 80, type: 'jpeg' })
  const info = isNew ? await p.evaluate(() => window.__bastions.loadInfo()) : null
  console.log(JSON.stringify({ root: process.env.ROOT || 'dist', mode, hookMs, menuMs, startMs, firstSeconds: run, log: info && info.log, errors: errors.slice(0, 6) }))
  await b.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })
