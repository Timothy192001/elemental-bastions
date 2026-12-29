// The turret crews in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute, most of it the game loading;
// run two sides at once. env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), OUT=<folder> for pictures, SIZE=844x390,
// QUALITY=medium, ROOT=dist (BEFORE=1: a build without the feature, for pictures to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', OUT, SIZE = '844x390', QUALITY = 'medium', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-gun-crews/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p)).filter((p) => /hero-grade|citizen/.test(p))
  const was = new Set(await programs())
  if (!BEFORE) ok('their shaders are there as the fight begins', was.size >= 1, `${was.size}`)
  await page.setViewportSize({ width, height })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  const look = async (name, from, to, more = 0.06) => {
    await B(([f, t]) => window.__bastions.pinCamera(f, t), [from, to])
    await B((s) => window.__bastions.playOut(s, 0.03), more)
    await B(() => window.__bastions.frameCost(1, false))
    const png = await page.screenshot({ type: 'jpeg', quality: 88 })
    const d = await B(() => window.__bastions.drawInfo())
    ok(`${name} is a picture`, png.length > width * height * 0.04, `${png.length} bytes; ${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), png) }
  }
  const t = await B(() => { const q = window.__bastions.siegeMatch().turrets.turrets.find((s) => s.x < 0); return [q.x, q.y, q.z] })
  const by = (x, y, z) => [t[0] + x, t[1] + y, t[2] + z]
  // before the tower's machine, behind it, from the road below; and one of those in the yard
  await look('tower', by(3.4, 0.7, -3.2), by(0, -0.1, 0.2))
  await look('behind', by(-2.6, 0.7, 3.1), by(0, -0.1, -0.2))
  await look('road', [t[0] + 3, 2.4, t[2] - 17], by(0, -1, 0))
  await look('yard', [-3.2, 2.4, 7.6], [-6, 2.3, 3])
  // the machine is destroyed: its crew falls, lies there, and is gone
  await B(() => { const q = window.__bastions.siegeMatch().turrets.turrets.find((s) => s.x < 0); q.hp = 0; q.phase = 'destroyed' })
  await look('fallen', by(3.4, 1.6, -3.2), by(0, -0.6, 0.2), 1.8)
  const more = (await programs()).filter((p) => !was.has(p))
  ok('none of their shaders is made in the fight', !more.length, more.join(' ').slice(0, 300))
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
