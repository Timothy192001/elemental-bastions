// Cloth that burns, in the built game (`npm run build` first): a Duel, the foe is hit by fire. PASS / FAIL, about a minute, most of it
// the game loading. env: FOE=water|earth|air|fire (who burns), EL=fire (the player), MAP=ruined-plain, OUT=<folder> for pictures,
// SIZE=844x390, ROOT=dist (BEFORE=1: a build without the feature, to measure and to take the same pictures of)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', FOE = 'water', MAP = 'ruined-plain', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/burning-cloth/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    // (a match asks for the whole screen, and a window that has it cannot be resized)
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe, map]) => window.__bastions.startMode(el, { mode: 'duel', map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: 'stand' } }), [EL, FOE, MAP])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p))
  const was = new Set(await programs())
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.stillFoes(600, true)
  })
  await page.setViewportSize({ width, height })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  /** a picture of the foe from 2.4 m, and which share of a box within their coat is flat, full red */
  const look = async (name, far = 2.4) => {
    await B((far) => {
      const H = window.__bastions
      const f = H.nearestFoe()
      const p = H.snapshot().player
      const d = Math.hypot(p.x - f.x, p.z - f.z)
      // from the player's side, a little round them
      const a = Math.atan2(p.x - f.x, p.z - f.z) + 0.5
      H.pinCamera([f.x + far * Math.sin(a), 1 + far * 0.18, f.z + far * Math.cos(a)], [f.x, 1.05, f.z])
      H.frameCost(1, false)
      return d
    }, far)
    const png = await page.screenshot({ type: 'png' })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${FOE}-${name}${BEFORE ? '-before' : ''}.png`), png) }
    return B(async (src) => {
      const im = new Image()
      im.src = src
      await im.decode()
      const c = document.createElement('canvas')
      const w = (c.width = Math.round(im.height * 0.16))
      const h = (c.height = Math.round(im.height * 0.5))
      const x = c.getContext('2d')
      x.drawImage(im, (im.width - w) / 2, im.height * 0.33, w, h, 0, 0, w, h)
      const d = x.getImageData(0, 0, w, h).data
      let red = 0
      for (let i = 0; i < d.length; i += 4) if (d[i] > 165 && d[i + 1] < d[i] * 0.62 && d[i + 2] < d[i] * 0.55) red++
      return red / (w * h)
    }, 'data:image/png;base64,' + png.toString('base64'))
  }
  await B(() => { window.__bastions.hold({ forward: 0 }); window.__bastions.playOut(1, 0.05) })
  const strike = () => B(() => { const H = window.__bastions; return H.labStrike(H.nearestFoe().id, 'fire', false, 14) })
  const plain = await look('plain')
  const id = await B(() => window.__bastions.nearestFoe()?.id)
  ok('there is a foe to set on fire', id !== undefined, `id ${id}`)
  await strike()
  await B(() => window.__bastions.playOut(0.07, 0.035))
  const landed = await look('landed')
  // (sparks and flames of the hit have gone, the cloth goes on burning)
  await B(() => window.__bastions.playOut(0.85, 0.05))
  const burning = await look('burning')
  await look('far', 6)
  const pct = (v) => `${(v * 100).toFixed(1)}%`
  const own = FOE === 'fire' || FOE === 'earth' ? 1 : 0.35
  ok('as fire lands the coat keeps its colour', landed - plain < own, `${pct(plain)} -> ${pct(landed)} of it flat red`)
  ok('and while it burns', burning - plain < own * 0.8, `${pct(burning)}`)
  await B(() => window.__bastions.playOut(6, 0.1))
  await look('after')
  // (the threads of `hero-cloth-folds-physics`, `ebcf-`, are woven in as the intro runs: a coat is made again for those with and without us)
  const more = (await programs()).filter((p) => !was.has(p) && /burning-cloth/.test(p) && !/ebcf-/.test(p))
  const has = (await programs()).filter((p) => /burning-cloth/.test(p)).length
  ok('it is in the shaders made behind the loading screen, and none of its own is made later', has > 0 && !more.length, `${has} with it, ${more.length} made later`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
