// The inner town in the built game, on a phone's page: prints PASS or FAIL per point, and takes the pictures.
//   npm run build && OUT=shots/town node --disable-warning=ExperimentalWarning src/features/siege-inner-town/lab/check.cjs
//   SIDE=attacker (default) | defender, OWN=flame, FOE=stone, SIZE=844x390 (default) | 390x844, ROOT=<folder> for another build,
//   BEFORE=1 when that build has no town (pictures and costs only), WALK=0 leaves the walking out
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', SIZE = '844x390', OUT, BEFORE, WALK } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = process.env.ROOT ? path.resolve(process.env.ROOT) : path.join(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const ok = (name, good, more = '') => {
  if (!good) bad++
  console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${more === '' ? '' : `  (${more})`}`)
}
/** From where, to where. */
const VIEWS = { gate: [[0, 4.5, -34], [0, 4, 20]], left: [[-4, 3, 10], [-30, 4, 22]], right: [[2, 3, 14], [30, 4, 28]], road: [[0, 3, -80], [0, 8, -20]] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript((own) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: own }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const B = (f, a) => page.evaluate(f, a)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const from = Date.now()
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  console.log(`loaded in ${((Date.now() - from) / 1000).toFixed(1)} s`)
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const made = await B(() => window.__bastions.drawInfo().programs)
  const css = await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  for (const [name, at] of Object.entries(VIEWS)) {
    await B(([f, t]) => window.__bastions.pinCamera(f, t), at)
    // (the houses look about three times a second how far off the eye is)
    await B(() => window.__bastions.playOut(0.4, 0.05))
    await B(() => window.__bastions.frameCost(1, false))
    const png = await page.screenshot({ type: 'jpeg', quality: 86 })
    const d = await B(() => window.__bastions.drawInfo())
    // (one corner that faces nowhere blackens the whole page: such a picture is next to nothing as a file)
    ok(`${name} is a picture`, png.length > width * height * 0.06, `${png.length} bytes; ${d.calls} draws, ${Math.round(d.triangles / 1000)}k triangles`)
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, `${name}.jpg`), png)
    }
  }
  const now = await B(() => window.__bastions.drawInfo().programs)
  // (six are the siege's own, made with its first picture: they are with BEFORE=1 as well)
  ok('the town has no shader made on the way', now - made <= 6, `${made} -> ${now}`)
  await css.evaluate((e) => e.remove())
  if (!BEFORE && WALK !== '0') {
    const { footprint, townPlots } = await import('../plots.ts')
    const houses = townPlots(await B(() => window.__bastions.siegeMatch().ground.layout)).map(footprint)
    // the hero runs at a front door, at a corner and at the slit between two houses, and is stopped by each
    for (const [name, x, z] of [['the lodge', 27, 24], ['the inn', -28, 25.6], ['the home by the squares', 22, 3.6], ['the slit in the back row', 18.4, 26]]) {
      const end = await B(([x, z]) => {
        const b = window.__bastions
        b.pinCamera(null)
        b.warp(x, z)
        const side = Math.abs(z - 3.6) < 1
        b.hold({ forward: 1, sprint: true, yaw: side ? Math.PI / 2 : 0 })
        b.advanceSim(2.5)
        b.hold({ forward: 0, sprint: false })
        const p = b.snapshot().player
        return [p.x, p.z]
      }, [x, z])
      const [ex, ez] = end
      const inside = houses.some((h) => ex > h.minX && ex < h.maxX && ez > h.minZ && ez < h.maxZ) || ez > 36 || Math.abs(ex) > 37
      ok(`the hero is stopped by ${name}`, !inside && Math.hypot(ex - x, ez - z) > 0.5, end.map((v) => v.toFixed(1)).join(', '))
    }
  }
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
