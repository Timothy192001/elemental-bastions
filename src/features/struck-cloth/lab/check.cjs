// Cloth that is struck, in the built game (`npm run build` first): a Duel, the foe takes a plain blow, then ice. PASS / FAIL, about a
// minute, most of it the game loading. env: FOE=fire|earth|air (who is hit), EL=water (the player; only Tide's ice leaves frost), MAP=ruined-plain, OUT=<folder> for pictures,
// SIZE=844x390, ROOT=dist (BEFORE=1: a build without the feature, to measure and to take the same pictures of)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'water', FOE = 'fire', MAP = 'ruined-plain', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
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
  page.on('console', (m) => (/struck-cloth/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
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
  /** a picture of the foe from 2.4 m; of a box within the skirt of their coat (clear of the burst of the blow): its mean colour, and the share of it that is blank white */
  const look = async (name, far = 2.4) => {
    await B((far) => {
      const H = window.__bastions
      const f = H.nearestFoe()
      const p = H.snapshot().player
      const a = Math.atan2(p.x - f.x, p.z - f.z) + 0.5
      H.pinCamera([f.x + far * Math.sin(a), 1 + far * 0.18, f.z + far * Math.cos(a)], [f.x, 1.05, f.z])
      H.frameCost(1, false)
    }, far)
    const png = await page.screenshot({ type: 'png' })
    if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${FOE}-${name}${BEFORE ? '-before' : ''}.png`), png) }
    return B(async (src) => {
      const im = new Image()
      im.src = src
      await im.decode()
      const c = document.createElement('canvas')
      const w = (c.width = Math.round(im.height * 0.09))
      const h = (c.height = Math.round(im.height * 0.14))
      const x = c.getContext('2d')
      x.drawImage(im, (im.width - w) / 2, im.height * 0.56, w, h, 0, 0, w, h)
      const d = x.getImageData(0, 0, w, h).data
      const mean = [0, 0, 0]
      let white = 0
      for (let i = 0; i < d.length; i += 4) {
        for (let k = 0; k < 3; k++) mean[k] += d[i + k] / (w * h)
        if (Math.min(d[i], d[i + 1], d[i + 2]) > 170) white += 1 / (w * h)
      }
      return { rgb: mean, white }
    }, 'data:image/png;base64,' + png.toString('base64'))
  }
  const away = (a, b) => Math.hypot(...a.rgb.map((v, k) => v - b.rgb[k]))
  const say = (v) => `rgb ${v.rgb.map(Math.round).join(' ')}`
  // (on Stone's and Gale's pale coats neither light stands out as much: they are for looking at)
  const dark = FOE === 'fire'
  await B(() => { window.__bastions.hold({ forward: 0 }); window.__bastions.playOut(1, 0.05) })
  const id = await B(() => window.__bastions.nearestFoe()?.id)
  ok('there is a foe to hit', id !== undefined, `id ${id}`)
  const plain = await look('plain')
  // (an air blow: it leaves no mark of an element)
  await B(() => { const H = window.__bastions; H.labStrike(H.nearestFoe().id, 'air', false, 8); H.playOut(0.04, 0.04) })
  const blow = await look('blow')
  ok('as a blow lands the coat keeps its colour', !dark || away(blow, plain) < 110, `${say(plain)} -> ${say(blow)}, ${away(blow, plain).toFixed(0)} off`)
  await B(() => window.__bastions.playOut(2, 0.05))
  await B(() => { const H = window.__bastions; H.labStrike(H.nearestFoe().id, 'water', true, 8); H.playOut(0.8, 0.04) })
  const frost = await look('frost')
  ok('and shows between the rime under frost', !dark || frost.white < 0.5, `${say(frost)}, ${(frost.white * 100).toFixed(0)}% blank white`)
  await look('frost-far', 6)
  await B(() => window.__bastions.playOut(4, 0.1))
  await look('after')
  // (the threads of `hero-cloth-folds-physics`, `ebcf-`, are woven in as the intro runs: a coat is made again for those with and without us)
  const more = (await programs()).filter((p) => !was.has(p) && /struck-cloth/.test(p) && !/ebcf-/.test(p))
  const has = (await programs()).filter((p) => /struck-cloth/.test(p)).length
  ok('it is in the shaders made behind the loading screen, and none of its own is made later', has > 0 && !more.length, `${has} with it, ${more.length} made later`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
