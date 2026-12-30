// A slanted run in the built game (npm run build first): the player of a duel, measured on the bones that are drawn.
// PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/slant-landing/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE fire | water | earth | air,
//   VIEW=WxH (844x390), OUT=<folder> for pictures: a landing from the side, tick by tick, and the page as it is played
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
const side = env.SIDE || 'fire'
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
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 211, height: 98 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const NAMES = ['pelvis', 'ball_l', 'ball_r']
    let bones = null
    const find = () => {
      const p = H().snapshot().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.7) hips = o
      })
      bones = NAMES.map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
    }
    const tick = () => H().playOut(1 / 60 - 1e-5, 1 / 60)
    /** hips and boots over the ground, and the way they go */
    const look = () => {
      const p = H().snapshot().player
      const y = H().groundHere(p.x, p.z).h
      return { x: p.x, z: p.z, yaw: p.yaw, y, at: bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13] - y, e[14]] }) }
    }
    /** runs at `deg` degrees to the way to the foe, full stick */
    window.__run = (deg) => {
      const a = (deg * Math.PI) / 180
      const x = 8 - Math.sin(a) * 8
      H().filmLook(true)
      H().stillFoes(999, true)
      H().duelHeal()
      H().warp(x, -9)
      H().warpFoe(x, 19)
      H().hold({ yaw: 0 })
      H().playOut(0.7, 1 / 60)
      H().hold({ yaw: 0, forward: Math.cos(a), strafe: -Math.sin(a) })
      H().playOut(0.8, 1 / 60)
      find()
    }
    /** a bit over a second of it: how far boots shoot on over the floor after they had come down (cm), how far one that stands moves in a tick (cm), the hips' lowest and highest (cm) */
    window.__measure = (deg) => {
      window.__run(deg)
      let was = look()
      let [skid, way, pace, low, high] = [0, 0, 0, 9, 0]
      const slow = [false, false]
      const N = 66
      for (let i = 0; i < N; i++) {
        tick()
        const now = look()
        const [vx, vz] = [(now.x - was.x) * 60, (now.z - was.z) * 60]
        const v = Math.hypot(vx, vz) || 1
        const turn = Math.atan2(vx, vz) - now.yaw
        way += Math.atan2(Math.sin(turn), Math.cos(turn)) * 57.3 / N
        pace += v / N
        low = Math.min(low, now.at[0][1])
        high = Math.max(high, now.at[0][1])
        for (const s of [0, 1]) {
          const [b, a] = [now.at[s + 1], was.at[s + 1]]
          const on = (((b[0] - a[0]) * vx + (b[2] - a[2]) * vz) / v) * 60
          const ahead = ((b[0] - now.x) * vx + (b[2] - now.z) * vz) / v
          if (b[1] > 0.085) slow[s] = false
          else if (ahead > 0.05 && on < v * 0.6) slow[s] = true
          if (slow[s] && ahead > 0.05 && on > v * 0.6) skid += Math.hypot(b[0] - a[0], b[2] - a[2]) * 100
        }
        was = now
      }
      H().hold({ yaw: 0 })
      return { skid, way, pace, low: low * 100, high: high * 100 }
    }
    /** a landing from the side, tick by tick: the camera goes along */
    window.__strip = (deg, shots, w, h) => {
      window.__run(deg)
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const out = document.createElement('canvas')
      out.width = w * shots
      out.height = h
      // from where the left boot has swung ahead of the hips and comes down
      let was = look()
      for (let i = 0; i < 90; i++) {
        tick()
        const now = look()
        const v = Math.hypot(now.x - was.x, now.z - was.z) || 1
        const ahead = (b) => ((b[0] - now.x) * (now.x - was.x) + (b[2] - now.z) * (now.z - was.z)) / v
        if (i > 20 && ahead(now.at[1]) > 0.45 && now.at[1][1] < was.at[1][1] - 0.004 && now.at[1][1] < 0.19) { was = now; break }
        was = now
      }
      for (let i = 0; i < shots; i++) {
        const p = look()
        const a = (deg * Math.PI) / 180
        H().pinCamera([p.x - Math.cos(a) * 2.5 , p.y + 0.75, p.z + Math.sin(a) * 2.5], [p.x, p.y + 0.72, p.z])
        H().frameCost(1, false, H().filmClock())
        out.getContext('2d').drawImage(c, 0, 0, c.width, c.height, i * w, 0, w, h)
        tick()
      }
      H().pinCamera(null)
      H().hold({ yaw: 0 })
      return out.toDataURL('image/jpeg', 0.92)
    }
  }, { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[side])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((el) => {
    window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } })
  }, side)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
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
  })
  // (Stone's full stick is slower than where the fault begins: it is only seen to be left alone)
  for (const deg of [-60, -45, 0, 45, 60]) {
    const r = await B((d) => window.__measure(d), deg)
    say(`${r.way.toFixed(0)} degrees at ${r.pace.toFixed(1)} m/s: boots come down once`, r.skid < 15, `${r.skid.toFixed(0)} cm over the floor in 1.1 s; hips ${r.low.toFixed(1)} to ${r.high.toFixed(1)} cm high`)
  }
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.setViewportSize({ width: 240, height: 250 })
    fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from((await B(() => window.__strip(45, 9, 240, 250))).split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      window.__run(45)
      H.freezeSim(true)
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r))
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
