// Pictures of the city's walls and ramparts in the built game (npm run build first); fails on any page error.
// env: FACTION (tide), OUT=<folder>, ROOT (dist), QUALITY (medium), TIME (goldenHour)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION: faction = 'tide', OUT: out = 'walls', ROOT, QUALITY: quality = 'medium', TIME: time = 'goldenHour' } = process.env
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
const WALK = { wall: [[14, 2.2, 30], [20, 3.2, 41]], close: [[17, 2, 37], [18.5, 2.4, 41]], outside: [[14, 3, 58], [6, 4, 43]] }
const DEFEND = { ramparts: [[12, 9.5, 36], [24, 7, 43]], 'ramparts-outside': [[10, 4, 56], [18, 4, 43]] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /wall stone unavailable/.test(m.text())) errors.add(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [quality, time])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
  fs.mkdirSync(out, { recursive: true })
  const take = async (views) => {
    for (const [name, [from, to]] of Object.entries(views)) {
      await page.evaluate(([f, t]) => { window.__bastions.cityView(f, t); window.__bastions.cityRun(0.1, true) }, [from, to])
      await page.screenshot({ path: path.join(out, `${faction}-${name}.jpg`), type: 'jpeg', quality: 85 })
    }
  }
  await take(WALK)
  await page.evaluate(() => { window.__bastions.cityView(null); document.querySelector('.ebct-views [data-do="defend"]').click() })
  await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
  await take(DEFEND)
  console.log(errors.size ? `FAIL ${[...errors].join('\n')}` : `PASS ${faction}`)
  await browser.close()
  server.close()
  process.exit(errors.size ? 1 : 0)
})()
