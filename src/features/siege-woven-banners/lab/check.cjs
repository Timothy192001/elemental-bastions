// The banners in the built game: pictures whole, worn, burning and fallen, and what they cost. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), SIDE, EL / FOE, QUALITY, OUT=<folder for pictures>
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
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text()) || /siege-woven/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((quality) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"flame"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, env.QUALITY || 'medium')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [env.SIDE || 'attacker', env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await page.evaluate(() => { window.__bastions.freezeSim(true); for (const id of ['hud', 'touch']) document.getElementById(id).style.opacity = 0 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (name, from, to, act = '') => {
    const v = await page.evaluate(([a, z, js]) => {
      const b = window.__bastions
      new Function('b', js)(b)
      b.pinCamera(a, z)
      b.filmLook(true)
      const c = b.frameCost(3)
      const programs = b.programList().length
      b.filmLook(false)
      return { calls: c.calls, tris: c.tris, programs }
    }, [from, to, act])
    if (env.OUT) {
      await frames(2)
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.screenshot({ path: path.join(env.OUT, `${name}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
    }
    console.log(name, JSON.stringify(v))
    return v
  }
  const near = [[17.4, 4, -52.5], [17.4, 4, -43]]
  const wall = "const p = b.siegeMatch().walls.parts.find((q) => q.id === 'front-left-2');"
  await shot('1-front', [0, 7, -78], [0, 5, -43])
  await shot('2-gate', [8, 5, -52], [0, 7, -43])
  await shot('3-camp', [-8, 3, -158], [-12, 4, -171])
  const whole = await shot('4-whole', ...near)
  await shot('5-worn', ...near, `${wall} p.hp = p.maxHp * 0.5; b.advanceSim(1 / 60)`)
  await shot('6-burning', ...near, `${wall} p.hp = p.maxHp * 0.25; p.burnLeft = 5; b.advanceSim(1 / 60)`)
  // (frameCost draws the frame; its clock is the real one, so the fall is let run)
  await shot('7-falling', [17.4, 6, -58], [17.4, 2, -43], `${wall} p.hp = 0.01; p.burnLeft = 5; b.advanceSim(0.5)`)
  await page.evaluate(() => window.__bastions.playOut(1.2, 1 / 30))
  const down = await shot('8-fallen', [17.4, 6, -58], [17.4, 2, -43])
  say('the wall is down', await page.evaluate(() => window.__bastions.siegeMatch().walls.openings.some((o) => o.id === 'front-left-2')))
  console.log(`programs: ${whole.programs} with the banner whole, ${down.programs} with it down`)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
