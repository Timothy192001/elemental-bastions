// The country round a siege in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a quarter, most of
// it the game loading; run two sides at once. env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), OUT=<folder> for
// pictures, SIZE=844x390, QUALITY=medium, ROOT=dist (BEFORE=1: a build without the feature, for pictures and counts to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', OUT, SIZE = '844x390', ROOT = 'dist', QUALITY = 'medium', BEFORE } = process.env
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
const VIEWS = {
  // the hero's own at the start, aside from the road, from the wall to the camp and to the side, the camp's back
  own: [[0, 3.5, -168], [0, 6, -60]], aside: [[40, 3, -110], [200, 3, -60]], camp: [[0, 14, -60], [-10, 8, -300]], wall: [[0, 12, -46], [-120, 6, -120]], back: [[0, 5, -150], [-10, 9, -230]],
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-far-country/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const from = Date.now()
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log(`     loaded in ${((Date.now() - from) / 1000).toFixed(1)} s`)
  if (OUT && !BEFORE) {
    // the walk-up: the last ranks come down where the dike was
    await page.setViewportSize({ width, height })
    await B(() => { const b = window.__bastions; b.filmLook(true); b.playOut(0.3, 0.05); b.pinCamera([14, 3, -164], [0, 1.5, -178]); b.frameCost(1, false) })
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ type: 'jpeg', quality: 86, path: path.join(OUT, 'walk-up.jpg') })
    await B(() => window.__bastions.filmLook(false))
    await page.setViewportSize({ width: 211, height: 98 })
  }
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  await page.setViewportSize({ width, height })
  const bare = 'body *{visibility:hidden!important} canvas{visibility:visible!important}'
  const css = await page.addStyleTag({ content: bare })
  const look = async (name, at) => {
    if (at) await B(([f, t]) => window.__bastions.pinCamera(f, t), at)
    await B(() => window.__bastions.playOut(0.06, 0.03))
    await B(() => window.__bastions.frameCost(1, false))
    const png = await page.screenshot({ type: 'jpeg', quality: 86 })
    const d = await B(() => window.__bastions.drawInfo())
    // (one corner that faces nowhere blackens the whole page: such a picture is next to nothing as a file)
    ok(`${name} is a picture`, png.length > width * height * 0.05, `${png.length} bytes; ${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), png) }
  }
  for (const [name, at] of Object.entries(VIEWS)) await look(name, at)
  const made = await programs()
  const mine = /eb-siege-(country|woods|crowns)/
  ok('no shader of the country is made in the fight', !made.some((p) => !was.has(p) && mine.test(p)))
  if (!BEFORE) {
    ok('its three shaders are there', new Set(made.map((p) => mine.exec(p)?.[1]).filter(Boolean)).size === 3)
    // as far back as the hero can go: the picture is theirs, not a tree's
    const p = await B(() => {
      const b = window.__bastions
      b.pinCamera(null)
      b.warp(0, -165)
      b.hold({ forward: 1, yaw: Math.PI })
      b.advanceSim(3)
      b.hold({ forward: 0, yaw: 0 })
      b.advanceSim(0.5)
      return b.snapshot().player
    })
    ok('the hero is held where they were', p.z > -172.7 && p.z < -172, `z ${p.z.toFixed(1)}`)
    await B(() => window.__bastions.playOut(1, 0.05))
    await look('edge')
  }
  await css.evaluate((e) => e.remove())
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
