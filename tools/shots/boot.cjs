// Dev-only (speed pass): what happens between opening the built game and playing. Serves dist/ (like
// GitHub Pages), opens the page fresh (empty cache) and reports: when the menu can be used, when the menu
// warm-up finished (captains loaded, levels built, crowd baked, shaders compiled), the bytes downloaded by
// then, the long main-thread tasks (> 50 ms: the page cannot answer a tap during them) and, with PROFILE=1,
// the functions with most total time while booting (shots/boot.cpuprofile).
// PHONE=1 opens it as a phone (touch, 844x390 at 3x pixels, the CPU slowed 4x through CDP; THROTTLE=n to
// change that), START=1 then starts a match (MAP / MODE env, default the first map's Siege) and reports how
// long the start took and the frame times of the first 15 s of play.
// usage: npm run build && node tools/shots/boot.cjs [port]
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const port = Number(process.argv[2] || 47420)
const root = path.join(__dirname, '../..', process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const sent = []
const t0 = Date.now()
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (file.endsWith('/')) file += 'index.html'
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  const body = fs.readFileSync(file)
  sent.push({ url: req.url, bytes: body.length, at: Date.now() - t0 })
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length })
  res.end(body)
})
;(async () => {
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!process.env.PHONE
  const p = await b.newPage(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 844, height: 390 } })
  const throttle = await p.context().newCDPSession(p)
  if (phone) await throttle.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE || 4) })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    window.__long = []
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  }, process.env.Q || 'low')
  let cdp = null
  if (process.env.PROFILE === '1') {
    cdp = await p.context().newCDPSession(p)
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
    await cdp.send('Profiler.start')
  }
  const start = Date.now()
  await p.goto(`http://127.0.0.1:${port}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000, polling: 50 })
  const menu = Date.now() - start
  await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 600000, polling: 100 })
  const warmed = Date.now() - start
  const crowd = await p.evaluate(() => window.__bastions.crowdInfo().baked)
  const long = await p.evaluate(() => window.__long)
  const mb = sent.reduce((n, s) => n + s.bytes, 0) / 1e6
  console.log(JSON.stringify({ menuMs: menu, warmedMs: warmed, crowdBaked: crowd, downloadedMB: +mb.toFixed(2), files: sent.length }))
  long.sort((a, b) => b[1] - a[1])
  console.log('long tasks:', long.length, 'total', long.reduce((n, l) => n + l[1], 0), 'ms; longest [startMs, ms]:', JSON.stringify(long.slice(0, 12)))
  if (process.env.START) {
    await p.evaluate(([map, mode]) => localStorage.setItem('eb_match', JSON.stringify({ map, mode })), [process.env.MAP || 'bastions', process.env.MODE || 'siege'])
    if (process.env.PROFILE === 'start') {
      cdp = await p.context().newCDPSession(p)
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
      await cdp.send('Profiler.start')
    }
    const progs0 = await p.evaluate(() => window.__bastions.programList())
    const l0 = (await p.evaluate(() => window.__long.length))
    const s0 = Date.now()
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click('#choices .choice[data-faction="earth"]')
    await p.click('.ebq-start')
    await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 300000, polling: 50 })
    const startMs = Date.now() - s0
    // frame times over 15 s of the real frame loop (countdown and intro included)
    const frames = await p.evaluate(() => new Promise((res) => { const out = []; let last = performance.now(); const t0 = last; const f = (now) => { out.push(now - last); last = now; if (now - t0 < 15000) requestAnimationFrame(f); else res(out) }; requestAnimationFrame(f) }))
    frames.sort((a, b) => a - b)
    const pct = (q) => Math.round(frames[Math.min(frames.length - 1, Math.floor(frames.length * q))])
    const long2 = (await p.evaluate(() => window.__long)).slice(l0)
    long2.sort((a, b) => b[1] - a[1])
    const progs1 = await p.evaluate(() => window.__bastions.programList())
    const fresh = progs1.filter((x) => !progs0.includes(x))
    console.log('programs before start', progs0.length, 'compiled after start', fresh.length)
    if (process.env.LIST) console.log(fresh.join('\n'))
    const snap = await p.evaluate(() => { const s = window.__bastions.snapshot(); return { mode: s.mode, map: window.__bastions.mapInfo?.().id } })
    console.log(JSON.stringify({ ...snap, startMs, frames: frames.length, fps: +(frames.length / 15).toFixed(1), p50: pct(0.5), p95: pct(0.95), worst: Math.round(frames[frames.length - 1]), longTasks: long2.length, longest: long2.slice(0, 8) }))
  }
  if (cdp) {
    const prof = (await cdp.send('Profiler.stop')).profile
    fs.writeFileSync('shots/boot.cpuprofile', JSON.stringify(prof))
    const byId = new Map(prof.nodes.map((x) => [x.id, x]))
    const parent = new Map()
    for (const x of prof.nodes) for (const c of x.children || []) parent.set(c, x.id)
    const ticks = new Map()
    prof.samples.forEach((id, i) => ticks.set(id, (ticks.get(id) || 0) + (prof.timeDeltas[i] || 0)))
    const incl = new Map()
    const self = new Map()
    for (const [id, us] of ticks) {
      const f0 = byId.get(id).callFrame
      const k0 = `${f0.functionName || '(anon)'} ${(f0.url || '').split('/').pop()}:${f0.lineNumber + 1}`
      self.set(k0, (self.get(k0) || 0) + us)
      const seen = new Set()
      for (let at = id; at !== undefined; at = parent.get(at)) {
        const f = byId.get(at).callFrame
        if (!f.url) continue
        const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`
        if (seen.has(key)) continue
        seen.add(key)
        incl.set(key, (incl.get(key) || 0) + us)
      }
    }
    const n = Number(process.env.TOP || 30)
    console.log('--- self time\n' + [...self].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(0).padStart(7)} ms  ${k}`).join('\n'))
    console.log('--- total time\n' + [...incl].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => `${(us / 1000).toFixed(0).padStart(7)} ms  ${k}`).join('\n'))
  }
  console.log(JSON.stringify({ errors }))
  await b.close()
  server.close()
})()
