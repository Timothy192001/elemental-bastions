// Dev-only (smoothness pass): the cost of each frame of a match, traced to its cause, on a throttled phone.
// The container's software GPU makes real frames slow and game time crawl, so this steps the game itself
// (hook frameTrace: sim, visuals and render of one 1/30 s frame, the shader programs and captains it made),
// yielding to the page between frames so loads finish as they would. MAP / MODE env (default the arena's
// Last Stand); WAVE=n jumps to wave n first (Last Stand); FRAMES (default 600 = 20 s of game); SPIKE ms
// (default 45) of sim + visuals to print a frame; DRAW=0 skips the render; THROTTLE (default 4); QUICK=1
// starts without waiting for the menu warm-up; WARP=x,z starts the player there and prints a frame's cost.
// usage: npm run build && node tools/shots/trace.cjs [port]
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const port = Number(process.argv[2] || 47440)
const root = path.join(__dirname, '../..', process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (file.endsWith('/')) file += 'index.html'
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
  res.end(fs.readFileSync(file))
})
;(async () => {
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE || 4) })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const map = process.env.MAP || 'ruined-plain', mode = process.env.MODE || 'stand'
  await p.addInitScript(([q, map, mode]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('eb_match', JSON.stringify({ map, mode }))
  }, [process.env.Q || 'auto', map, mode])
  await p.goto(`http://127.0.0.1:${port}/`, { timeout: 600000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 600000 })
  if (!process.env.QUICK) await p.waitForFunction(() => window.__bastions.warmed(), null, { timeout: 900000, polling: 1000 })
  await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
  await p.click('#choices .choice[data-faction="' + (process.env.EL || 'fire') + '"]', { timeout: 600000 })
  await p.click('.ebq-start', { timeout: 600000 })
  await p.evaluate(() => window.__bastions.skipIntro())
  // WARP=x,z: start the player there (Fortress Siege: a base on the Long Road), then a frame cost by the hook
  if (process.env.WARP) {
    const [wx, wz] = process.env.WARP.split(',').map(Number)
    await p.evaluate(([x, z]) => window.__bastions.warp(x, z), [wx, wz])
    await p.evaluate(() => window.__bastions.advanceSim(1))
    console.log('frameCost', JSON.stringify(await p.evaluate(() => window.__bastions.frameCost?.(10, false))))
  }
  const wave = Number(process.env.WAVE || 0)
  if (wave) await p.evaluate((w) => window.__bastions.standWave(w), wave)
  const n = Number(process.env.FRAMES || 600), spike = Number(process.env.SPIKE || 45), draw = process.env.DRAW !== '0'
  // PROFILE=1: a CPU profile over the traced frames; each spike frame gets its top functions by own time
  const prof = !!process.env.PROFILE
  let cdpT0 = 0
  if (prof) {
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
    cdpT0 = await p.evaluate(() => performance.now())
    await cdp.send('Profiler.start')
  }
  const rows = await p.evaluate(async ([n, draw]) => {
    const h = window.__bastions
    const out = []
    for (let i = 0; i < n; i++) {
      const at = performance.now()
      const row = h.frameTrace(1, draw)[0]
      row.at = at
      row.end = performance.now()
      out.push(row)
      await new Promise((r) => setTimeout(r, 0))
    }
    return out
  }, [n, draw])
  if (prof) {
    const { profile } = await cdp.send('Profiler.stop')
    const byId = new Map(profile.nodes.map((nd) => [nd.id, nd]))
    const parent = new Map()
    for (const nd of profile.nodes) for (const c of nd.children || []) parent.set(c, nd.id)
    const name = (nd) => `${nd.callFrame.functionName || '(anon)'}:${nd.callFrame.lineNumber + 1}`
    // the phase a sample belongs to: the frame step it sits under (updateSim / updateVisuals / render)
    const phaseOf = (id) => {
      let inTrace = false, phase = null
      for (let cur = id; cur !== undefined; cur = parent.get(cur)) {
        const fn = byId.get(cur).callFrame.functionName
        if (fn === 'updateSim' || fn === 'updateVisuals' || fn === 'render') phase = fn
        if (fn === 'frameTrace') { inTrace = true; break }
      }
      return inTrace ? phase || 'other' : null
    }
    const times = []
    let t = 0
    for (const d of profile.timeDeltas) { t += d; times.push(t / 1000) }
    // line the profile's clock up with the page's: its first sample inside frameTrace is the first frame
    const first = profile.samples.findIndex((id) => phaseOf(id))
    const off = first >= 0 ? rows[0].at - times[first] : 0
    const totals = { updateSim: new Map(), updateVisuals: new Map(), render: new Map(), other: new Map() }
    const step = 0.2
    profile.samples.forEach((id, i) => {
      const ph = phaseOf(id)
      if (!ph) return
      const m = totals[ph]
      const k = name(byId.get(id))
      m.set(k, (m.get(k) || 0) + step)
      const at = times[i] + off
      const r = rows.find((r) => at >= r.at && at <= r.end)
      if (r && r.sim + r.vis > spike) {
        r.own = r.own || new Map()
        r.own.set(`${ph[6] || ph[0]}:${k}`, (r.own.get(`${ph[6] || ph[0]}:${k}`) || 0) + step)
      }
    })
    for (const r of rows) if (r.own) { r.top = [...r.own].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(1)}`); delete r.own }
    for (const [ph, m] of Object.entries(totals)) {
      const all = [...m.values()].reduce((a, b) => a + b, 0)
      console.log(ph, (all / rows.length).toFixed(1), 'ms/frame;', [...m].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${(v / rows.length).toFixed(2)}`).join(' | '))
    }
  }
  for (const r of rows) { delete r.at; delete r.end }
  const cost = rows.map((r) => r.sim + r.vis)
  const sorted = [...cost].sort((a, b) => a - b)
  const pct = (q) => +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))].toFixed(1)
  rows.forEach((r, i) => { if (r.sim + r.vis > spike || r.prog || r.built.length) console.log(i, JSON.stringify(r)) })
  const ren = rows.map((r) => r.ren).sort((a, b) => a - b)
  console.log(JSON.stringify({ map, mode, wave, frames: n, cpuP50: pct(0.5), cpuP90: pct(0.9), cpuP99: pct(0.99), cpuWorst: +sorted[sorted.length - 1].toFixed(1), renderP50: ren[Math.floor(ren.length / 2)], spikes: cost.filter((c) => c > spike).length, programs: rows.reduce((a, r) => a + r.prog, 0), built: rows.reduce((a, r) => a + r.built.length, 0), alive: rows[rows.length - 1].alive, lent: rows[rows.length - 1].lent, errors }))
  await b.close()
  server.close()
})()
