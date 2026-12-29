// Forged arms in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a quarter, most of it the game
// loading; run several at once. env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), Q=medium, SIZE=844x390,
// OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the feature, for pictures and cost to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', Q = 'medium', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(process.cwd(), ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(good ? 'PASS' : BEFORE ? 'was ' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-forged-arms/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, Q])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  await page.setViewportSize({ width, height })
  const css = await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important} .ebsg-map,.ebsg-map *{visibility:hidden!important}' })
  const look = async (name, at) => {
    await B((v) => window.__bastions.pinCamera(...(v ?? [null])), at)
    await B(() => window.__bastions.playOut(0.06, 0.03))
    // (twice: who is seen through goes by the camera of the picture before)
    await B(() => window.__bastions.frameCost(2, false))
    const d = await B(() => window.__bastions.drawInfo())
    const png = await page.screenshot({ type: 'jpeg', quality: 88 })
    ok(`${name} is a picture`, png.length > width * height * 0.05, `${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), png) }
  }
  // the middle of a rank of one side's soldiers of one role, seen from ahead of them
  const before = (role, side, away, up, aside) => B(([r, s, a, u, w]) => {
    const men = window.__bastions.siegeMatch().figures().filter((f) => f.alive && !f.lift && f.role === r && f.side === s && f.key > 0)
    if (!men.length) return null
    const f = men[men.length >> 1]
    const y = window.__bastions.groundHere(f.x, f.z).h
    const p = (d, e) => [f.x + Math.sin(f.yaw) * d + Math.cos(f.yaw) * e, f.z + Math.cos(f.yaw) * d - Math.sin(f.yaw) * e]
    const q = p(a, w)
    return [[q[0], y + u, q[1]], [f.x, y + 1.05, f.z]]
  }, [role, side, away, up, aside])

  await B(() => window.__bastions.playOut(2.5, 0.05))
  await look('1-player', null)
  if (SIDE === 'attacker') {
    await look('2-army', [[0.5, 1.9, -137.5], [-1, 1.05, -146]])
    // a shield wall: the order Hold, then two seconds
    ok('the army holds', (await B(() => window.__bastions.siegeMatch().command({ command: 'regroup' }))).ok)
    for (let i = 0; i < 3; i++) await B(() => window.__bastions.playOut(1, 0.05))
    await look('3-shield-wall', [[2.6, 2, -134], [-1.5, 1.05, -145]])
    await look('3-spears-down', [[8.5, 2.4, -147], [0, 1.1, -149.5]])
    await look('4-player-wall', null)
  }
  const foe = SIDE === 'attacker' ? 'defender' : 'attacker'
  for (const [i, role] of ['shieldbearer', 'vanguard', 'ranged', 'breacher'].entries()) {
    const at = await before(role, i % 2 ? SIDE : foe, 3, 1.55, 1.1)
    if (at) await look(`5-${role}`, at)
  }
  const made = (await programs()).filter((p) => !was.has(p) && /siege-forged/.test(p))
  ok('no shader of the arms is made in the fight', !made.length, made.join(' ').slice(0, 300))
  ok('the arms wear their own surface', (await programs()).some((p) => /siege-forged-arms/.test(p)))
  await css.evaluate((e) => e.remove())
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
