// The rings on the ground in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a half, most
// of it the game loading. env: SIDE=attacker|defender, OWN=gale, FOE=flame (the other side), SIZE=844x390, OUT=<folder> for
// pictures, ROOT=dist (BEFORE=1: a build without the feature, for pictures to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'gale', FOE = 'flame', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }
// where the hero stands: at a tent's edge, in the open
const PLACES = SIDE === 'attacker' ? { tent: [-11.2, -133], open: [6, -150] } : { tent: [9, -34], open: [0, -60] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const small = { width: 211, height: 98 }
  const page = await browser.newPage({ viewport: small, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/quiet-ground-rings/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const signs = () => B(() => window.__bastions.programList().filter((p) => /ebgr-/.test(JSON.stringify(p))).length)
  const first = await signs()
  if (!BEFORE) ok('both shaders are there as the fight begins', first === 2, `${first}`)
  const look = async (name) => {
    await page.setViewportSize({ width, height })
    await B(() => { window.__bastions.playOut(0.034, 0.034); window.__bastions.frameCost(1, false) })
    const png = await page.screenshot({ type: 'jpeg', quality: 88 })
    ok(`${name} is a picture`, png.length > width * height * 0.05, `${png.length} bytes`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), png) }
    await page.setViewportSize(small)
  }
  const stand = (at) => B(([x, z]) => {
    const b = window.__bastions
    b.setHealth(1)
    b.hold({ forward: 0, yaw: 0 })
    b.warp(x, z)
    b.playOut(0.8, 0.05)
  }, at)
  for (const [name, at] of Object.entries(PLACES)) { await stand(at); await look(name) }
  await B(() => { const b = window.__bastions; b.act('jump'); b.playOut(0.35, 0.05) })
  await look('jump')
  // the army comes along, and all of them stand about the hero
  if (SIDE === 'attacker') await B(() => window.__bastions.siegeMatch().command({ command: 'follow-hero' }))
  await B(() => { const b = window.__bastions; for (let i = 0; i < 24; i++) { b.setHealth(1); b.playOut(0.5, 0.05) } })
  await look('crowd')
  if (!BEFORE) ok('no other is made in the fight', (await signs()) === first)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
