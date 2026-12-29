// Faces under Flame's sky in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute and a half, nearly
// all of it the game loading. env: OWN=gale, FOE=flame (whose land), SIZE=844x390, QUALITY=medium, OUT=<folder> for pictures,
// ROOT=dist (the build before this feature fails the first two lines)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'gale', FOE = 'flame', SIZE = '844x390', QUALITY = 'medium', OUT, ROOT = 'dist' } = process.env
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
const COLD = 0.005
const SCARLET = 0.08
let bad = 0
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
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
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  await B(() => { window.__bastions.playOut(0.06, 0.03); window.__bastions.frameCost(1, false) })
  const was = new Set(await programs())
  const me = await B(() => window.__bastions.snapshot().player)
  // from both sides of the hero, 0.7 m off; the middle of the picture is the head
  let cold = 0
  let scarlet = 0
  let seen = 0
  for (const [name, side, on, x] of [['left', 0.6, 0.25, 0.02], ['right', -0.55, 0.4, -0.16]]) {
    const s = Math.cos(me.yaw)
    const c = Math.sin(me.yaw)
    await B(([f, t]) => window.__bastions.pinCamera(f, t), [[me.x + on * c + side * s, 1.64, me.z + on * s - side * c], [me.x, 1.58, me.z]])
    await B(() => { window.__bastions.playOut(0.03, 0.03); window.__bastions.frameCost(1, false) })
    const png = await page.screenshot({ type: 'png' })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${OWN}-in-${FOE}-${name}.png`), png) }
    const r = await B(async ([src, x]) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const k = document.createElement('canvas')
      k.width = img.width
      k.height = img.height
      const g = k.getContext('2d')
      g.drawImage(img, 0, 0)
      const h = img.height
      const { data } = g.getImageData(Math.round(img.width / 2 + h * x), Math.round(h * 0.31), Math.round(h * 0.13), Math.round(h * 0.27))
      let cold = 0
      let scarlet = 0
      for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
        if (g > r) cold++
        if (r > 90 && r > g * 3) scarlet++
      }
      return { cold, scarlet, all: data.length / 4 }
    }, ['data:image/png;base64,' + png.toString('base64'), x])
    cold += r.cold
    scarlet += r.scarlet
    seen += r.all
    console.log(`     ${name}: ${r.cold} cold and ${r.scarlet} scarlet of ${r.all} pixels`)
  }
  const share = (n) => `${((100 * n) / seen).toFixed(1)}% of the face`
  ok('no hair, lip or tooth shines in the side’s colour', cold / seen < COLD, share(cold))
  ok('no cheek is scarlet', scarlet / seen < SCARLET, share(scarlet))
  await B(() => { window.__bastions.pinCamera(null); window.__bastions.playOut(2, 0.05); window.__bastions.frameCost(1, false) })
  const more = (await programs()).filter((p) => !was.has(p) && /hero-true-skin/.test(p))
  ok('no head’s shader is made in the fight', !more.length, `${was.size} programs; new: ${more.length} ${more.join(' ').slice(0, 200)}`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
