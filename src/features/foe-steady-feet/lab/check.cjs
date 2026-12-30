// An opponent in the built game (npm run build first) while the player walks round them, slowly and fast, and while they stand:
// how often the opponent's legs change what they do, and how hard their knees jerk, on the bones that are drawn. PASS / FAIL,
// about a minute, most of it the game loading.
//   node src/features/foe-steady-feet/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIDE of the opponent: water | fire |
//   earth | air, VIEW=WxH (844x390), OUT=<folder> for pictures: twelve frames in a row from the side, and the page as it is played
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
    const NAMES = ['pelvis', 'Head', 'ball_l', 'ball_r', 'calf_l', 'calf_r']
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
    let last = ''
    const tick = () => { last = H().playOut(1 / 60 - 1e-5, 1 / 60)[0].foe }
    /** the same luck for every build */
    const seed = (n) => { let a = n; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
    const set = (n) => {
      seed(n)
      H().filmLook(true)
      H().duelHeal()
      H().hold({ yaw: 0 })
      H().warp(8, -6)
      H().warpFoe(8, 6)
      H().stillFoes(0.4, true)
      H().playOut(0.4, 1 / 60)
      // (their skeleton is looked for where they stand, before they are put near)
      const found = find()
      H().warpFoe(8, -3)
      return found
    }
    /** a tick of walking round them, `way` of a full stick */
    const round = (way, T) => {
      const d = H().duelInfo()
      if (T % 30 === 0) H().duelHeal()
      H().hold({ strafe: way, yaw: Math.atan2(d.foe.x - d.player.x, d.foe.z - d.player.z) })
      tick()
    }
    const joints = () => bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13], e[14]] })
    const FOOT = /^(idle|loco|start|stop)/
    window.__measure = (runs) => {
      const r = { seconds: 0, changes: 0, jolts: [], hard: 0 }
      for (const way of [1, 0.4, 0]) for (let n = 1; n <= runs; n++) {
        if (!set(n)) continue
        let [was, step, before, on] = [null, null, '', 0]
        for (let T = 0; T < 360; T++) {
          round(way, T)
          const now = joints()
          const state = last.split(' ')[0]
          // (what follows a blow is the blow's. How often the nudges come is luck: under a minute on foot says little)
          on = FOOT.test(state) ? on + 1 : 0
          const go = was && now.map((b, i) => b.map((x, k) => x - was[i][k]))
          if (step && on > 12) {
            r.seconds += 1 / 60
            if (state !== before) r.changes++
            for (const i of [4, 5]) {
              const j = Math.hypot(...go[i].map((x, k) => x - step[i][k])) * 100
              r.jolts.push(j)
              if (j > 25) r.hard++
            }
          }
          ;[was, step, before] = [now, go, state]
        }
      }
      r.jolts.sort((a, b) => a - b)
      return { ...r, jolts: 0, most: r.jolts[Math.floor(r.jolts.length * 0.99)] ?? NaN }
    }
    const canvas = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    /** Filmed from the side while the player walks round them, until a knee jerks by over 25 cm: that frame, the three before
     *  it and the eight after. If none does, the last twelve in which they were on foot. */
    window.__strip = (w, h, most) => {
      const film = Array.from({ length: 12 }, () => Object.assign(document.createElement('canvas'), { width: w, height: h }))
      const out = Object.assign(document.createElement('canvas'), { width: w * 12, height: h })
      let [at, drawn, left, hard, good] = [0, 0, -1, 0, false]
      const keep = () => { for (let k = 0; k < 12; k++) out.getContext('2d').drawImage(film[(at + k) % 12], k * w, 0) }
      for (let n = 1; n <= 6 && left !== 0 && drawn < most; n++) {
        if (!set(n)) continue
        let [was, step, on, row] = [null, null, 0, 0]
        left = -1
        for (let T = 0; T < 300 && left !== 0 && drawn < most; T++) {
          round(1, T)
          const now = joints()
          const go = was && now.map((b, i) => b.map((x, k) => x - was[i][k]))
          on = FOOT.test(last) ? on + 1 : 0
          const j = step && on > 12 ? Math.max(...[4, 5].map((i) => Math.hypot(...go[i].map((x, k) => x - step[i][k])))) * 100 : 0
          ;[was, step] = [now, go]
          if (on < 8) { row = 0; left = -1; continue }
          const { foe: p, player: q } = H().duelInfo()
          const y = H().groundHere(p.x, p.z).h
          const d = Math.hypot(q.x - p.x, q.z - p.z)
          H().pinCamera([p.x - ((q.z - p.z) / d) * 2.7, y + 1, p.z + ((q.x - p.x) / d) * 2.7], [p.x, y + 0.85, p.z])
          H().frameCost(1, false, H().filmClock())
          film[at].getContext('2d').drawImage(canvas(), 0, 0, canvas().width, canvas().height, 0, 0, w, h)
          at = (at + 1) % 12
          drawn++
          row++
          if (left > 0) left--
          else if (j > 25 && row > 4) [left, hard] = [8, j]
          if (left === 0 || (left < 0 && row >= 12)) { keep(); good = left === 0 }
        }
      }
      H().pinCamera(null)
      return { url: out.toDataURL('image/jpeg', 0.92), said: good ? `a knee jerks by ${hard.toFixed(0)} cm in the fourth` : `no knee jerks in ${drawn} frames` }
    }
    window.__page = (n, wait) => { set(n); for (let T = 0; T < wait; T++) round(1, T); return last }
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
  const r = await B((n) => window.__measure(n), +(env.RUNS || 6))
  say('the opponent was on foot', r.seconds > 20, `${r.seconds.toFixed(0)} s`)
  say('their legs do not change their mind all the time', r.changes / r.seconds < 5, `${(r.changes / r.seconds).toFixed(1)} times a second`)
  say('their knees do not jerk', r.most < 22, `99 of 100 frames under ${r.most.toFixed(0)} cm, ${r.hard} over 25 cm`)
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.setViewportSize({ width: 200, height: 260 })
    const s = await B(() => window.__strip(200, 260, 400))
    console.log('    ', s.said)
    fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from(s.url.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    console.log('    ', await B(async ([n, w]) => {
      const H = window.__bastions
      const l = window.__page(n, w)
      H.freezeSim(true)
      for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r))
      H.frameCost(1, false, H.filmClock())
      return l
    }, [+(env.RUN || 1), +(env.FROM || 40)]))
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
