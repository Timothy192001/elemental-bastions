// The city's depth (ice, molten rock, water, shadows by lamplight, skyline) in the built game: pictures, or with TIMING=1 what a
// frame costs. Run it on two builds at the same time to compare them (ROOT). Fails on a page error or a warning of this plugin.
// env: ROOT (dist), FACTION (tide; comma list), TIME (night), QUALITY (low), VIEWS (comma list), OUT=<folder>, W / H (844 / 390)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(env.ROOT || path.join(__dirname, '../../../../dist'))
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
  skyline: ['outpost', [0, 7, 34], [0, 9, -30]],
  yard: ['outpost', [10, 3.2, 26], [-2, 2.2, 0]],
  spire: ['city', [9, 2.6, 1], [12.5, 3.4, -4.5]],
  basin: ['city', [2.5, 3.4, 5], [0, 0.8, 0]],
  lamps: ['city', [-0.5, 3, 28.5], [-4.6, 0.3, 24.5]],
  forge: ['city', [-15.5, 4.2, 21.5], [-21.5, 0.6, 14.5]],
  walls: ['defend', [12, 9.5, 36], [24, 7, 43]],
}
const want = env.VIEWS ? env.VIEWS.split(',') : Object.keys(VIEWS)

async function look(browser, faction) {
  const page = await browser.newPage({ viewport: { width: +env.W || 844, height: +env.H || 390 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(300000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /faction atmosphere/i.test(m.text())) errors.add(m.text().slice(0, 900)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'low', env.TIME || 'night'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
  let view = 'outpost'
  for (const name of want) {
    const [place, from, to] = VIEWS[name]
    if (place !== view) {
      await page.evaluate((p) => { window.__bastions.cityView(null); document.querySelector(`.ebct-views [data-do="${p}"]`).click() }, place)
      if (place === 'defend') await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
      view = place
    }
    const info = await page.evaluate(([f, t, timing]) => {
      const b = window.__bastions
      const canvas = document.querySelector('.ebct-root canvas')
      const gl = canvas.getContext('webgl2')
      const px = new Uint8Array(4)
      // (a pixel read back waits for the whole picture)
      const frame = () => { const s = performance.now(); b.cityRun(1 / 60, true); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - s }
      b.cityView(f, t)
      b.cityRun(0.4, true)
      frame()
      const before = b.cityInfo().programs
      const ms = timing ? Array.from({ length: 24 }, frame).sort((x, y) => x - y) : [frame()]
      const i = b.cityInfo()
      return { ms: +ms[ms.length >> 1].toFixed(1), calls: i.calls, triangles: i.triangles, programs: i.programs, made: i.programs - before }
    }, [from, to, !!env.TIMING])
    if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `${faction}-${name}.jpg`), type: 'jpeg', quality: 88 })
    console.log(faction, name, JSON.stringify(info))
  }
  console.log(errors.size ? `FAIL ${faction}\n${[...errors].join('\n')}` : `PASS ${faction}`)
  await page.close()
  return errors.size
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let bad = 0
  for (const f of (env.FACTION || 'tide').split(',')) bad += await look(browser, f)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
