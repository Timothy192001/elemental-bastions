// Large attack armies in the built game: is the army there, how wide, does it come along, what does a frame cost.
// PASS / FAIL. env: ROOT (dist), SIZE (844x390; 390x844), EL / FOE, BIG=1 (an army and a base that field 60), OUT=<folder>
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"flame"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const more = env.BIG ? { attackers: Array.from({ length: 18 }, (_, i) => ({ id: `a${i}`, troops: [{ role: 'vanguard', tier: 1, count: 6 }] })), wallLevel: 9, turretLevel: 9 } : {}
  await page.evaluate(([a, b, c]) => void window.__bastions.startSiege('attacker', a, b, c), [env.EL || 'flame', env.FOE || 'stone', more])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await frames(3)
    await page.screenshot({ path: path.join(env.OUT, `${n}-${width}x${height}${env.BIG ? '-60' : '-20'}.jpg`), type: 'jpeg', quality: 86 })
  }
  await shot('0-walk-up')
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const at = async (name) => {
    const v = await page.evaluate(() => { const b = window.__bastions; b.filmLook(true); b.frameCost(2); const c = b.frameCost(8); b.filmLook(false); const i = b.siegeInfo(); return { c, a: (i.followers || [])[0], own: i.own, phase: i.phase } })
    console.log(`${name}: rules ${v.c.sim} ms, figures ${v.c.visuals} ms, calls ${v.c.calls}, triangles ${v.c.tris}`, JSON.stringify(v.a ?? null), JSON.stringify(v.own))
    await shot(name)
    return v.a
  }
  const want = env.BIG ? 60 : 20
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  let a = await at('1-camp')
  if (a) {
    say(`${want} stand there from the start`, a.alive === want && a.drawn === want, JSON.stringify(a))
    say('from flank to flank', a.width > 34, `${a.width} m`)
  }
  const from = a?.front
  await page.evaluate(() => window.__bastions.siegeMatch().command({ command: 'attack-wall' }))
  await run(12)
  a = await at('2-march')
  if (a) say('it marches along', a.front > from + 8 && a.width > 65, `${from} -> ${a.front}, ${a.width} m wide`)
  await run(14)
  await page.evaluate(() => { const b = window.__bastions, s = b.siegeMatch().scene.squads[0]; if (s) b.warp(0, s.z - 14) })
  await page.evaluate(() => window.__bastions.playOut?.(1, 1 / 30))
  await at('3-before-the-wall')
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
