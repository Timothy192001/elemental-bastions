// The smoke screen in the built game (npm run build first), with real taps on a phone's page: PASS / FAIL, about a minute, most of
// it the game loading.
//   node src/features/siege-smoke-screen/lab/check.cjs
// env: OWN / FOE (flame / stone), SIZE=844x390 (or 390x844), QUALITY=low|medium|high, OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIZE = '844x390', QUALITY = 'low', OUT } = process.env
const FACE = -43
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../../dist')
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
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  const frames = (n) => B((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  const shot = async (n) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await B(async () => { await new Promise((r) => requestAnimationFrame(r)); const H = window.__bastions; H.frameCost(1, false, H.filmClock()) })
    await page.screenshot({ path: path.join(OUT, `${OWN}-${SIZE}-${n}.jpg`), type: 'jpeg', quality: 90 })
    await page.setViewportSize(small)
  }
  const screen = () => B(() => window.__bastions.siegeInfo().followers.find((f) => f.id === 'siege-smoke-screen'))
  const tray = () => B(() => ({ open: !document.querySelector('.ebod-drawer').hidden, note: document.querySelector('.ebod-note').textContent, name: document.querySelector('.ebvl-tile b').textContent, seen: (() => {
    const a = document.querySelector('.ebod-note').getBoundingClientRect(), b = document.querySelector('.ebod-drawer').getBoundingClientRect()
    return a.height > 0 && a.bottom <= Math.min(b.bottom, innerHeight) + 1
  })() }))
  /** Taps the order, behind More; the game stands still meanwhile. */
  const give = async () => {
    await page.setViewportSize({ width, height })
    if (!(await tray()).open) { await page.tap('.ebod-open'); await frames(6) }
    if (await B(() => !document.querySelector('.ebho-2'))) { await page.tap('.ebho-more'); await frames(4) }
    await page.tap('.ebvl-tile')
    await frames(3)
  }

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([a, b]) => void window.__bastions.startSiege('attacker', a, b, { wallLevel: 5, turretLevel: 5 }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await frames(3)
  await B(() => window.__bastions.filmLook(true))
  const programs = await B(() => window.__bastions.programList().length)
  say('nothing of it is on the screen while the tray is shut', await B(() => !document.querySelector('.ebvl-tile')?.checkVisibility()))

  await give()
  const early = await tray()
  say('still in camp: the tray stays and says so', early.open && early.seen && /Too far/.test(early.note), `${early.note}${early.seen ? '' : ' (out of sight)'}`)
  const fit = await B(() => {
    const seen = [...document.querySelectorAll('.ebod-tiles button')].filter((b) => b.checkVisibility({ visibilityProperty: true }))
    const box = (e) => e.getBoundingClientRect()
    const tile = document.querySelector('.ebvl-tile'), a = box(tile)
    const over = seen.filter((b) => b !== tile && Math.min(a.right, box(b).right) - Math.max(a.left, box(b).left) > 1 && Math.min(a.bottom, box(b).bottom) - Math.max(a.top, box(b).top) > 1)
    const words = [...tile.querySelectorAll('b,small')].filter((e) => e.checkVisibility()).map(box)
    const long = document.querySelector('.ebod-drawer').scrollHeight
    tile.hidden = true
    const was = document.querySelector('.ebod-drawer').scrollHeight
    tile.hidden = false
    return { w: a.width, h: a.height, on: a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight, over: over.length, cut: words.some((q) => q.left < a.left || q.right > a.right), long, was }
  })
  say('the tile is on the page, 44 px or more, over nothing, no word cut off', fit.on && Math.min(fit.w, fit.h) >= 44 && !fit.over && !fit.cut, `${fit.w.toFixed(0)}x${fit.h.toFixed(0)}`)
  say('the tray is no longer than without it', fit.long <= fit.was, `${fit.long} px, ${fit.was} without`)
  await shot('1-tray')

  // to the wall
  await page.setViewportSize(small)
  await B((face) => {
    const H = window.__bastions, m = H.siegeMatch()
    m.command({ command: 'attack-wall' })
    for (let i = 0; i < 90; i++) {
      H.setHealth(1)
      H.advanceSim(1)
      let front = -Infinity
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length) front = Math.max(front, b.proxy.z)
      if (front > face - 50) break
    }
  }, FACE)
  await frames(3)
  await give()
  const on = await tray()
  let s = await screen()
  say('given: the tray shuts and the smoke is up', !on.open && s.state === 'on' && /^\d+ s$/.test(on.name), `${on.name}, ${s.road} road, from ${-s.from} m before the wall ${on.note}`)
  await page.setViewportSize(small)

  // behind the foremost squad on that road; whom do the turrets aim at while it lies there?
  const aimed = await B((face) => {
    const H = window.__bastions, m = H.siegeMatch()
    const { road, from, beside } = H.siegeInfo().followers.find((f) => f.id === 'siege-smoke-screen')
    H.warp(m.ground.field.lanes[road].line[3].x + beside, face + from - 7)
    H.hold({ yaw: 0 })
    let inside = 0, at = 0, all = 0
    for (let i = 0; i < 60; i++) {
      H.setHealth(1)
      H.playOut(0.1, 1 / 20)
      const f = H.siegeInfo().followers.find((q) => q.id === 'siege-smoke-screen')
      inside = Math.max(inside, f.hidden.length)
      for (const t of m.turrets.turrets) if (t.target) { all++; if (f.hidden.includes(t.target)) at++ }
    }
    return { inside, at, all }
  }, FACE)
  say('squads are hidden in it, and no turret aims at them', aimed.inside > 0 && aimed.at === 0, `up to ${aimed.inside} squads; ${aimed.at} of ${aimed.all} aims`)
  await shot('2-from-behind')
  await B((face) => {
    const H = window.__bastions, m = H.siegeMatch()
    const { road, from, beside } = H.siegeInfo().followers.find((f) => f.id === 'siege-smoke-screen')
    H.warp(m.ground.field.lanes[road].line[3].x + beside, face + from + 8)
    H.setHealth(1)
    H.playOut(4, 1 / 20)
  }, FACE)
  await shot('3-in-it')
  // from above, for the picture
  const { road, from, beside } = await screen()
  await B(([r, z, side]) => {
    const x = window.__bastions.siegeMatch().ground.field.lanes[r].line[3].x + side
    window.__bastions.pinCamera([x + 15, 13, z - 22], [x, 1, z + 13])
  }, [road, FACE + from, beside])
  await shot('4-from-above')
  await B(() => window.__bastions.pinCamera(null))
  s = await screen()
  say('cards were let go', s.cards > 30, `${s.cards}, ${s.missed} shots went astray`)
  await B(() => { window.__bastions.setHealth(1); window.__bastions.playOut(15, 1 / 20) })
  await frames(20)
  s = await screen()
  const stage = await B(() => window.__bastions.siegeMatch().stage)
  say('then it is over, and the next has to wait', s.state === 'wait' || stage !== 'outer', `${s.state}, ${(await tray()).name}`)
  say('no shader was made for it', (await B(() => window.__bastions.programList().filter((p) => /plume/.test(JSON.stringify(p))).length)) <= 1, `${programs} programs at the start`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
