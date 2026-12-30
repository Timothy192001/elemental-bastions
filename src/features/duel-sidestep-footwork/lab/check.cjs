// Sidesteps and steps back in the built game (npm run build first): the player of a duel, measured on the bones that are
// drawn. PASS / FAIL, and with OUT a filmstrip of the player's sidestep from in front.
//   node src/features/duel-sidestep-footwork/lab/check.cjs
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
    /** `seconds` of the game: of the ticks in which they go sideways or back at 1.5 m/s or more, the share in which a foot
     *  glides (no more than 2 cm over where it is in standing, faster than 1 m/s), and in which one stands */
    window.__feet = (seconds) => {
      const H = window.__bastions
      const b = bones(H.snapshot().player)
      if (!b) return null
      let [n, glide, stand, last] = [0, 0, 0, null]
      const rows = []
      for (let i = 0; i < seconds * 60; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const now = b.map((x) => { x.updateWorldMatrix(true, false); return [12, 13, 14].map((k) => x.matrixWorld.elements[k]) })
        const up = [0, 1].map((k) => now[k][1] - H.groundHere(now[k][0], now[k][2]).h)
        if (last) {
          const v = [now[2][0] - last[2][0], now[2][2] - last[2][2]].map((x) => x * 60)
          const speed = Math.hypot(...v)
          rows.push({ now, last, up, speed })
        }
        last = now
      }
      for (const r of rows) {
        if (r.speed < 1.5) continue
        for (const k of [0, 1]) {
          const go = Math.hypot(r.now[k][0] - r.last[k][0], r.now[k][2] - r.last[k][2]) * 60
          const up = r.up[k] - window.__ball
          n++
          if (up < 0.025 && go > 1) glide++
          if (up < 0.025 && go < 0.5) stand++
        }
      }
      return { ticks: n / 2, glide: +(glide / (n || 1)).toFixed(3), stand: +(stand / (n || 1)).toFixed(3) }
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
  // round a foe who stands: to the left, to the right, and back from them
  const ways = [['to the right', { strafe: 1 }], ['to the left', { strafe: -1 }], ['back', { forward: -1 }]]
  // (and the same behind a guard, slower)
  for (const [what, hold] of [...ways]) ways.push([`${what}, guard up`, { ...hold, block: true }])
  for (const [what, hold] of ways) {
    const got = await B(([hold]) => {
      const H = window.__bastions
      H.hold({ yaw: 0 })
      H.stillFoes(999, true)
      H.warp(hold.strafe ? hold.strafe * 5 : 0, 9)
      H.warpFoe(0, hold.forward ? 12 : 16)
      H.playOut(0.8, 1 / 60)
      H.hold({ ...hold, yaw: 0 })
      H.playOut(0.5, 1 / 60)
      return window.__feet(hold.forward ? 0.9 : 1.6)
    }, [hold])
    say(`the player ${what}: swinging feet clear the floor`, !!got && got.ticks > 20 && got.glide < (hold.forward ? 0.08 : hold.block ? 0.24 : 0.18), JSON.stringify(got))
  }
  say('the fight is on', (await B(() => window.__bastions.duelInfo().phase)) === 'fight')
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' })
    await B(() => { const H = window.__bastions; H.stillFoes(999, true); H.warp(0, 9); H.warpFoe(0, 16); H.hold({ yaw: 0 }); H.playOut(0.8, 1 / 60); H.hold({ strafe: 1, yaw: 0 }); H.playOut(0.9, 1 / 60) })
    for (let i = 0; i < 8; i++) {
      await B(() => {
        const H = window.__bastions
        H.playOut(1 / 20 - 1e-4, 1 / 60)
        const p = H.snapshot().player
        const [x, z] = [Math.sin(p.yaw), Math.cos(p.yaw)]
        H.pinCamera([p.x + x * 2.1, 0.45, p.z + z * 2.1], [p.x, 0.55, p.z])
        H.frameCost(1, false, H.filmClock())
      })
      await page.screenshot({ path: path.join(env.OUT, `${name}-${i}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
