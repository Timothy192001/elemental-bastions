// Soldier arms in the built game: the walk-up, the march, the fight and the fallen, on a phone's screen. PASS / FAIL, and
// pictures. env: ROOT (dist; a build without them to compare with), SIZE (844x390; 390x844), EL / FOE, SIDE=defender, BIG=1
// (60 behind the squads), Q (low / medium / high), OUT=<folder>. LOOK=march or fight for
// half of it: a minute, and two or three. `npm run build` first.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/soldier arms/i.test(m.text())) console.log('  page:', m.text()); if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([q, el]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, [env.Q || 'medium', env.EL || 'flame'])
  const t0 = Date.now()
  const since = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  console.log('menu after', since())
  const more = env.BIG ? { attackers: Array.from({ length: 18 }, (_, i) => ({ id: `a${i}`, troops: [{ role: 'vanguard', tier: 1, count: 6 }] })), wallLevel: 9, turretLevel: 9 } : {}
  await page.evaluate(([a, b, c, s]) => void window.__bastions.startSiege(s, a, b, c), [env.EL || 'flame', env.FOE || 'stone', more, env.SIDE || 'attacker'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  console.log('siege after', since())
  const save = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  const phase = () => page.evaluate(() => document.body.dataset.state)
  const step = (s) => page.evaluate((n) => { const b = window.__bastions; b.playOut(n, 1 / 60) }, s)
  const draw = () => page.evaluate(() => { const b = window.__bastions; return b.frameCost(1, false, b.filmClock()) })
  // (stepped and drawn by hand from here: headless Chromium may not run its frames)
  await page.evaluate(() => window.__bastions.filmLook(true))
  await page.addStyleTag({ content: '#hud, #touch { visibility: hidden } #hud *, #touch * { visibility: hidden !important }' })
  if (await phase() === 'intro') { await step(1); await draw(); await save('0-walk-up') }
  await page.evaluate(() => window.__bastions.filmLook(false))
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await page.evaluate(() => { window.__bastions.filmLook(true); window.__bastions.siegeMatch().command({ command: 'attack-wall' }) })
  await step(0.5)
  await draw()
  await save('1-camp')
  const programs = await page.evaluate(() => window.__bastions.programList())
  /** Looks at one who fits: `who` 'march', 'fallen', a role, or 'blow:' and a role; from `d` to their side and `h` up. */
  const look = async (name, who, d, h, turn = 1.2) => {
    const at = await page.evaluate(([w, away, up, a]) => {
      const b = window.__bastions
      const all = b.siegeMatch().figures().filter((f) => f.key > 0 && !f.lift)
      const fits = (f) => w === 'fallen' ? !f.alive && f.deadT > 1.2 && f.deadT < 3.4 : f.alive && (w.startsWith('blow:') ? f.swing > 0.05 && f.role === w.slice(5) : w === 'march' ? f.pace > 1.5 : f.role === w)
      const men = all.filter(fits)
      if (!men.length) return null
      const near = (f) => all.filter((q) => Math.hypot(q.x - f.x, q.z - f.z) < 5).length
      const f = men.sort((p, q) => near(q) - near(p))[0]
      const y = b.groundHere(f.x, f.z).h
      b.pinCamera([f.x + Math.sin(f.yaw + a) * away, y + up, f.z + Math.cos(f.yaw + a) * away], [f.x, y + 1, f.z])
      return { role: f.role, side: f.side, pace: +f.pace.toFixed(2), swing: +f.swing.toFixed(2) }
    }, [who, d, h, turn])
    if (!at) return console.log(name, 'nobody')
    console.log(name, JSON.stringify(at))
    await draw()
    await save(name)
    await page.evaluate(() => window.__bastions.pinCamera(null))
  }
  await step(3)
  if (env.LOOK !== 'fight') {
  await look('2-march-wide', 'march', 11, 3.2, 0.7)
  await look('2-march-behind', 'march', 7, 2.6, 2.8)
  for (const r of ['vanguard', 'shieldbearer', 'ranged', 'breacher']) await look(`3-${r}`, r, 3.4, 1.5, 0.9)
  }
  /** Steps on until somebody fights, or has fallen. */
  const until = async (who) => {
    for (let i = 0; i < 90; i++) {
      if (await page.evaluate((w) => window.__bastions.siegeMatch().figures().some((f) => f.key > 0 && !f.lift && (w === 'fallen' ? !f.alive && f.deadT > 1.2 && f.deadT < 3 : f.alive && f.swing > 0.1 && f.role === w)), who)) return
      await step(who === 'fallen' ? 0.5 : 0.25)
    }
  }
  if (env.LOOK !== 'march') {
  for (const r of ['vanguard', 'shieldbearer', 'breacher', 'ranged']) {
    await until(r)
    for (let i = 0; i < 2; i++) { await look(`4-blow-${r}-${i}`, `blow:${r}`, 3.6, 1.6, i ? 1.5 : 0.9); await step(0.13) }
  }
  await look('5-fight-wide', 'vanguard', 10, 3.2)
  await until('fallen')
  await look('5-fallen', 'fallen', 3.6, 2.4)
  }
  await draw()
  await save('6-hero')
  const now = await page.evaluate(() => window.__bastions.programList())
  say('no shader is made in the fight', now.length <= programs.length, `${programs.length} -> ${now.length} ${now.filter((p) => !programs.includes(p)).map((p) => JSON.stringify(p).slice(0, 220)).join('\n    ')}`)
  const cost = await page.evaluate(() => { const b = window.__bastions; b.frameCost(2); const q = b.frameCost(8); return { sim: q.sim, visuals: q.visuals, calls: q.calls, tris: q.tris, near: q.crowd.near, far: q.crowd.far } })
  console.log('a frame:', JSON.stringify(cost))
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  console.log('done after', since())
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
