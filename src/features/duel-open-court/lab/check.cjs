// The middle of a duel's court in the built game (`npm run build` first), on a phone: PASS / FAIL, about a minute, most of it the
// game loading. env: EL=earth, FOE=air, MOVE=slab-shot (one of EL's that flies), SIZE=844x390, OUT=<folder> for pictures,
// STAND=1 (then Last Stand, which has its Heartstone again; half a minute more), ROOT=dist (BEFORE=1: a build without the feature)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', FOE = 'air', MOVE = 'slab-shot', SIZE = '844x390', OUT, STAND, ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(good ? 'PASS' : BEFORE ? 'WAS ' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    // (a match asks for the whole screen, and a window that has it cannot be resized)
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  })
  const B = (f, a) => page.evaluate(f, a)
  const start = async (mode, more) => {
    await B(([el, s]) => void window.__bastions.startMode(el, s), [EL, { mode, map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, ...more }])
    await page.waitForFunction((m) => window.__bastions.snapshot().mode === m && ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, mode, { polling: 200 })
    await B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 60 && !(H.snapshot().state === 'play' && !H.flow().countdown); i++) {
        H.skipIntro()
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.filmLook(true)
    })
  }
  /** the hero runs from one side of the middle to the other: where they are after two seconds, and how far they were pushed aside */
  const across = () => B(() => {
    const H = window.__bastions
    H.warp(0.3, 6)
    let aside = 0
    H.hold({ forward: 1, yaw: Math.PI })
    for (let i = 0; i < 40; i++) {
      H.advanceSim(0.05)
      const p = H.snapshot().player
      if (Math.abs(p.z) < 3) aside = Math.max(aside, Math.abs(p.x - 0.3))
    }
    H.hold({ forward: 0 })
    return { z: H.snapshot().player.z, aside }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await start('duel', { duel: { foe: FOE, rounds: 3, standoff: false, dojo: 'stand' } })
  await page.setViewportSize({ width, height })
  const look = async (name) => {
    await B(() => { window.__bastions.playOut(0.1, 0.05); window.__bastions.frameCost(1, false) })
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ path: path.join(OUT, `${name}${BEFORE ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88 })
  }
  const stand = (me, foe) => B(([me, foe]) => {
    const H = window.__bastions
    H.warp(...me)
    H.warpFoe(...foe)
    H.hold({ forward: 0, yaw: Math.atan2(foe[0] - me[0], foe[1] - me[1]) })
    H.playOut(0.8, 0.05)
  }, [me, foe])
  await stand([0, -3.4], [0.6, -7])
  await look('behind')
  await stand([0.2, 5], [-0.2, -4])
  await look('across')
  const hurt = await B((move) => {
    const H = window.__bastions
    const hp = H.nearestFoe().hp
    H.trial2Force('me', move, true)
    let low = hp
    for (let i = 0; i < 40; i++) { H.advanceSim(0.05); low = Math.min(low, H.nearestFoe()?.hp ?? 0) }
    return hp - low
  }, MOVE)
  ok(`${MOVE} reaches the foe across the middle`, hurt > 0, `${hurt.toFixed(1)} health`)
  const run = await across()
  ok('the hero runs straight through the middle', run.z < -2 && run.aside < 0.3, `z ${run.z.toFixed(1)}, ${run.aside.toFixed(2)} m aside`)
  if (STAND) {
    await page.setViewportSize({ width: 211, height: 98 })
    await B(() => { window.__bastions.filmLook(false); window.__bastions.forceEnd('win') })
    await page.waitForFunction(() => { window.__bastions.advanceSim(0.5); return window.__bastions.snapshot().state === 'ended' }, null, { polling: 200 })
    await start('stand', {})
    const r = await across()
    ok('Last Stand has its Heartstone, and it is solid', r.aside > 0.8 || r.z > 1, `z ${r.z.toFixed(1)}, ${r.aside.toFixed(2)} m aside`)
    await page.setViewportSize({ width, height })
    await B(() => window.__bastions.warp(0, 7))
    await look('stand')
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
