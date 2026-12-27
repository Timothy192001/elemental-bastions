// AI soldier realism in the built game: an attack with 20 (BIG=1: 60) soldiers behind the squads, on a phone's screen.
// PASS / FAIL, and pictures. env: ROOT (dist; an older build to compare with), SIZE (844x390; 390x844), EL / FOE, BIG=1,
// Q (low / medium / high), OUT=<folder>. `npm run build` first.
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
  page.on('console', (m) => { if (/soldier realism/i.test(m.text())) console.log('  page:', m.text()); if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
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
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  // (stepped and drawn by hand from here: headless Chromium may not run its frames)
  await page.evaluate(() => { window.__bastions.filmLook(true); window.__bastions.siegeMatch().command({ command: 'attack-wall' }) })
  const step = (s) => page.evaluate((n) => { const b = window.__bastions; b.playOut(n, 1 / 60) }, s)
  const draw = () => page.evaluate(() => { const b = window.__bastions; return b.frameCost(1, false, b.filmClock()) })
  await step(5)
  const programs = await page.evaluate(() => window.__bastions.programList())
  let c = await draw()
  await save('1-hero')
  console.log('from behind the hero:', JSON.stringify({ calls: c.calls, tris: c.tris, near: c.crowd.near, far: c.crowd.far }))
  // a soldier of the fighting squads, walked beside: a strip of one run
  const beside = (n, away, up) => page.evaluate(([k, d, h]) => {
    const b = window.__bastions
    const men = b.siegeMatch().figures().filter((f) => f.side === 'attacker' && f.key > 0 && f.alive && !f.lift && f.pace > 1.5)
    // (whoever has nobody between them and the camera)
    const room = (f) => Math.min(...men.map((q) => (q === f ? 9 : Math.min(Math.hypot(q.x - f.x - d, q.z - f.z - d * 0.35), Math.hypot(q.x - f.x - d / 2, q.z - f.z - d * 0.17)))))
    if (window.__one === undefined) window.__one = men.sort((p, q) => room(q) - room(p))[k].key
    const f = men.find((q) => q.key === window.__one) ?? men[0]
    const y = b.groundHere(f.x, f.z).h
    b.pinCamera([f.x + d, y + h, f.z + d * 0.35], [f.x, y + 0.95, f.z])
    return { pace: f.pace, y }
  }, [n, away, up])
  await step(8)
  c = await draw()
  await save('2-later')
  // out of the camp: one soldier of the charge from the side, then the army from a distance, without the page's things
  await page.addStyleTag({ content: '#hud, #touch { visibility: hidden } #hud *, #touch * { visibility: hidden !important }' })
  for (let i = 0; i < 6; i++) {
    await step(0.1)
    const at = await beside(0, 3.4, 1.35)
    if (!i) console.log('beside one at', JSON.stringify(at))
    await draw()
    await save(`3-beside-${i}`)
  }
  await beside(0, 9, 2.4)
  await draw()
  await save('4-nine-metres')
  await beside(0, 20, 11)
  c = await draw()
  await save('5-the-line')
  await page.evaluate(() => window.__bastions.pinCamera(null))
  const now = await page.evaluate(() => window.__bastions.programList())
  const made = now.filter((p) => !programs.includes(p))
  say('no shader is made in the fight', now.length <= programs.length, `${programs.length} -> ${now.length} ${made.map((p) => JSON.stringify(p).slice(0, 160)).join('\n    ')}`)
  const cost = await page.evaluate(() => { const b = window.__bastions; b.frameCost(3); const q = b.frameCost(20); return { sim: q.sim, visuals: q.visuals, calls: q.calls, tris: q.tris, near: q.crowd.near, far: q.crowd.far, vat: q.crowd.vatBytes } })
  console.log('a frame:', JSON.stringify(cost))
  const on = await page.evaluate(() => { const f = (window.__bastions.siegeInfo().followers || []).map((q) => q.alive ?? 0); return Math.max(0, ...f) })
  if (env.SIDE !== 'defender') say('the army marches', on >= (env.BIG ? 40 : 15), `${on} up`)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  console.log('done after', since())
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
