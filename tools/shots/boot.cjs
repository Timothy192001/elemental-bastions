// Dev-only (speed pass): what happens between opening the built game and playing. Serves dist/ (like
// GitHub Pages), opens the page fresh (empty cache) and reports: when the menu can be used, when the menu
// warm-up finished (captains loaded, levels built, crowd baked, shaders compiled), the bytes downloaded by
// then, the long main-thread tasks (> 50 ms: the page cannot answer a tap during them) and, with PROFILE=1,
// the functions with most total time while booting (shots/boot.cpuprofile).
// usage: npm run build && node tools/shots/boot.cjs [port]
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const port = Number(process.argv[2] || 47420)
const root = path.join(__dirname, '../../dist')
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
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    window.__long = []
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  }, process.env.Q || 'low')
  let cdp = null
  if (process.env.PROFILE) {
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
