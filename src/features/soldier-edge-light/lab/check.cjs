// Dark cloth without white dots, in the built game (`npm run build` first): PASS / FAIL, about a minute, nearly all of it loading.
// env: OWN=tide (whose dark cloth is what is judged), FOE=flame (whose land), SIZE=844x390, QUALITY=medium, SCALE=1 (pixels a point), OUT=<folder> for pictures,
// ROOT=dist (a build from before this feature fails the first line)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'tide', FOE = 'flame', SIZE = '844x390', QUALITY = 'medium', SCALE = '1', OUT, ROOT = 'dist' } = process.env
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
/** Single pixels that stand out from dark ones round them, per thousand dark pixels: 3.9 before, 2.0 now (what is left is mostly
 *  spears, bows and shields, which are drawn by other features). */
const MOST = 3
let bad = 0
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: Number(SCALE), serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  await page.setViewportSize({ width, height })
  await B(() => { window.__bastions.advanceSim(4); window.__bastions.frameCost(1, false) })
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  const { x, z } = await B(() => window.__bastions.snapshot().player)
  let dots = 0
  let dark = 0
  // the hero with the army behind, and the army alone
  for (const [name, from, to] of [['hero', [-3.2, 1.8, -3.5], [1.5, 1, 6]], ['army', [1.5, 2, 1], [1, 1, 12]]]) {
    await B(([f, t]) => { window.__bastions.pinCamera(f, t); window.__bastions.playOut(0.05, 0.05); window.__bastions.frameCost(1, false) }, [[x + from[0], from[1], z + from[2]], [x + to[0], to[1], z + to[2]]])
    const png = await page.screenshot({ type: 'png', animations: 'disabled' })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${OWN}-${name}-${SIZE}.png`), png) }
    const r = await B(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const k = document.createElement('canvas')
      const w = (k.width = img.width)
      const h = (k.height = img.height)
      const g = k.getContext('2d')
      g.drawImage(img, 0, 0)
      const { data: d } = g.getImageData(0, 0, w, h)
      const l = (i) => 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]
      let dots = 0
      let dark = 0
      // (the strip people stand in)
      for (let y = Math.round(h * 0.3); y < h * 0.8; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        const round = [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1].map(l).sort((a, b) => a - b)
        if (round[4] > 60) continue
        dark++
        if (l(i) - round[6] > 45) dots++
      }
      return { dots, dark }
    }, 'data:image/png;base64,' + png.toString('base64'))
    dots += r.dots
    dark += r.dark
    console.log(`     ${name}: ${r.dots} dots, ${r.dark} dark pixels`)
  }
  const share = (1000 * dots) / dark
  const seen = `${share.toFixed(1)} per thousand dark pixels (${dots})`
  // (the others wear lighter cloth: next to nothing to count on)
  if (OWN === 'tide') ok('dark cloth has no white dots', share < MOST, seen)
  else console.log('     not judged:', seen)
  await B(() => { window.__bastions.pinCamera(null); window.__bastions.playOut(1, 0.05); window.__bastions.frameCost(1, false) })
  const all = await programs()
  const more = all.filter((p) => !was.has(p) && /soldier-edge-light/.test(p))
  ok('no soldier’s shader is made in the fight', !more.length, `${all.length} programs`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
