// Pictures of the way up to the starter base's War Gate in the built game (npm run build first); fails on any page error.
// env: FACTION (flame), OUT=<folder>, ROOT (dist), QUALITY (medium), TIME (goldenHour), ONLY=spawn,near,
// SIZE=844x390, HUD=1 (leaves the page's own bars on)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION: faction = 'flame', OUT: out = 'arches', ROOT, QUALITY: quality = 'medium', TIME: time = 'goldenHour', ONLY, SIZE = '900x600', HUD } = process.env
const root = path.resolve(ROOT || path.join(__dirname, '../../../../dist'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
/** hero's z, seconds that pass, camera from .. to */
const VIEWS = {
  spawn: [15, 3, [0, 2.6, 8], [0, 3.6, 40]],
  approach: [22, 2, [-1.5, 2.3, 16], [0, 4.4, 37]],
  relief: [22, 0, [4.6, 2, 29.6], [8, 1.7, 34.6]],
  arch: [22, 0, [3.6, 1.9, 28.5], [-1, 7.2, 35]],
  open: [30, 3, [0.8, 2.4, 25], [0, 3.8, 38]],
  back: [44, 2, [1, 2.4, 45], [0, 5, 34]],
}
const [width, height] = SIZE.split('x').map(Number)
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /gate arches|switched off/.test(m.text())) errors.add(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [quality, time])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  if (!HUD) await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
  fs.mkdirSync(out, { recursive: true })
  for (const [name, [z, wait, from, to]] of Object.entries(VIEWS)) {
    if (ONLY && !ONLY.split(',').includes(name)) continue
    await page.evaluate(([z, wait, f, t]) => {
      const b = window.__bastions
      b.cityWarp(0, z, 0)
      if (wait) b.cityRun(wait)
      b.cityView(f, t)
      b.cityRun(0.04, true)
    }, [z, wait, from, to])
    await page.screenshot({ path: path.join(out, `${faction}-${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  console.log(errors.size ? `FAIL ${[...errors].join('\n')}` : `PASS ${faction}`)
  await browser.close()
  server.close()
  process.exit(errors.size ? 1 : 0)
})()
