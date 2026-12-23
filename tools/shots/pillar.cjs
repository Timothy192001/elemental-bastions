// Earth's jump pillar in the real game (run `npm run build` first): the launch from a fixed camera, frame by frame, and
// what mashing Jump makes of it. Each check says PASS or FAIL.
//   node tools/shots/pillar.cjs     MODE=trial2 | siege | duel ...  QUALITY=high  SHOTS=<folder>  PORT (47490)  NEAR=<m> (camera)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
let bad = 0
const say = (what, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what} ${note}`) }
;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  const port = Number(env.PORT || 47490)
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } })
  page.on('pageerror', (e) => say('no page error', false, e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('  console:', m.text().slice(0, 600)) })
  await page.addInitScript(([q]) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false })) } catch {} }, [env.QUALITY || 'high'])
  await page.goto(`http://127.0.0.1:${port}/`, { timeout: 180000 })
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((m) => window.__bastions.menuMode(m), env.MODE || 'trial2')
  await page.waitForSelector('.ebq-start', { timeout: 60000 })
  await B(() => { document.querySelector('[data-key="side:earth"]')?.click(); document.querySelector('.ebq-start').click() })
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { const H = window.__bastions; H.skipIntro(); H.freezeSim(true) })
  await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await B(() => { const H = window.__bastions; H.advanceSim(0.1); H.skipIntro(); H.trial2Hold(true); H.hold({}); H.advanceSim(4); H.filmLook(true); window.__c = performance.now() / 1000 })
  const near = Number(env.NEAR || 7)
  await B(() => { const H = window.__bastions; H.warp(2, 4); H.advanceSim(0.5) })
  const pic = async (name) => {
    if (!env.SHOTS) return
    fs.mkdirSync(env.SHOTS, { recursive: true })
    await B(() => window.__bastions.frameCost(1, false, (window.__c += 0.001)))
    await page.screenshot({ path: path.join(env.SHOTS, `pillar-${name}.jpg`), quality: 88, timeout: 180000 })
  }
  const at = await B(() => { const p = window.__bastions.snapshot().player; return [p.x, p.z, window.__bastions.groundHere(p.x, p.z).y ?? window.__bastions.groundHere(p.x, p.z)] })
  const g = typeof at[2] === 'number' ? at[2] : 0
  if (env.SHOTS) await B(([x, z, g, n]) => window.__bastions.pinCamera([x + n * 0.75, g + 2.2, z + n], [x, g + 2, z]), [at[0], at[1], g, near])
  // straight up, Jump held
  const step = (o, s) => B(([o, s]) => { const H = window.__bastions; H.hold(o); H.advanceSim(s, 1 / 60); H.frameCost(1, false, (window.__c += s)); return H.pillarInfo() }, [o, s])
  await B(() => window.__bastions.act('jump'))
  let info
  let peak = 0
  const times = { 0.34: 'burst', 0.46: 'rise', 0.62: 'up', 1.1: 'stand', 1.9: 'late', 2.6: 'sink', 3.4: 'left' }
  let t = 0
  for (const [to, name] of Object.entries(times).sort((a, b) => a[0] - b[0])) {
    while (t < Number(to) - 1e-6) { info = await step({ jump: t < 0.7 }, 0.02); t += 0.02; peak = Math.max(peak, info.y) }
    await pic(name)
    console.log('  ', name, JSON.stringify(info))
  }
  say('one launch, one pillar, under its top', info.made === 1 && peak <= info.max + 0.05, `${peak.toFixed(2)} m of ${info.max}`)
  if (env.SHOTS) await B(() => window.__bastions.pinCamera(null))
  // hold, let go, hold, let go: what used to climb for ever
  const r = await B(() => {
    const H = window.__bastions
    H.hold({}); H.advanceSim(6)
    let peak = 0, most = 0, made = 0, air = 0, airMost = 0, was = H.pillarInfo().made
    const from = was
    const at = []
    for (let i = 0; i < 60 * 20; i++) {
      const k = i % 20
      if (k === 0) H.act('jump')
      H.hold({ jump: k < 16 })
      H.advanceSim(1 / 60, 1 / 60)
      const q = H.pillarInfo()
      if (q.made > was) { at.push(i / 60); air++; was = q.made }
      if (H.snapshot().player.grounded) air = 0
      airMost = Math.max(airMost, air)
      peak = Math.max(peak, q.y)
      most = Math.max(most, q.up)
      made = q.made - from
    }
    return { peak, most, made, airMost, gaps: at.slice(1).map((t, i) => +(t - at[i]).toFixed(2)), denied: H.pillarInfo().denied.n, max: H.pillarInfo().max, cooldown: H.pillarInfo().cooldown }
  })
  say('mashing for 20 s: one standing, one an airtime, never a tower', r.most <= 1 && r.airMost <= 1 && r.peak < r.max + 2.6 && r.gaps.every((g) => g >= r.cooldown - 0.05) && r.made >= 3, JSON.stringify(r))
  say('and it says why not', r.denied > 0)
  await browser.close()
  server.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message); process.exit(1) })
