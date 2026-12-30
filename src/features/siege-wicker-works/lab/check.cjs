// The wicker works in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/siege-wicker-works/lab/check.cjs
// env: OWN=flame FOE=stone, SIZE=844x390 (or 390x844), QUALITY=medium, OUT=<folder> for pictures, ROOT=<another build>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', QUALITY = 'medium', OUT, ROOT = path.resolve(__dirname, '../../../../dist'), TAG = '' } = process.env
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => /error|warn/.test(m.type()) && /siege-wicker|TypeError|shader|WebGL.*error/i.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((quality) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__find = (name) => { for (const s of scenes) { const o = s.getObjectByName(name); if (o) return o } return null }
  }, QUALITY)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo?.() && !window.__bastions.loadInfo().up, null, { polling: 250 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 300 })
  await B(() => {
    const H = window.__bastions
    H.filmLook(true)
    for (let i = 0; i < 60 && H.siegeMatch().stage !== 'outer'; i++) {
      H.siegeSkip()
      H.playOut(0.25, 1 / 30)
    }
  })
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(300)
  const old = await B(() => window.__find('trench breastworks')?.count)
  const works = await B(() => window.__find('siege-wicker-works')?.children.map((o) => [o.name, o.count ?? 1, o.geometry.index.count / 3]))
  ok('the works stand in the place of the drums', old === 0 && works?.length === 4, `${old} drums, ${JSON.stringify(works)}`)
  const seen = []
  for (const [name, x, z] of [['wall', 15, -53.6], ['left', -13, -54], ['line', 10, -106]]) {
    seen.push(await B(([x, z]) => {
      const H = window.__bastions
      H.warp(x, z)
      H.hold({})
      H.playOut(0.6, 1 / 30)
      const f = H.frameCost(1, false, H.filmClock())
      return { calls: f.calls, tris: f.tris, programs: H.programList().length }
    }, [x, z]))
    console.log('    ', name, JSON.stringify(seen.at(-1)))
    if (!OUT) continue
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${TAG}${name}-${FOE}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  ok('no shader is made on the way', seen.at(-1).programs === seen[0].programs, `${seen[0].programs} -> ${seen.at(-1).programs}`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
