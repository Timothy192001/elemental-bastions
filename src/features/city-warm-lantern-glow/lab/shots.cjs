// The lanterns and lit windows of the walkable city in the built game (npm run build first): pictures by hour and view, and
// the draw calls of each. Fails on any page error.
// env: FACTION (stone), OUT=<folder>, ROOT (dist), QUALITY (medium), TIMES=night,twilight,..., VIEWS=avenue,... (all)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION: faction = 'stone', OUT: out = 'lanterns', ROOT, QUALITY: quality = 'medium', TIMES = 'night', VIEWS } = process.env
const root = path.resolve(ROOT || path.join(__dirname, '../../../../dist'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
/** camera from .. to, per district */
const SPOTS = {
  outpost: { avenue: [[0.8, 2.4, 30], [0, 2.4, 0]], gate: [[2, 2.6, 27], [0, 3.4, 41]], outside: [[-3, 2.8, 58], [0, 3.6, 43]] },
  city: { plaza: [[1.2, 2.5, 28], [0, 3.6, -10]], homes: [[8, 3, 22], [25, 4, 34]], citadel: [[-2, 2.6, -8], [6, 5, -33]], close: [[1.2, 2.3, 17], [-1.8, 3.1, 21]], gatehouse: [[2, 2.6, 27], [0, 4.4, 41]] },
}
const wanted = VIEWS?.split(',')

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 900, height: 560 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /lanterns unavailable/.test(m.text())) errors.add(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  const times = TIMES.split(',')
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [quality, times[0]])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
  fs.mkdirSync(out, { recursive: true })
  for (const [side, views] of Object.entries(SPOTS)) {
    const names = Object.keys(views).filter((n) => !wanted || wanted.includes(n))
    if (!names.length) continue
    await page.evaluate((s) => document.querySelector(`.ebct-views [data-do="${s}"]`).click(), side)
    for (const time of times) {
      await page.evaluate((t) => { window.__bastions.cityTime(t, 0); window.__bastions.cityRun(0.2, true) }, time)
      for (const n of names) {
        // (a page frame between: that is when a feature hears of the new hour)
        const calls = await page.evaluate(async ([f, t]) => {
          const b = window.__bastions
          b.cityView(f, t)
          b.cityRun(0.1, true)
          await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)))
          b.cityRun(0.1, true)
          return b.cityInfo().calls
        }, views[n])
        await page.screenshot({ path: path.join(out, `${faction}-${n}-${time}.jpg`), type: 'jpeg', quality: 88 })
        console.log(faction, side, n, time, 'draw calls', calls)
      }
    }
  }
  console.log(errors.size ? `FAIL ${[...errors].join('\n')}` : `PASS ${faction}`)
  await browser.close()
  server.close()
  process.exit(errors.size ? 1 : 0)
})()
