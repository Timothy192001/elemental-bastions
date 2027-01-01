// The ladders of an attack in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// The order is given in the tray as a player would; then the squad is followed up the wall.
//   node src/features/siege-scaling-ladders/lab/check.cjs
// env: OWN / FOE (flame / stone), SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist, QUALITY=low
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', ROOT = 'dist', QUALITY = 'low', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const FACE = -43
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN} ${SIZE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small whenever nothing is looked at: drawing in software is what takes the time)
  const small = { width: 200, height: 120 }
  const page = await browser.newPage({ viewport: small, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|stay at home/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, quality]) => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    window.__mine = () => window.__bastions.siegeInfo()?.followers.find((q) => q.id === 'siege-scaling-ladders')
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  const shot = async (n, draw = true) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await B(async (d) => { await new Promise((r) => requestAnimationFrame(r)); const H = window.__bastions; if (d) H.frameCost(1, false, H.filmClock()) }, draw)
    await page.screenshot({ path: path.join(OUT, `${OWN}-${SIZE}-${n}.jpg`), type: 'jpeg', quality: 90 })
    await page.setViewportSize(small)
  }
  const info = () => B(() => window.__mine())
  const tray = () => B(() => ({ open: !document.querySelector('.ebod-drawer').hidden, note: document.querySelector('.ebod-note').textContent, name: document.querySelector('.ebzl-tile').textContent }))
  const give = async () => {
    await page.setViewportSize({ width, height })
    if (!(await tray()).open) { await page.tap('.ebod-open'); await frames(6) }
    if (await B(() => !document.querySelector('.ebho-2'))) { await page.tap('.ebho-more'); await frames(4) }
    await page.tap('.ebzl-tile')
    await frames(3)
  }

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await frames(3)
  await B(() => window.__bastions.filmLook(true))
  const shaders = () => B(() => window.__bastions.programList().length)
  say('nothing of it is on the screen while the tray is shut', await B(() => !document.querySelector('.ebzl-tile')?.checkVisibility()))

  await give()
  const early = await tray()
  say('still in camp: the tray stays and says why', early.open && /at the wall/.test(early.note), early.note)
  const fit = await B(() => {
    const box = (e) => e.getBoundingClientRect()
    const seen = [...document.querySelectorAll('.ebod-tiles button')].filter((b) => b.checkVisibility({ visibilityProperty: true }))
    const tile = document.querySelector('.ebzl-tile'), a = box(tile)
    const over = seen.filter((b) => b !== tile && Math.min(a.right, box(b).right) - Math.max(a.left, box(b).left) > 1 && Math.min(a.bottom, box(b).bottom) - Math.max(a.top, box(b).top) > 1)
    const cut = [...tile.querySelectorAll('b,small')].filter((e) => e.checkVisibility()).map(box).some((q) => q.left < a.left || q.right > a.right)
    const drawer = document.querySelector('.ebod-drawer')
    const long = drawer.scrollHeight
    tile.hidden = true
    const was = drawer.scrollHeight
    tile.hidden = false
    return { w: a.width, h: a.height, on: a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, over: over.length, cut, long, was }
  })
  say('the tile is on the page, 44 px or more, over nothing, no word cut off', fit.on && Math.min(fit.w, fit.h) >= 44 && !fit.over && !fit.cut, `${fit.w.toFixed(0)}x${fit.h.toFixed(0)}`)
  say('the tray is no longer than without it', fit.long <= fit.was, `${fit.long} px, ${fit.was} without`)
  await shot('1-tray', false)

  // the fight for the field is cut short: whoever stands outside is gone, a squad of the garrison is on the wall at the end of
  // the left road, and one of ours has come up to it
  await B((face) => {
    const H = window.__bastions, m = H.siegeMatch()
    const all = [...m.bands.values()]
    const guards = all.find((b) => b.q.side === 'defend' && b.onWall)
    for (let i = 0; i < 30; i++) {
      if (i < 20) m.send(guards.id, 'left', false)
      H.setHealth(1)
      H.advanceSim(1)
    }
    for (const b of m.bands.values()) if (b.q.side === 'defend' && b !== guards) for (const s of [...b.q.members]) m.strikeAt('attacker', s.id, 9999, 0, s.x, s.z)
    const ours = [...m.bands.values()].find((b) => b.q.side === 'attack' && b.q.members.filter((s) => b.bodies.get(s.id).role !== 'ranged').length >= 3)
    m.command({ command: 'flank-left', squads: [ours.id] })
    ours.q.members.forEach((s, i) => Object.assign(s, { x: 33 + (i % 3), z: face - 15 - (i > 2 ? 1.3 : 0) }))
    Object.assign(ours.proxy, { x: 34, z: face - 15.5 })
    H.advanceSim(0.2)
  }, FACE)
  await frames(3)
  const before = await shaders()
  await give()
  const on = await tray()
  let s = await info()
  say('given: the tray shuts and they are on their way', !on.open && s.state === 'on' && s.ladders.length === 2, `${JSON.stringify(s)} ${on.note}`)
  await page.setViewportSize(small)
  /** On until `until`, `most` seconds at the most; the hero stands behind them and looks at the wall. */
  const play = (until, most) => B(([face, u, n]) => {
    const H = window.__bastions
    const ok = new Function('i', `return ${u}`)
    for (let t = 0; t < n && !ok(window.__mine()); t += 0.1) {
      H.warp(26, face - 9)
      H.hold({ yaw: 0.3 })
      H.setHealth(1)
      H.playOut(0.1, 1 / 20)
    }
    return window.__mine()
  }, [FACE, until, most])
  s = await play("i.ladders.includes('carry') && i.walk > 0 && window.__n++ > 12 || (window.__n ??= 0, false)", 1.5)
  await shot('2-carried')
  s = await play("i.ladders.includes('raise')", 12)
  await B(() => window.__bastions.playOut(0.9, 1 / 20))
  await shot('3-raised')
  s = await play('i.climb > 1 || i.state !== "on"', 12)
  await B(() => window.__bastions.playOut(1, 1 / 20))
  await shot('4-climbing')
  const pin = (from, to) => B(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
  await pin([22.5, 4.2, FACE - 9], [30, 4.4, FACE - 0.5])
  await shot('4-climbing-close')
  await B(() => window.__bastions.pinCamera(null))
  s = await play('i.top > 1 || i.state !== "on"', 12)
  say('two ladders are raised, and they get up', s.raised === 2 && s.top > 1, JSON.stringify(s))
  // is each drawn where he should be: on a ladder, or on the walk?
  const places = await B((face) => {
    const H = window.__bastions, m = H.siegeMatch()
    const id = window.__mine().squad
    return m.figures().filter((f) => f.squad === id && f.alive).map((f) => [f.x.toFixed(1), (f.z - face).toFixed(1), f.lift.toFixed(1)].join(' '))
  }, FACE)
  const wrong = places.filter((p) => { const [, z, y] = p.split(' ').map(Number); return y > 6.9 ? z < -0.7 || z > 2.7 : z > -0.1 })
  say('everybody is on the ground, on a ladder or on the walk', places.length > 2 && !wrong.length, places.join(' | '))
  await B(() => window.__bastions.playOut(1.2, 1 / 20))
  await shot('5-on-top')
  // as the player sees it from some way off
  await B((face) => { const H = window.__bastions; H.warp(33.5, face - 17); H.hold({ yaw: -0.3 }); H.setHealth(1); H.playOut(0.8, 1 / 20) }, FACE)
  await frames(10)
  await shot('6-from-afar')
  const end = await play('i.state !== "on"', 60)
  say('they fought up there, and came down again', end.state !== 'on' && end.guards + end.turrets > 0, JSON.stringify(end))
  await shot('7-after')
  const after = await shaders()
  say('no shader was made for it', await B(() => window.__bastions.programList().filter((p) => JSON.stringify(p).includes('siege-ladder')).length <= 1), `${before} programs before, ${after} after`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
