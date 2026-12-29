// The hero under the wall's fire in an attack, in the built game (`npm run build` first), its own frames and HUD on a phone's page.
// Counts what the page shows while scratches come in, then has a foe land a real blow. PASS / FAIL, about a minute, mostly loading.
//   OUT=shots/wounds node src/features/siege-small-wounds/lab/check.cjs
// env: OWN=stone (stone | flame | tide | gale), FOE=tide, SIZE=844x390 (or 390x844), SECONDS=8 (of game),
// QUALITY=low (medium), OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the feature, only measured)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'stone', FOE = 'tide', SIZE = '844x390', SECONDS = '8', OUT, ROOT = 'dist', QUALITY = 'low', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void res.writeHead(404).end()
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
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, {}), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  /** The game's own frames, `seconds` of its clock, the hero kept before the wall and on their feet. What each frame showed. */
  const watch = (seconds) => B((seconds) => new Promise((done) => {
    const b = window.__bastions
    b.hold({ forward: 0 })
    b.warp(5, -60)
    const from = b.siegeInfo().t
    const n = { frames: 0, hits: 0, arcs: 0, most: 0, on: 0, edge: 0, numbers: 0, together: 0 }
    let hp = b.hurtInfo().hp
    const frame = () => {
      const i = b.hurtInfo()
      if (i.hp < hp - 0.05) n.hits++
      hp = i.hp
      if (i.hp < i.maxHp * 0.6) { b.setHealth(1); hp = b.hurtInfo().hp }
      const arcs = [...document.querySelectorAll('.ebh-arc')].filter((e) => +e.style.opacity > 0.1).map((e) => +e.style.opacity)
      const red = [...document.querySelectorAll('.ebc-num--player')].filter((e) => +e.style.opacity > 0.1).length
      n.frames++
      n.arcs += arcs.reduce((a, v) => a + v, 0)
      n.most = Math.max(n.most, arcs.length)
      if (arcs.length) n.on++
      if (+document.getElementById('hurt').style.opacity > 0.15) n.edge++
      n.numbers += red
      n.together = Math.max(n.together, red)
      if (b.siegeInfo().t - from < seconds) requestAnimationFrame(frame)
      else done(n)
    }
    requestAnimationFrame(frame)
  }), seconds)
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await watch(0.8)
    await page.screenshot({ path: path.join(OUT, `${OWN}-${SIZE}-${name}${BEFORE ? '-before' : ''}.png`) })
    await page.setViewportSize({ width: 211, height: 98 })
  }
  await watch(1)
  const n = await watch(+SECONDS)
  const share = (v) => `${Math.round((v / n.frames) * 100)}%`
  ok('the wall fires at the hero', n.hits > 5, `${n.hits} frames with a hit, of ${n.frames}`)
  ok('its scratches put up one number at a time', n.together <= 2, `at most ${n.together} at once, ${(n.numbers / n.frames).toFixed(2)} on average`)
  ok('and little red over the fight', n.arcs / n.frames < 0.45, `arcs: ${(n.arcs / n.frames).toFixed(2)} of a full one on average, at most ${n.most} at once, in ${share(n.on)} of frames`)
  ok('nor at its edge', n.edge / n.frames < 0.15, `in ${share(n.edge)} of frames`)
  await shot('fire')
  const blow = await B(() => new Promise((done) => {
    const b = window.__bastions
    b.setHealth(1)
    // (as a turret or a champion of the siege does it, from the right of the picture)
    const p = b.snapshot().player
    b.siegeMatch().onHero(60, p.x - 6, p.z, 2)
    let edge = 0, arc = 0, i = 0
    const said = new Set()
    const frame = () => {
      edge = Math.max(edge, +document.getElementById('hurt').style.opacity)
      for (const e of document.querySelectorAll('.ebh-arc')) arc = Math.max(arc, +e.style.opacity)
      for (const e of document.querySelectorAll('.ebc-num--player')) if (+e.style.opacity > 0.1) said.add(e.textContent)
      if (++i < 12) requestAnimationFrame(frame)
      else done({ edge, arc, said: [...said] })
    }
    requestAnimationFrame(frame)
  }))
  ok('a real blow shows as ever', blow.edge > 0.3 && blow.arc > 0.5 && blow.said.some((s) => +s >= 15), JSON.stringify(blow))
  await shot('blow')
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
