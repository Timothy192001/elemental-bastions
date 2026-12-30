// Dust and damp on the hero's clothes in the built game (`npm run build` first), a Duel: PASS / FAIL, about a minute, most of it the
// game loading. env: OWN=fire|water|earth|air (who wears it), OUT=<folder> for pictures, SIZE=844x390 (the page as it is played),
// ROOT=dist (BEFORE=1: a build without the feature, to measure and to take the same pictures of). No more than two at once.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${OWN}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 160, height: 160 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [OWN, OWN === 'earth' ? 'water' : 'earth'])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const programs = () => B(() => window.__bastions.programList().map((p) => JSON.stringify(p)))
  const was = new Set(await programs())
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(true)
    H.filmLook(true)
    H.autoBlock(false)
    H.stillFoes(999, true)
    H.warp(5, -8)
    H.warpFoe(5, 4)
    H.hold({ yaw: 0 })
    H.playOut(1, 1 / 30)
    /** a picture of the hero from `turn` round them (0: the face), and the colours of a box within their skirt and coat */
    window.__look = (turn, far = 2.7) => {
      const p = H.snapshot().player
      const y = H.groundHere(p.x, p.z).h
      H.pinCamera([p.x + far * Math.sin(turn), y + 1.35, p.z + far * Math.cos(turn)], [p.x, y + 0.95, p.z])
      H.frameCost(1, false, H.filmClock())
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const s = document.createElement('canvas')
      s.width = s.height = 420
      const side = Math.min(c.width, c.height)
      const g = s.getContext('2d', { willReadFrequently: true })
      g.drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, 0, 0, 420, 420)
      const px = g.getImageData(178, 130, 64, 150).data
      return { url: s.toDataURL('image/jpeg', 0.93), px: Array.from(px).filter((_, i) => i % 4 < 3) }
    }
  })
  await page.setViewportSize({ width: 420, height: 420 })
  await B(() => new Promise((r) => setTimeout(r, 400)))
  const clean = await B(() => window.__look(0.5))
  /** share of the box that has turned visibly from its own colour (more than 40 of 255 in one of three) */
  const turned = (a) => { let n = 0; for (let i = 0; i < a.px.length; i += 3) if (Math.max(...[0, 1, 2].map((k) => Math.abs(a.px[i + k] - clean.px[i + k]))) > 40) n++; return (3 * n) / a.px.length }
  const pct = (v) => `${Math.round(v * 100)}%`
  const shots = { clean: clean.url }
  for (const [name, el, share, most] of [['dusty', 'earth', 0.5, 0.45], ['very-dusty', 'earth', 1, 0.68], ['wet', 'water', 1, 0.6]]) {
    // (each on clean clothes: a match lets a mark fade by half in half a minute, so it is brought back to nothing by share 0)
    await B(([e, k]) => { for (const o of ['earth', 'water']) window.__bastions.markPlayer(o, 0); window.__bastions.markPlayer(e, k); window.__bastions.playOut(1 / 60, 1 / 60) }, [el, share])
    const a = await B(() => window.__look(0.5))
    shots[name] = a.url
    if (name !== 'dusty') shots[`${name}-back`] = (await B(() => window.__look(Math.PI + 0.5))).url
    const t = turned(a)
    say(`${name}: the clothes keep their colour, and show it`, t > 0.02 && t < most, `${pct(t)} of the coat turned another colour`)
  }
  const now = await programs()
  const mine = now.filter((p) => /war-worn-cloth/.test(p))
  const late = mine.filter((p) => !was.has(p) && !/ebcf-/.test(p))
  say('it is in the shaders made behind the loading screen, and none of its own is made later', mine.length > 0 && !late.length, `${mine.length} with it, ${late.length} later`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const tag = BEFORE ? 'before' : 'now'
    for (const [n, url] of Object.entries(shots)) fs.writeFileSync(path.join(OUT, `${OWN}-${n}-${tag}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    // the page as it is played
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      H.pinCamera(null)
      H.filmLook(false)
      H.warp(5, -8)
      H.warpFoe(5, -3.5)
      H.freezeSim(false)
      for (let i = 0; i < 12; i++) await new Promise((r) => requestAnimationFrame(r))
      H.playOut(1, 1 / 30)
      H.markPlayer('water', 0)
      H.markPlayer('earth', 1)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `${OWN}-page-${SIZE}-${tag}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
