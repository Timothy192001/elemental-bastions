// The step in to a blow in the built game (npm run build first): the player of a duel, 2 m from a foe who stands, measured on
// the bones that are drawn. PASS / FAIL, and with OUT a filmstrip of that blow from the side.
//   node src/features/strike-step-in/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE earth | water | fire | air,
//   VIEW=WxH (844x390), OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const side = env.SIDE || 'earth'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${side}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the balls of the feet and the hips of whoever stands at `at` */
    const bones = (at) => {
      let got = null
      for (const s of scenes) s.traverse((o) => {
        if (got || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - at.x, e[14] - at.z) < 0.7) got = [o.getObjectByName('ball_l'), o.getObjectByName('ball_r'), o]
      })
      return got
    }
    window.__rest = () => {
      const H = window.__bastions
      return Math.min(...bones(H.snapshot().player).slice(0, 2).map(({ matrixWorld: { elements: e } }) => e[13] - H.groundHere(e[12], e[14]).h))
    }
    /** the player's first blow from where they stand, half a second of it: centimetres both boots slide along the floor (no
     *  more than 2.5 cm over where it is in standing, faster than 1 m/s) on the way in (the body faster than 2.2 m/s) and
     *  altogether, how far and how fast the body goes in, the hips */
    window.__blow = () => {
      const H = window.__bastions
      const b = bones(H.snapshot().player)
      if (!b) return null
      let last = null
      let [slid, all] = [0, 0]
      let [most, low, from, struck] = [0, 9, null, false]
      for (let i = 0; i < 32; i++) {
        if (i === 1) H.hold({ yaw: 0, attack: true })
        if (i === 4) H.hold({ yaw: 0 })
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        if (H.punchInfo().step >= 0) struck = true
        const now = b.map((x) => { x.updateWorldMatrix(true, false); return [12, 13, 14].map((k) => x.matrixWorld.elements[k]) })
        from ??= now[2]
        low = Math.min(low, now[2][1] - H.groundHere(now[2][0], now[2][2]).h)
        if (last) {
          const v = Math.hypot(now[2][0] - last[2][0], now[2][2] - last[2][2]) * 60
          most = Math.max(most, v)
          for (const k of [0, 1]) {
            const go = Math.hypot(now[k][0] - last[k][0], now[k][2] - last[k][2])
            if (go * 60 > 1 && now[k][1] - H.groundHere(now[k][0], now[k][2]).h - window.__ball < 0.025) {
              all += go
              if (v > 2.2) slid += go
            }
          }
        }
        last = now
      }
      return { struck, slid: Math.round(slid * 100), all: Math.round(all * 100), way: +Math.hypot(last[2][0] - from[0], last[2][2] - from[2]).toFixed(2), most: +most.toFixed(1), low: +low.toFixed(2) }
    }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((el) => {
    window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } })
  }, side)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  // (the match begins with frames that are drawn; from there on time goes only when it is told to)
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    H.freezeSim(true)
    for (let i = 0; i < 80; i++) {
      const d = H.duelInfo()
      if (H.snapshot().state === 'play' && !H.flow().countdown && d.phase === 'fight' && !d.standoff) break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(false)
    H.filmLook(true)
  })
  // how high the ball of a foot is while its fighter stands
  await B(() => { const H = window.__bastions; H.stillFoes(999, true); H.warp(0, 9); H.warpFoe(0, 16); H.hold({ yaw: 0 }); H.playOut(1, 1 / 60); window.__ball = window.__rest() })
  const ready = async () => {
    // (some features go by the frames that are drawn: without a few of them no second blow comes)
    await B(async () => { const H = window.__bastions; H.hold({ yaw: 0 }); H.filmLook(false); for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r)); H.filmLook(true) })
    await B(() => { const H = window.__bastions; H.stillFoes(999, true); H.healFoes(); H.warp(0, 9); H.warpFoe(0, 11); H.hold({ yaw: 0 }); H.playOut(1.2, 1 / 60) })
  }
  await ready()
  const got = await B(() => window.__blow())
  say('a blow is struck, and carries them in', !!got && got.struck && got.way > 0.8, JSON.stringify(got))
  say('both boots step in, neither slides', !!got && got.slid < 30, `${got?.slid} cm`)
  say('the fight is on', (await B(() => window.__bastions.duelInfo().phase)) === 'fight')
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' })
    await ready()
    await B(() => { const H = window.__bastions; H.hold({ yaw: 0, attack: true }); H.playOut(1 / 60 - 1e-4, 1 / 60) })
    for (let i = 0; i < 8; i++) {
      await B((i) => {
        const H = window.__bastions
        if (i) H.playOut(1 / 30 - 1e-4, 1 / 60)
        if (i === 1) H.hold({ yaw: 0 })
        const y = H.groundHere(0, 9.8).h
        H.pinCamera([3.4, y + 0.7, 9.8], [0, y + 0.75, 9.8])
        H.frameCost(1, false, H.filmClock())
      }, i)
      await page.screenshot({ path: path.join(env.OUT, `${name}-${i}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
