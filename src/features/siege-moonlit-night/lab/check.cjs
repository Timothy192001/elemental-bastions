// The night over a base siege in the built game (`npm run build` first), on a phone: PASS / FAIL, about two minutes, most of it
// the game loading: then 170 s of evening go by, a tenth of a second a picture, with nothing drawn and the armies standing still.
// env: OWN=stone, FOE=gale (whose land), SIZE=844x390, QUALITY=medium, OUT=<folder> for pictures, ROOT=dist (the build before
// this feature fails the first two lines)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'stone', FOE = 'gale', SIZE = '844x390', QUALITY = 'medium', OUT, ROOT = 'dist' } = process.env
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

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(240000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /moonlit night/.test(m.text())) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    Element.prototype.requestFullscreen = async () => {}
    // three.js tells of each scene it makes
    const tell = (window.__THREE_DEVTOOLS__ = new EventTarget())
    const scenes = (window.scenes = [])
    tell.addEventListener('observe', (e) => e.detail.isScene && scenes.push(e.detail))
    // a page clock that can be told to go a tenth of a second a picture
    const real = window.requestAnimationFrame.bind(window)
    let ahead = 0
    window.requestAnimationFrame = (f) => real((t) => f(t + ahead))
    const tick = () => { if (window.hurry) ahead += 84; real(tick) }
    real(tick)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  // what the shaders are given, told as each picture is drawn
  await B(() => {
    const H = window.__bastions
    H.freezeSim(true)
    const scene = window.scenes.find((s) => s.children.some((o) => o.isDirectionalLight) && s.children.some((o) => o.name === 'siege-night'))
    const sun = scene.children.find((o) => o.isDirectionalLight)
    // (while the evening runs by, only its lights matter: the field is not drawn)
    const things = scene.children.filter((o) => !o.isLight && o.name !== 'siege-night' && o.visible)
    window.field = (on) => { window.hurry = !on; for (const o of things) o.visible = on }
    const own = scene.onBeforeRender
    scene.onBeforeRender = function (...a) {
      own.apply(this, a)
      window.light = sun.color.toArray().map((v) => v * sun.intensity)
    }
  })
  const frames = (n) => B((n) => new Promise((done) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const bright = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  const text = (c) => c.map((v) => v.toFixed(2)).join(' ')
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await frames(4)
    await page.screenshot({ path: path.join(OUT, `${OWN}-in-${FOE}-${name}.jpg`), type: 'jpeg', quality: 86 })
    await page.setViewportSize({ width: 96, height: 44 })
  }
  await frames(3)
  const day = await B(() => window.light)
  await shot('sunset')
  await page.setViewportSize({ width: 96, height: 44 })
  const programs = await B(() => window.__bastions.programList().length)
  await B(() => window.field(false))
  // the sun goes out, the moon comes up; then until its light stands still
  let least = Infinity
  let last = day
  let still = 0
  const t0 = Date.now()
  for (let i = 0; i < 260 && still < 6; i++) {
    await frames(10)
    const now = await B(() => window.light)
    least = Math.min(least, bright(now))
    const same = least < 0.1 && bright(now) > 0.1 && Math.abs(bright(now) - bright(last)) < 1e-3
    still = same ? still + 1 : 0
    last = now
  }
  await B(() => window.field(true))
  await frames(3)
  console.log(`     the evening took ${Math.round((Date.now() - t0) / 1000)} s; sunset ${text(day)}, moon ${text(last)}`)
  ok('the moon came up', still >= 6)
  ok('its light is cool', last[2] > last[0], text(last))
  ok('and far less than the sunset’s', bright(last) < bright(day) * 0.4, `${bright(last).toFixed(2)} against ${bright(day).toFixed(2)}`)
  await shot('night')
  ok('no shader was made for it', (await B(() => window.__bastions.programList().length)) <= programs + (OUT ? 2 : 0), `${programs} -> ${await B(() => window.__bastions.programList().length)}`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
