// The army outside the walls in the built game: is it there, does it meet the player, is the page as it was. PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844), EL / FOE, OUT=<folder for pictures>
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
  await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [env.EL || 'flame', env.FOE || 'stone'])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await frames(3)
    await page.screenshot({ path: path.join(env.OUT, `${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 86 })
  }
  const look = async (name) => {
    const v = await page.evaluate(() => {
      const b = window.__bastions
      b.filmLook(true)
      const c = b.frameCost(5)
      b.filmLook(false)
      const i = b.siegeInfo()
      return { c, f: (i.followers || []).find((q) => q.id === 'siege-field-army') ?? null, own: i.own, foes: i.foes, kills: i.kills, phase: i.phase }
    })
    console.log(`${name}: rules ${v.c.sim} ms, figures ${v.c.visuals} ms, calls ${v.c.calls}, triangles ${v.c.tris}`, JSON.stringify({ own: v.own, foes: v.foes, kills: v.kills }), JSON.stringify(v.f))
    await shot(name)
    return v
  }
  const run = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); b.advanceSim(n); b.filmLook(false) }, s)
  let v = await look('1-camp')
  say('they stand outside the walls', !!v.f && v.f.left === v.f.of && v.f.of >= 24, `${v.f?.left} of ${v.f?.of}`)
  // the hero before their first line, so that it is seen as the player sees it
  await page.evaluate(() => window.__bastions.warp(5, -110))
  await page.evaluate(() => window.__bastions.siegeMatch().command({ command: 'attack-wall', target: 'gate' }))
  await run(4)
  v = await look('2-first-line')
  say('the announcer says so', !!v.f?.said.includes('met'), JSON.stringify(v.f?.said))
  await run(14)
  v = await look('3-fight')
  await run(10)
  v = await look('4-second-line')
  say('they are met on the road', !!v.f && v.f.left < v.f.of, `${v.f?.left} of ${v.f?.of} left`)
  say('no errors', errors.length === 0, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
