// The arena's grass in the built game (`npm run build` first): PASS / FAIL, about 80 s, most of it the game loading.
//   node src/features/rooted-turf/lab/check.cjs
// env: SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist (BEFORE=1 for a build without this feature)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIZE = '844x390', OUT, ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.startMode('fire', { mode: 'duel', teams: 'ffa', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: 'earth', rounds: 3, standoff: false } }))
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const programs = () => B(() => window.__bastions.programList().filter((p) => JSON.stringify(p).includes('rooted-turf')).length)
  const early = await programs()
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.stillFoes(600, true)
  })
  const css = await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  let lime = 0
  let odd = 0
  let all = 0
  // three patches, each from over the hero's shoulder and from close by
  for (const [i, [x, z, near]] of [[10, -14], [0, 18], [14, 6], [0, 18, 1], [10, -14, 1], [14, 6, 1]].entries()) {
    const n = await B(([x, z, near]) => {
      const H = window.__bastions
      H.duelHeal()
      H.pinCamera(null)
      H.warp(x, z)
      H.warpFoe(x * 0.6, z * 0.6)
      H.playOut(1.2, 1 / 20)
      const g = H.groundHere(x, z).h
      if (near) H.pinCamera([x - 3.4, g + 1.5, z + 2.2], [x, g + 0.2, z])
      const c = document.createElement('canvas')
      c.width = innerWidth
      c.height = innerHeight
      const p = c.getContext('2d', { willReadFrequently: true })
      // (the lower half: the ground, without the stands and their banners)
      const look = () => {
        H.frameCost(1, false, H.filmClock())
        p.drawImage(H.debug().renderer.domElement, 0, 0, c.width, c.height)
        return p.getImageData(0, c.height >> 1, c.width, c.height >> 1).data
      }
      // the same moment without the turf and with it: a red coat or a green sash is none of its doing
      const turf = H.debug().scene.getObjectByName('vibrant-turf')
      turf.visible = false
      const bare = look()
      turf.visible = true
      const data = look()
      const lime = (d, k) => d[k + 1] > 110 && d[k + 1] > 1.35 * d[k] && d[k + 1] > 1.5 * d[k + 2]
      const odd = (d, k) => d[k] > 1.6 * d[k + 1] && d[k + 2] > 1.3 * d[k + 1] && d[k] > 90
      const out = [0, 0, data.length / 4]
      for (let k = 0; k < data.length; k += 4) {
        if (lime(data, k) && !lime(bare, k)) out[0]++
        if (odd(data, k) && !odd(bare, k)) out[1]++
      }
      return out
    }, [x, z, near])
    lime += n[0]
    odd += n[1]
    all += n[2]
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: path.join(OUT, `turf-${i}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
    }
  }
  await css.evaluate((e) => e.remove())
  const share = (n) => `${((n / all) * 100).toFixed(3)}% of the ground in six views`
  ok('no lime green on the ground', BEFORE ? lime / all > 0.01 : lime / all < 0.001, share(lime))
  ok('no magenta blades', BEFORE ? odd > 0 : odd / all < 0.00002, share(odd))
  if (!BEFORE) ok('its shader is there before the fight, and stays the only one', early === 1 && (await programs()) === 1, `${early} -> ${await programs()}`)
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
