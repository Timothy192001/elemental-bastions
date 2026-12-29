// Stone goes into Awakening in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a half, most
// of it the game loading. env: OUT=<folder> for pictures, SIEGE=1 (an attack on Flame; else a duel), ROOT=dist (BEFORE=1: a build
// without the feature, for pictures to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OUT, SIEGE, ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/stone-spires/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    Element.prototype.requestFullscreen = async () => {}
    // (three.js tells its developer tools of each scene that is made: that is how the spires are found)
    window.__scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.__scenes.push(e.detail) })
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((siege) => {
    if (siege) return void window.__bastions.startSiege('attacker', 'stone', 'flame')
    window.__bastions.startMode('earth', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } })
  }, !!SIEGE)
  await page.waitForFunction((siege) => {
    const H = window.__bastions
    if (H.loadInfo().up || (siege && !H.siegeInfo())) return false
    if (siege) H.siegeSkip()
    else H.skipIntro()
    return document.body.dataset.state === 'play' && (siege || !H.flow().countdown)
  }, !!SIEGE, { polling: 200 })
  const got = await B(() => {
    const H = window.__bastions
    H.freezeSim(true)
    let gl = null
    for (const s of window.__scenes) {
      const was = s.onBeforeRender
      s.onBeforeRender = function (r, ...a) { gl = r; s.onBeforeRender = was; return was.call(this, r, ...a) }
    }
    H.frameCost(1, false)
    const was = new Set(gl.info.programs.map((p) => p.cacheKey))
    const spires = window.__scenes.flatMap((s) => s.children).find((o) => o.isInstancedMesh && o.userData.construct === 'spike')
    H.awakenNow()
    for (let i = 0; i < 30 && spires.count < 6; i++) H.playOut(0.05, 1 / 30)
    H.playOut(0.3, 1 / 30)
    H.frameCost(1, false)
    return {
      stand: spires.count, triangles: spires.geometry.attributes.position.count / 3,
      made: gl.info.programs.filter((p) => !was.has(p.cacheKey) && /eb-(rock|strata|b[a-z]+-stone)/.test(p.cacheKey)).length,
    }
  })
  ok('six spires of the new shape stand', got.stand >= 6 && got.triangles > 200, `${got.stand}, ${got.triangles} triangles each`)
  ok('no program of stone is made in the fight', got.made === 0, `${got.made}`)
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300) // (the canvas is cleared when the page has its new size)
    await B(() => window.__bastions.frameCost(1, false))
    const png = await page.screenshot({ type: 'jpeg', quality: 88 })
    ok(`${width}x${height} is a picture`, png.length > width * height * 0.05, `${png.length} bytes`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${SIEGE ? 'siege' : 'duel'}-${width}x${height}.jpg`), png) }
  }
  if (OUT) {
    // one ring of them from close by, without the page
    await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
    await page.setViewportSize({ width: 420, height: 420 })
    await page.waitForTimeout(300)
    await B(() => {
      const H = window.__bastions
      const p = H.snapshot().player
      H.filmLook(true)
      H.pinCamera([p.x + 4.6, 1.7, p.z + 4.2], [p.x, 1.2, p.z])
      H.frameCost(1, false)
    })
    await page.screenshot({ type: 'jpeg', quality: 88, path: path.join(OUT, `${SIEGE ? 'siege' : 'duel'}-near.jpg`) })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
