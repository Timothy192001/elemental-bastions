// Pictures of the cloth in the built game (npm run build first), and what each view costs to draw; fails on any page error.
// Run it on a build without this folder too (ROOT) and the difference is the cloth's.
// env: FACTION (tide), OUT=<folder>, ROOT (dist), QUALITY (medium), TIME (goldenHour), VIEWS=<json file>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION: faction = 'tide', OUT: out = 'cloth', ROOT, QUALITY: quality = 'medium', TIME: time = 'goldenHour' } = process.env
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
const VIEWS = process.env.VIEWS ? JSON.parse(fs.readFileSync(process.env.VIEWS)) : {
  outpost: { 'o-gate-in': [[0, 3, 22], [0, 5, 41]], 'o-gate-out': [[0, 3, 66], [0, 5, 43]], 'o-tapestry': [[21, 2.2, 49], [22, 2.8, 43]], 'o-lodge': [[14, 3, 10], [38, 4, 10]] },
  city: { 'c-gate-in': [[0, 3, 18], [0, 7, 41]], 'c-gate-out': [[0, 3, 70], [0, 7, 43]], 'c-wall': [[16, 3, 60], [22, 5, 43]], 'c-keep': [[0, 3, -4], [0, 8, -34]], 'c-houses': [[0, 3, 8], [25, 4, 33]] },
}
const cost = []

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /banner cloth unavailable/.test(m.text())) errors.add(m.text().slice(0, 600)) })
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
      const { calls, triangles } = await page.evaluate(() => window.__bastions.cityInfo())
      cost.push(`${name} ${calls} calls ${triangles} triangles`)
      await page.screenshot({ path: path.join(out, `${faction}-${name}.jpg`), type: 'jpeg', quality: 85 })
    }
  }
  await take(VIEWS.outpost)
  await page.evaluate(() => document.querySelector('.ebct-views [data-do="city"]')?.click())
  await page.evaluate(() => window.__bastions.cityRun(1, true))
  await take(VIEWS.city)
  console.log(cost.join('\n'))
  console.log(errors.size ? `FAIL ${[...errors].join('\n')}` : `PASS ${faction}`)
  await browser.close()
  server.close()
  process.exit(errors.size ? 1 : 0)
})()
