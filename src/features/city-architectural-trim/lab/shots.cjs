// Pictures of the city's houses in the built game (npm run build first), with draw calls and triangles of each frame; fails
// on any page error. env: FACTION (flame), OUT=<folder>, ROOT (dist), QUALITY (medium), TIME (goldenHour), BARE=1 without
// the trim (its file is held back, which also shows that the city opens without it), PHONE=1 844x390 touch
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION: faction = 'flame', OUT: out = 'trim', ROOT, QUALITY: quality = 'medium', TIME: time = 'goldenHour', BARE, PHONE } = process.env
const root = path.resolve(ROOT || path.join(__dirname, '../../../../dist'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
/** camera from .. to */
const CITY = {
  house: [[24, 2.6, -21], [20, 6.4, -30]], eaves: [[22, 8, -23.5], [19, 10.2, -29]], window: [[18, 4.6, -24.6], [19.6, 5.4, -28.6]],
  close: [[19.6, 5.6, -26.2], [19.9, 6.2, -28.6]], roof: [[26, 14, -22], [20, 11.5, -31]], tavern: [[-20, 2.4, 21], [-26, 5.5, 31]], street: [[8, 2.2, -14], [16, 5, -31]],
}
const OUTPOST = { barracks: [[6, 2.6, -20], [0, 5.4, -30]] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: PHONE ? { width: 844, height: 390 } : { width: 900, height: 600 }, hasTouch: !!PHONE, isMobile: !!PHONE, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => {
    if (!BARE && (m.type() === 'error' || /city trim/.test(m.text()))) errors.add(m.text().slice(0, 600))
  })
  if (BARE) await page.route(/\/trim-[^/]*\.js/, (r) => r.abort())
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    window.__drawn = { calls: 0, triangles: 0 }
    const gl = WebGL2RenderingContext.prototype
    for (const [name, copies] of [['drawElements', () => 1], ['drawElementsInstanced', (a) => a[4]]]) {
      const own = gl[name]
      gl[name] = function (...a) {
        window.__drawn.calls++
        window.__drawn.triangles += (a[1] / 3) * copies(a)
        return own.apply(this, a)
      }
    }
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [quality, time])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
  fs.mkdirSync(out, { recursive: true })
  const take = async (views) => {
    for (const [name, [from, to]] of Object.entries(views)) {
      const drawn = await page.evaluate(([f, t]) => {
        window.__bastions.cityView(f, t)
        window.__bastions.cityRun(0.1, true)
        Object.assign(window.__drawn, { calls: 0, triangles: 0 })
        window.__bastions.cityRun(0.02, true)
        return { ...window.__drawn }
      }, [from, to])
      console.log(faction, BARE ? 'bare' : 'trim', name, JSON.stringify(drawn))
      await page.screenshot({ path: path.join(out, `${faction}-${name}${BARE ? '-bare' : ''}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  await take(OUTPOST)
  await page.evaluate(() => document.querySelector('.ebct-views [data-do="city"]').click())
  await take(CITY)
  // left and opened again: nothing may be left over or thrown
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(500)
  console.log(errors.size ? `FAIL ${[...errors].join('\n')}` : `PASS ${faction}`)
  await browser.close()
  server.close()
  process.exit(errors.size ? 1 : 0)
})()
