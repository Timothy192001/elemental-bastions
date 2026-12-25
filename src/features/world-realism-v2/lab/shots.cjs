// Pictures of the walkable city in the built game (npm run build first), with its draw calls and shaders. Fails on a page error.
// env: FACTION (all four, or a comma list), OUT=<folder>, ROOT (dist: point it at an older build to compare), QUALITY (medium),
//      TIME (goldenHour), VIEWS (comma list), DEFEND=0 leaves the raid out,
//      W / H (960 / 600)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const factions = (env.FACTION || 'flame,tide,stone,gale').split(',')
const out = env.OUT || 'realism'
const root = path.resolve(env.ROOT || path.join(__dirname, '../../../../dist'))
const time = env.TIME || 'goldenHour'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
/** [which view, camera from, to] */
const VIEWS = {
  yard: ['outpost', [10, 3.2, 26], [-2, 2.2, 0]],
  keep: ['outpost', [-14, 4, 18], [4, 3, -18]],
  close: ['outpost', [17, 2, 37], [18.5, 2.4, 41]],
  street: ['city', [3, 2.4, 30], [-4, 3, 0]],
  houses: ['city', [-10, 2.2, 12], [-22, 3, 2]],
  gate: ['city', [2, 2.4, 6], [0, 5, 44]],
  above: ['city', [30, 22, 50], [0, 0, 0]],
  ramparts: ['defend', [12, 9.5, 36], [24, 7, 43]],
  outside: ['defend', [10, 4, 56], [18, 4, 43]],
}
const want = env.VIEWS ? env.VIEWS.split(',') : Object.keys(VIEWS).filter((v) => env.DEFEND !== '0' || VIEWS[v][0] !== 'defend')

async function shoot(browser, faction) {
  const page = await browser.newPage({ viewport: { width: +env.W || 960, height: +env.H || 600 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(300000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /unavailable|world realism/i.test(m.text())) errors.add(m.text().slice(0, 900)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'medium', time])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
  let view = 'outpost'
  for (const name of want) {
    const [place, from, to] = VIEWS[name]
    if (place !== view) {
      await page.evaluate((p) => { window.__bastions.cityView(null); document.querySelector(`.ebct-views [data-do="${p === 'defend' ? 'defend' : p}"]`).click() }, place)
      if (place === 'defend') await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
      view = place
    }
    const info = await page.evaluate(([f, t]) => { const b = window.__bastions; b.cityView(f, t); b.cityRun(0.4, true); b.cityRun(0.1, true); const i = b.cityInfo(); return { calls: i.calls, triangles: i.triangles, programs: i.programs } }, [from, to])
    await page.screenshot({ path: path.join(out, `${faction}-${name}.jpg`), type: 'jpeg', quality: 88 })
    console.log(faction, name, JSON.stringify(info))
  }
  console.log(errors.size ? `FAIL ${faction}\n${[...errors].join('\n')}` : `PASS ${faction}`)
  await page.close()
  return errors.size
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let bad = 0
  for (const f of factions) bad += await shoot(browser, f)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
