// The long wall in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/siege-long-wall/lab/check.cjs
// env: SIDE=attacker|defender, OWN=flame, FOE=stone (the other side), SIZE=844x390, OUT=<folder> for pictures, VIEWS=hero,end,...
//   ROOT=dist (BEFORE=1: a build without the feature, for pictures and costs to compare)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE, VIEWS } = process.env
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
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }
// from the left road, at the wall's end, the front's towers, from the camp's height, out over the wall from inside
const AT = {
  end: [[-50, 3.2, -62], [-64, 5, -41]], right: [[46, 3, -58], [70, 5, -41]], front: [[-24, 3, -62], [-14, 6, -41]],
  wide: [[-20, 22, -118], [-34, 4, -41]], walk: [[-30, 10, -34], [-80, 4, -44]],
}
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-long-wall/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  await page.setViewportSize({ width, height })
  const css = await page.addStyleTag({ content: 'body.lw-shot *{visibility:hidden!important} body.lw-shot canvas{visibility:visible!important}' })
  const look = async (name, at) => {
    await B((v) => {
      const b = window.__bastions
      b.filmLook(!!v)
      document.body.classList.toggle('lw-shot', !!v)
      b.pinCamera(v ? v[0] : null, v ? v[1] : undefined)
      b.playOut(0.06, 0.03)
      b.frameCost(1, false)
    }, at)
    const jpg = await page.screenshot({ type: 'jpeg', quality: 86 })
    const d = await B(() => window.__bastions.drawInfo())
    ok(`${name} is a picture`, jpg.length > width * height * 0.04, `${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${name}.jpg`), jpg) }
  }
  if (SIDE === 'attacker') {
    // the hero, as played, at the end of the left wing; then he runs at the tower
    const p = await B(() => {
      const b = window.__bastions
      b.setHealth(1)
      b.warp(-52, -56)
      b.hold({ forward: 1, yaw: -0.5 })
      b.advanceSim(0.4)
      b.hold({})
      return b.snapshot().player
    })
    await look('hero')
    const q = await B(() => {
      const b = window.__bastions
      b.setHealth(1)
      b.warp(-58.6, -52)
      b.hold({ forward: 1, yaw: 0 })
      b.advanceSim(2.5)
      b.hold({})
      const s = b.snapshot().player
      return [s.x, s.z]
    })
    if (!BEFORE) ok('the hero is stopped by the last tower', q[1] < -44 && q[1] > -47.5, `at ${q.map((v) => v.toFixed(1))}, from ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`)
  }
  for (const [name, at] of Object.entries(AT)) if (!VIEWS || VIEWS.split(',').includes(name)) await look(name, at)
  const more = (await programs()).filter((x) => !was.has(x))
  console.log('     programs made since the fight began:', more.length)
  await css.evaluate((e) => e.remove())
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
