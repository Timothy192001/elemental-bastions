// The gate's timber and iron in the built game (`npm run build` first), on a phone: PASS / FAIL, one to two minutes, nearly all of it the game
// loading; run two sides at once.
// env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), OUT=<folder> for pictures, SIZE=844x390, QUALITY=medium,
// ROOT=dist (BEFORE=1: a build without the feature, for pictures and cost to compare)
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s ${SIDE} ${OWN} v ${FOE}`, what, more) }
// from the road, at the doors, at the winch, from the yard
const VIEWS = { road: [[0, 2.6, -58], [0, 4, -42]], door: [[-3, 1.8, -49], [1, 4, -42]], winch: [[2.2, 1.9, -34.2], [3.9, 1.1, -37]], yard: [[0, 3.4, -29], [0, 5, -42]] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-gate-timber|siege-woven|ov83|WebGLProgram|WebGLShader/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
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
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  await page.setViewportSize({ width, height })
  const css = await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  const look = async (name, at) => {
    await B(([f, t]) => { const b = window.__bastions; b.pinCamera(f, t); b.playOut(0.06, 0.03); b.frameCost(1, false) }, at)
    const png = await page.screenshot({ type: 'jpeg', quality: 88 })
    const d = await B(() => window.__bastions.drawInfo())
    // (one corner that faces nowhere blackens the whole page: such a picture is next to nothing as a file)
    ok(`${name} is a picture`, png.length > width * height * 0.05, `${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${SIDE}-${FOE}-${name}.jpg`), png) }
  }
  for (const [name, at] of Object.entries(VIEWS)) await look(name, at)
  // the gate gives: timber, iron, chains and winch go with it
  const fell = await B(() => {
    const b = window.__bastions
    const p = b.siegeMatch().walls.parts.find((q) => q.id === 'war-gate')
    p.hp = 0.01
    p.burnLeft = 5
    for (let i = 0; i < 24 && !b.siegeMatch().walls.openings.length; i++) b.advanceSim(0.5)
    return b.siegeMatch().walls.openings.map((o) => o.id)
  })
  ok('the gate falls', fell.includes('war-gate'), fell.join(' '))
  for (let i = 0; i < 6; i++) await B(() => window.__bastions.playOut(0.3, 0.1))
  await look('fallen', VIEWS.road)
  if (!BEFORE) {
    const more = (await programs()).filter((p) => !was.has(p) && /eb-building-(wood|metal)/.test(p))
    ok('its shaders are made behind the loading screen', !more.length && [...was].some((p) => /eb-building-metal/.test(p)), more.join(' ').slice(0, 300))
  }
  await css.evaluate((e) => e.remove())
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
