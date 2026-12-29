// The Citadel in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a quarter, most of it the game
// loading; run two sides at once. env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), OUT=<folder> for pictures, SIZE=844x390,
// ROOT=dist (BEFORE=1: a build without the feature, for pictures to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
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
  // from the camp, from the middle road, over the wall, across the yard, at the door
  far: [[0, 3, -112], [0, 9, -43]], road: [[-9, 3, -74], [0, 9, 0]], over: [[0, 13, -62], [0, 6, 33]], yard: [[-3, 2.4, -4], [0, 7.5, 33]], door: [[-4.5, 1.9, 17], [0, 5.4, 28]], side: [[17, 4, 19], [0, 8, 33]],
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-citadel/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const from = Date.now()
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log(`     loaded in ${((Date.now() - from) / 1000).toFixed(1)} s`)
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
  const more = (await programs()).filter((p) => !was.has(p) && /eb-building/.test(p))
  ok('no shader of the keep is made in the fight', !more.length, more.join(' ').slice(0, 300))

  if (!BEFORE) {
    // the hero runs at the gate, and at a corner
    for (const [name, x, z, yaw] of [['its gate', 0, 20, 0], ['its side', 12, 33, -Math.PI / 2], ['its corner', 11, 26, -Math.PI / 4]]) {
      const p = await B(([x, z, yaw]) => {
        const b = window.__bastions
        b.pinCamera(null)
        b.warp(x, z)
        b.hold({ forward: 1, yaw })
        b.advanceSim(3)
        b.hold({ forward: 0 })
        const q = b.snapshot().player
        return [q.x, q.z]
      }, [x, z, yaw])
      const off = Math.max(Math.abs(p[0]) - 6, Math.abs(p[1] - 33) - 5)
      ok(`the hero is stopped at ${name}`, off > 0.1 && off < 1.4, `${off.toFixed(2)} m off`)
    }
    // the wall is let fall, the Citadel half taken, then taken
    const inside = await B(() => {
      const b = window.__bastions
      const m = b.siegeMatch()
      const p = m.walls.parts.find((q) => q.id === 'war-gate')
      p.hp = 0.01
      p.burnLeft = 5
      for (let i = 0; i < 24 && !m.inner; i++) b.advanceSim(0.5)
      return m.phase
    })
    ok('the wall is through', inside === 'stage2_inner_citadel', inside)
    const taken = (n) => B((v) => {
      const z = window.__bastions.siegeMatch().inner?.zones
      for (const q of z ?? []) { if (q.id === 'citadel') { q.open = true; q.progress = v } }
    }, n)
    // (the rules would let the meter run down again: it is held)
    for (let i = 0; i < 10; i++) { await taken(0.75); await B(() => window.__bastions.playOut(0.1, 0.1)) }
    await look('half', VIEWS.door)
    await B(() => window.__bastions.siegeMatch().end('attacker', 'citadel-captured'))
    for (let i = 0; i < 12; i++) await B(() => window.__bastions.playOut(0.25, 0.05))
    await look('taken', VIEWS.door)
  }
  await css.evaluate((e) => e.remove())
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
