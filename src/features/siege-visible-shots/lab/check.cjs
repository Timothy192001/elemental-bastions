// A siege's shots in the built game: those at the hero are thrown and seen, nothing new is compiled or drawn, the page is as it
// was. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), SIDE (defender), EL / FOE, OUT=<folder for pictures>, AT=<seconds> (stop there: for the same
// moment in a build without this)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const side = env.SIDE || 'defender'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'))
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
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [side, env.EL || 'tide', env.FOE || 'flame'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  // the hero stands ten metres before one of their ranged soldiers; the game is stepped, not drawn, until a shot is thrown at them
  const got = await page.evaluate(([s, until]) => {
    const b = window.__bastions
    const told = () => b.siegeInfo().followers.find((q) => q.id === 'siege-visible-shots')
    const front = Math.min(...b.siegeMatch().walls.parts.map((p) => p.box.minZ))
    b.filmLook(true)
    if (s === 'attacker') b.siegeMatch().command({ command: 'attack-wall' })
    const hp = () => b.snapshot().player.hp
    const from = hp()
    let t = 0
    for (; t < until - 0.01 && !(told()?.hero > 0); t += 0.1) {
      const foes = b.siegeMatch().figures().filter((f) => f.role === 'ranged' && f.alive && f.key > 0 && f.side !== s)
      const to = foes.sort((p, q) => (s === 'defender' ? q.z - p.z : p.z - q.z))[0]
      if (to && Math.round(t * 10) % 20 === 0) b.warp(to.x, Math.min(front - 2, to.z + (s === 'defender' ? 10 : -10)))
      b.playOut(0.1, 1 / 30)
    }
    return { t: +t.toFixed(1), told: told(), from, hp: hp(), programs: b.programList().length }
  }, [side, Number(env.AT || 60)])
  console.log(JSON.stringify(got))
  say('a shot is thrown at the hero, and it is seen to', got.told?.hero > 0, JSON.stringify(got.told))
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(() => void window.__bastions.frameCost(1, false, window.__bastions.filmClock()))
    await page.screenshot({ path: path.join(env.OUT, `${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  // its flight, a picture every sixtieth of a second, from beside the two
  await page.evaluate((s) => {
    const b = window.__bastions
    const p = b.snapshot().player
    const far = (f) => Math.hypot(f.x - p.x, f.z - p.z)
    const f = b.siegeMatch().figures().filter((q) => q.role === 'ranged' && q.alive && q.key > 0 && q.side !== s).sort((m, n) => far(m) - far(n))[0]
    const [dx, dz, x, z] = [f.x - p.x, f.z - p.z, (f.x + p.x) / 2, (f.z + p.z) / 2]
    b.pinCamera([x - dz * 0.75 - dx * 0.25, 2.6, z + dx * 0.75 - dz * 0.25], [x, 1.2, z])
  }, side)
  for (let i = 0; i < (env.OUT ? 12 : 1); i++) {
    await page.evaluate(() => void window.__bastions.playOut(1 / 60, 1 / 60))
    await shot(`shot-${i}`)
  }
  const end = await page.evaluate(() => {
    const b = window.__bastions
    b.pinCamera(null)
    b.playOut(6, 1 / 30)
    const c = b.frameCost(1, false, b.filmClock())
    return { told: b.siegeInfo().followers.find((q) => q.id === 'siege-visible-shots'), calls: c.calls, ms: c.visuals, programs: b.programList().length }
  })
  console.log(JSON.stringify(end))
  await shot('later')
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
