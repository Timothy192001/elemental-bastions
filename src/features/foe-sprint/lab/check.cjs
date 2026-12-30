// An opponent's run in the built game (npm run build first), measured on the bones that are drawn: a duel, the bot left to
// itself, put 12 m away from a player who stands (past 22 m from the camera the game itself poses bodies less often). Only what they run straight ahead counts, wherever they are going. PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/foe-sprint/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE of the opponent: water | fire |
//   earth | air, VIEW=WxH (844x390), OUT=<folder> for pictures: a stride from the side, and the page as the player sees it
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
const side = env.SIDE || 'water'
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
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const H = () => window.__bastions
    const NAMES = ['pelvis', 'ball_l', 'ball_r', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r']
    let bones = null
    const find = () => {
      const p = H().duelInfo().foe
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.7) hips = o
      })
      bones = hips && NAMES.map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
      return !!bones
    }
    let last = 0
    const tick = () => { last = H().playOut(1 / 60 - 1e-5, 1 / 60)[0].foe }
    const look = () => {
      const p = H().duelInfo().foe
      const y = H().groundHere(p.x, p.z).h
      return { x: p.x, z: p.z, y, at: bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13] - y, e[14]] }) }
    }
    /** the same luck for every build */
    const seed = (n) => { let a = n; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
    /** the opponent 12 m away and on their feet, the player standing */
    const set = (n) => {
      seed(n)
      H().filmLook(true)
      H().duelHeal()
      H().hold({ yaw: 0 })
      H().warp(8, -6)
      H().warpFoe(8, 6)
      H().stillFoes(0.4, true)
      H().playOut(0.4, 1 / 60)
      return find()
    }
    /** ticks of a run straight ahead: how far boots shoot on over the floor after they had come down, the share with
     *  both boots off it, how high a knee comes, the hardest jolt of the hips */
    window.__measure = (runs) => {
      const r = { ticks: 0, way: 0, skid: 0, air: 0, knee: 0, jolt: 0, fastest: 0 }
      for (let n = 0; n < runs; n++) {
        if (!set(n + 1)) continue
        let was = look()
        const slow = [false, false]
        let [fell, on] = [null, 0]
        for (let i = 0; i < 100; i++) {
          tick()
          const now = look()
          const [vx, vz] = [(now.x - was.x) * 60, (now.z - was.z) * 60]
          const v = Math.hypot(vx, vz)
          // (which way the hips face: ahead is square to the line from the right one to the left)
          const [l, q] = [now.at[3], now.at[5]]
          const [tx, tz] = [q[2] - l[2], l[0] - q[0]]
          const straight = v > 4.6 && v < 12 && (vx * tx + vz * tz) / v / Math.hypot(tx, tz) > 0.9 && /^loco/.test(last)
          on = straight ? on + 1 : 0
          const drop = now.at[0][1] - was.at[0][1]
          if (on > 12) {
            r.ticks++
            r.way += v / 60
            r.fastest = Math.max(r.fastest, v)
            if (Math.min(now.at[1][1], now.at[2][1]) > 0.045) r.air++
            for (const k of [3, 5]) {
              const [h, c] = [now.at[k], now.at[k + 1]]
              r.knee = Math.max(r.knee, Math.atan2(((c[0] - h[0]) * vx + (c[2] - h[2]) * vz) / v, h[1] - c[1]) * 57.3)
            }
            if (fell !== null) r.jolt = Math.max(r.jolt, Math.abs(drop - fell) * 100)
            for (const s of [0, 1]) {
              const [b, a] = [now.at[s + 1], was.at[s + 1]]
              const go = (((b[0] - a[0]) * vx + (b[2] - a[2]) * vz) / v) * 60
              const ahead = ((b[0] - now.x) * vx + (b[2] - now.z) * vz) / v
              if (b[1] > 0.085) slow[s] = false
              else if (ahead > 0.05 && go < v * 0.6) slow[s] = true
              if (slow[s] && ahead > 0.05 && go > v * 0.6) r.skid += go / 60 * 100
            }
          }
          fell = drop
          was = now
        }
      }
      return r
    }
    const canvas = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    /** the run from the side, every `every` ticks, from the same moment of a stride on: the camera goes along */
    window.__strip = (shots, every, w, h) => {
      const out = document.createElement('canvas')
      out.width = w * shots
      out.height = h
      let c = null
      const film = (p) => {
        const [l, q] = [p.at[3], p.at[5]]
        const d = Math.hypot(l[0] - q[0], l[2] - q[2])
        // (from the side they run past, the same side for the whole strip)
        c ??= [(q[0] - l[0]) / d, (q[2] - l[2]) / d]
        H().pinCamera([p.x + c[0] * 2.7, p.y + 0.9, p.z + c[1] * 2.7], [p.x, p.y + 0.82, p.z])
      }
      const said = []
      for (let n = 1; n < 12 && !said.length; n++) {
        set(n)
        let on = 0
        for (let i = 0; i < 90; i++) {
          c = null
          film(look())
          tick()
          on = /^loco Sprint/.test(last) ? on + 1 : 0
          if (on < 22 || Math.abs(+last.split(' ')[2] - 0.17) > 0.018) continue
          for (let k = 0; k < shots; k++) {
            film(look())
            H().frameCost(1, false, H().filmClock())
            out.getContext('2d').drawImage(canvas(), 0, 0, canvas().width, canvas().height, k * w, 0, w, h)
            said.push(last)
            for (let j = 0; j < every; j++) tick()
          }
          break
        }
      }
      H().pinCamera(null)
      return { url: out.toDataURL('image/jpeg', 0.92), said }
    }
    window.__page = (n, wait) => { set(n); for (let i = 0; i < wait; i++) tick(); return last }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((foe) => {
    window.__bastions.startMode(foe === 'fire' ? 'water' : 'fire', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } })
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
  // (at the real size: a body that is small on the screen is the crowd's, posed with less care)
  await B(() => { window.__bastions.filmLook(true) }) // (nothing is drawn meanwhile)
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(300)
  const r = await B((n) => window.__measure(n), +(env.RUNS || 5))
  const air = r.air / Math.max(1, r.ticks)
  say('the opponent ran', r.ticks > 60, `${r.ticks} ticks, ${r.way.toFixed(0)} m, up to ${r.fastest.toFixed(1)} m/s`)
  say('boots come down once', r.skid / r.way < 1.5, `${r.skid.toFixed(0)} cm over the floor, ${(r.skid / r.way).toFixed(1)} a metre run`)
  say('in the air between steps', air > 0.4, `${(air * 100).toFixed(0)}% of the time`)
  say('knees are driven', r.knee > 86, `up to ${r.knee.toFixed(0)} degrees`)
  console.log(`     ${name}: hardest jolt of the hips ${r.jolt.toFixed(1)} cm`)
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.setViewportSize({ width: 240, height: 250 })
    const s = await B(() => window.__strip(9, 2, 240, 250))
    console.log('    ', s.said.join(' | '))
    fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from(s.url.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    console.log('    ', await B(async ([n, w]) => {
      const H = window.__bastions
      const l = window.__page(n, w)
      H.freezeSim(true)
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r))
      H.frameCost(1, false, H.filmClock())
      return l
    }, [+(env.RUN || 2), +(env.WAIT || 40)]))
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
