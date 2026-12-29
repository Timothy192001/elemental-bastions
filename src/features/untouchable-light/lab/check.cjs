// The light on who cannot be hit, in the built game (`npm run build` first). PASS / FAIL, about a minute, most of it loading.
// Counts how often the hero goes out of the picture and comes back while nothing can hit them, frame by frame.
//   WHERE=duel (default: held by a blow, then let go) | siege (fallen, then back on the field), EL=stone, FOE=flame, SIZE=844x390,
//   OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the feature, to measure only)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { WHERE = 'duel', EL = 'stone', FOE = 'flame', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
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
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, WHERE, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript((faction) => {
    Element.prototype.requestFullscreen = async () => {}
    // (drawn on the game's own clock: the old switching went by it)
    window.draw = () => window.__bastions.frameCost(1, false, window.__bastions.filmClock())
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, EL)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  if (WHERE === 'siege') {
    await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [EL, FOE])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  } else {
    await B(([el, foe]) => window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [element[EL], element[FOE]])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 60; i++) {
        if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
        H.skipIntro()
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
    })
  }
  await B(() => { window.__bastions.filmLook(true); window.__bastions.stillFoes(600, true) })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  // (Reduce Motion or not, a hit shows; the camera stands still, so whatever changes is the hero)
  const pin = (far) => B((far) => {
    const H = window.__bastions
    const p = H.snapshot().player
    const a = p.yaw + 0.55
    H.pinCamera([p.x + far * Math.sin(a), 1 + p.y + far * 0.12, p.z + far * Math.cos(a)], [p.x, 0.98 + p.y, p.z])
  }, far)
  if (WHERE === 'siege') {
    await B(() => {
      const H = window.__bastions
      H.hurtPlayer(9999, 0)
      for (let i = 0; i < 600 && !H.snapshot().player.alive; i++) H.advanceSim(1 / 30)
    })
    ok('back on the field', await B(() => window.__bastions.snapshot().player.alive))
  } else {
    // a blow that throws them down: the game holds a duellist 0.9 s at most, then nothing hits them for 0.45 s
    await B(() => { const H = window.__bastions; H.setHealth(1); H.hurtPlayer(20, 26); H.playOut(1.2, 0.05) })
  }
  /** One frame on (1/30 s); how much of a box within the hero is another picture than the frame before. */
  const change = async (step) => {
    const png = await page.screenshot({ type: 'png' })
    return B(async ([src, step]) => {
      const im = new Image()
      im.src = src
      await im.decode()
      const c = document.createElement('canvas')
      const w = (c.width = 24)
      const h = (c.height = 48)
      const x = c.getContext('2d', { willReadFrequently: true })
      x.drawImage(im, im.width / 2 - im.height * 0.1, im.height * 0.3, im.height * 0.2, im.height * 0.5, 0, 0, w, h)
      const d = x.getImageData(0, 0, w, h).data
      let n = 0
      if (window.was) for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - window.was[i]) + Math.abs(d[i + 1] - window.was[i + 1]) + Math.abs(d[i + 2] - window.was[i + 2]) > 60) n++
      window.was = d
      window.__bastions.playOut(step, step)
      draw()
      return n / (w * h)
    }, ['data:image/png;base64,' + png.toString('base64'), step])
  }
  /** (the page hears of its new size a little later, and that empties the canvas: draw only after it) */
  const size = async (w, h) => {
    await page.setViewportSize({ width: w, height: h })
    await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  const picture = async (name) => {
    if (!OUT) return
    await size(width, height)
    await B(() => draw())
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${WHERE}-${EL}-${name}${BEFORE ? '-before' : ''}.png`) })
    await size(211, 98)
    await B(() => { window.was = null; draw() })
  }
  const frames = WHERE === 'siege' ? 60 : 36
  const at = WHERE === 'siege' ? [4, 8, 12, 16, 44, 56] : [6, 10, 13, 16, 19, 34]
  const stands = WHERE === 'siege' ? 22 : 7
  let jumps = 0
  const seen = []
  await pin(2.6)
  await B(() => void draw())
  for (let i = 0; i < frames; i++) {
    if (OUT && at.includes(i)) await picture(String(i).padStart(2, '0'))
    const k = await change(1 / 30)
    // (whoever springs to their feet changes as much as one who is switched off: look once they stand)
    if (i >= stands && k > 0.45) jumps++
    seen.push(k.toFixed(2))
  }
  ok(`${frames - stands} frames without the hero going out or coming back`, jumps === 0, `${jumps} times; ${seen.join(' ')}`)
  ok('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
