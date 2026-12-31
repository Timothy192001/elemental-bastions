// Tide's finisher in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading. A duel,
// the finisher let go of a charge with the foe near and far, on the run too, and the drawn bones measured tick by tick.
//   node src/features/spinning-finisher/lab/check.cjs
// env: SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist (a build without the feature fails: that is the fault)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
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
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__hips = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.9) hips = o
      })
      return hips
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.startMode('water', { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'air', rounds: 3, standoff: false } }))
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      H.skipIntro()
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    const NAMES = ['upperarm_l', 'upperarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'ball_l', 'ball_r']
    window.__ready = (foe, going) => {
      H.hold({})
      H.duelHeal()
      H.stillFoes(600, true)
      H.warp(6, -6)
      H.warpFoe(6, foe)
      H.playOut(1.5, 1 / 60)
      H.hold({ ...going, attack: true })
      H.playOut(0.6, 1 / 60)
      H.hold(going)
    }
    /** Punch tapped until the last blow of the chain begins */
    window.__chain = () => {
      H.hold({})
      H.duelHeal()
      H.stillFoes(600, true)
      H.warp(6, -6)
      H.warpFoe(6, -3)
      H.playOut(1.5, 1 / 60)
      for (let i = 0; i < 40; i++) {
        H.duelHeal()
        H.hold({ attack: true })
        if (H.playOut(0.1, 1 / 60).some((r) => /Whip_4/.test(r.me))) break
        H.hold({})
        if (H.playOut(0.1, 1 / 60).some((r) => /Whip_4/.test(r.me))) break
      }
      H.hold({})
    }
    /** the blow, tick by tick: how far the hips came round and how the arms jumped at worst */
    window.__blow = (foe, going) => {
      if (foe === null) window.__chain()
      else window.__ready(foe, going)
      const d = H.duelInfo().player
      const hips = window.__hips(d.x, d.z)
      const bones = NAMES.map((n) => hips.getObjectByName(n))
      const o = { clip: '', arms: 0, turned: 0, most: 0, slid: 0 }
      let [a, b, yaw, at0, soles] = [null, null, 0, null, [9, 9]]
      for (let i = 0; i < 48; i++) {
        const row = H.playOut(1 / 60 - 1e-5, 1 / 60)[0].me
        if (/Whip_4/.test(row)) o.clip = 'Water_Whip_4'
        const p = H.duelInfo().player
        const now = bones.map((x) => { x.updateWorldMatrix(true, false); const e = x.matrixWorld.elements; return [e[12] - p.x, e[13], e[14] - p.z] })
        // how far the boot that slides least goes along the floor (a sole is as low as it ever gets, or 2.5 cm over that)
        const world = now.slice(6).map(([x, y, z]) => [x + p.x, y, z + p.z])
        soles = soles.map((y, k) => Math.min(y, world[k][1]))
        const down = at0 ? world.flatMap((w, k) => (w[1] < soles[k] + 0.025 ? [Math.hypot(w[0] - at0[k][0], w[2] - at0[k][2])] : [])) : []
        if (down.length) o.slid += 100 * Math.min(...down)
        at0 = world
        const at = Math.atan2(now[5][0] - now[4][0], now[5][2] - now[4][2])
        if (a) {
          const by = Math.atan2(Math.sin(at - yaw), Math.cos(at - yaw)) * 180 / Math.PI
          o.turned += by
          o.most = Math.max(o.most, Math.abs(by))
        }
        if (b) for (let k = 0; k < 4; k++) o.arms = Math.max(o.arms, 100 * Math.hypot(...[0, 1, 2].map((c) => now[k][c] - 2 * a[k][c] + b[k][c])))
        yaw = at
        b = a
        a = now
      }
      H.hold({})
      return o
    }
  })
  for (const [name, foe, going] of [['five taps', null, {}], ['the foe near', -4.2, {}], ['the foe far', 4, {}], ['on the run', 20, { forward: 1 }], ['at a sprint', 30, { forward: 1, sprint: true }]]) {
    const o = await B(([f, g]) => window.__blow(f, g), [foe, going])
    ok(`${name}: the finisher turns right round`, o.clip !== '' && Math.abs(o.turned) > 300, `${o.clip} hips ${o.turned.toFixed(0)} degrees, at most ${o.most.toFixed(0)} in a tick`)
    ok(`${name}: no snap of the arms`, o.arms < 45, `${o.arms.toFixed(0)} cm (boots slide ${o.slid.toFixed(0)} cm along the floor)`)
  }
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    // (a tiny window is not always let grow at once)
    for (let i = 0; i < 5; i++) {
      try { await page.setViewportSize({ width, height }); break } catch (e) { if (i === 4) throw e; await new Promise((r) => setTimeout(r, 400)) }
    }
    await B(() => { window.__ready(-4.2, {}); window.__bastions.playOut(0.2, 1 / 60) })
    const strip = await B(() => {
      const H = window.__bastions
      const from = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const to = document.createElement('canvas')
      to.width = 8 * 200
      to.height = 260
      const side = Math.min(from.width, from.height * 200 / 260)
      for (let i = 0; i < 8; i++) {
        const p = H.duelInfo().player
        H.pinCamera([p.x + 2.6, 1.5, p.z - 1.6], [p.x, 1.0, p.z])
        H.frameCost(1, false, H.filmClock())
        to.getContext('2d').drawImage(from, (from.width - side) / 2, (from.height - side * 1.3) / 2, side, side * 1.3, i * 200, 0, 200, 260)
        H.playOut(2 / 60 - 1e-5, 1 / 60)
      }
      H.pinCamera(null)
      return to.toDataURL('image/jpeg', 0.9)
    })
    fs.writeFileSync(path.join(OUT, `spin-${SIZE}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    // the page as it is played, HUD and all
    await page.screenshot({ path: path.join(OUT, `page-${SIZE}.jpg`), type: 'jpeg', quality: 85 })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
