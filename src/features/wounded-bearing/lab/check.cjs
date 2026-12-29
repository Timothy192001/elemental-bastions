// Wounds on the drawn bodies in the built game (`npm run build` first): PASS / FAIL, about a minute and a half, most of it
// the game loading. Measures the bones of you and of the foe in a duel, well and nearly beaten, standing and in a sprint.
//   node src/features/wounded-bearing/lab/check.cjs
// env: OWN=fire FOE=earth, SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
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
const cm = (m) => `${(m * 100).toFixed(1)} cm`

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
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const NAMES = ['pelvis', 'spine_02', 'Head', 'hand_l', 'hand_r', 'ball_l', 'ball_r', 'calf_l', 'calf_r', 'thigh_l', 'thigh_r']
    /** the joints of whoever stands at (x, z), in the world */
    window.__joints = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      if (!hips) return null
      const out = {}
      for (const n of NAMES) {
        const b = n === 'pelvis' ? hips : hips.getObjectByName(n)
        b.updateWorldMatrix(true, false)
        out[n] = [...b.matrixWorld.elements].slice(12, 15)
      }
      return out
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.stillFoes(600, true)
    // features look at health in the game's own frames, so some have to go by
    window.__frames = async (n = 4, ms = 500) => {
      const t = performance.now()
      for (let i = 0; i < n || performance.now() - t < ms; i++) await new Promise((r) => requestAnimationFrame(r))
    }
    window.__set = async (mine, foes, moving) => {
      H.stillFoes(600, true)
      H.hold({})
      H.duelHeal()
      H.warp(6, -6)
      H.warpFoe(6, -1)
      H.playOut(0.2, 1 / 60)
      const d = H.duelInfo()
      // (a few blows of stone, which neither burn nor freeze; many small ones would break the foe's Balance)
      for (let i = 0; foes < 1 && i < 9; i++) {
        const over = H.duelInfo().foe.hp - d.foe.maxHp * foes
        if (over < 2) break
        H.labStrike(d.foe.id, 'earth', false, over * 0.45)
        H.playOut(0.1, 1 / 30)
      }
      // (a live opponent, not the practice dummy: that one is moved no further once it is down from a blow that threw it
      // up, and its body goes on landing for good)
      if (foes < 1) H.playOut(1, 1 / 60)
      // (health comes back by itself, so the player's is set last)
      H.setHealth(mine)
      await window.__frames()
      if (moving) H.warpFoe(6, 18)
      H.hold(moving ?? {})
      H.playOut(moving ? 1 : 2, 1 / 60)
    }
    /** joints of both, over `s` seconds */
    window.__watch = (s) => {
      const me = []
      const foe = []
      for (let t = 0; t < s; t += 1 / 60) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const d = H.duelInfo()
        me.push(window.__joints(d.player.x, d.player.z))
        foe.push(window.__joints(d.foe.x, d.foe.z))
      }
      return { me, foe, d: H.duelInfo() }
    }
  })
  const mean = (rows, f) => rows.reduce((a, r) => a + f(r), 0) / rows.length
  const head = (j) => j.Head[1] - Math.min(j.ball_l[1], j.ball_r[1])
  const rib = (j) => Math.min(...['hand_l', 'hand_r'].map((h) => Math.hypot(...j[h].map((v, i) => v - j.spine_02[i]))))
  /** how far the boot that stands moves over the ground, tick by tick (a fighter who was shoved takes a step with the other) */
  const slid = (rows) => { let far = 0; for (let i = 1; i < rows.length; i++) far += Math.min(...['ball_l', 'ball_r'].map((b) => Math.hypot(rows[i][b][0] - rows[i - 1][b][0], rows[i][b][2] - rows[i - 1][b][2]))); return far }

  const look = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await B(() => window.__frames(3, 0))
    const url = await B(() => {
      const H = window.__bastions
      const { player: p, foe: f } = H.duelInfo()
      const a = Math.atan2(f.x - p.x, f.z - p.z)
      const wide = innerWidth > innerHeight
      const far = wide ? 2.5 : 3.1
      const at = (o, turn) => { H.pinCamera([o.x + far * Math.sin(turn), 1.35, o.z + far * Math.cos(turn)], [o.x, 1.0, o.z]); H.frameCost(1, false, H.filmClock()); return [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0].toDataURL('image/jpeg', 0.92) }
      const out = [at(p, a + 0.55), at(f, a + Math.PI - 0.55)]
      H.pinCamera(null)
      return out
    })
    url.forEach((u, i) => fs.writeFileSync(path.join(OUT, `${name}-${i ? 'foe' : 'you'}-${SIZE}.jpg`), Buffer.from(u.split(',')[1], 'base64')))
    // the page as it is played, HUD and all
    await page.screenshot({ path: path.join(OUT, `${name}-page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
    await page.setViewportSize({ width: 96, height: 96 })
  }

  await B(() => window.__set(1, 1))
  const well = await B(() => window.__watch(1.5))
  await look('well')
  await B(() => window.__set(0.13, 0.1))
  const hurt = await B(() => window.__watch(1.5))
  await look('hurt')
  ok('both bodies are found', !!well.me[0] && !!well.foe[0] && !!hurt.me[0] && !!hurt.foe[0], `foe at ${hurt.d.foe.hp} of ${hurt.d.foe.maxHp}`)
  for (const who of ['me', 'foe']) {
    const [h0, h1] = [mean(well[who], head), mean(hurt[who], head)]
    ok(`${who}: nearly beaten, they stand lower`, h0 - h1 > 0.05 && h0 - h1 < 0.3, `head ${cm(h0)} -> ${cm(h1)}`)
    const [r0, r1] = [mean(well[who], rib), mean(hurt[who], rib)]
    ok(`${who}: a hand is on the ribs`, r1 < 0.33 && r1 < r0 + 0.02, `nearest hand to the ribs ${cm(r0)} -> ${cm(r1)}`)
    const far = slid(hurt[who])
    ok(`${who}: the boot that stands stays where it is`, far < 0.03, `${cm(far)} in 1.5 s`)
  }
  // a sprint is the same sprint
  const drive = (rows) => ({ knee: Math.max(...rows.map((j) => Math.max(j.calf_l[1] - j.thigh_l[1], j.calf_r[1] - j.thigh_r[1]))), swing: Math.max(...rows.map((j) => Math.abs(j.hand_l[2] - j.hand_r[2]))), head: mean(rows, head) })
  const runs = []
  for (const hp of [1, 0.13, 1, 0.13]) {
    await B((hp) => window.__set(hp, 1, { forward: 1, sprint: true }), hp)
    runs.push(drive((await B(() => window.__watch(1.3))).me))
  }
  // (a stride is never sampled twice alike: what two sprints in good health differ by is allowed on top)
  const [w0, h0, w1, h1] = runs
  const same = (f, by) => Math.abs((f(w0) + f(w1)) / 2 - (f(h0) + f(h1)) / 2) < by + Math.abs(f(w0) - f(w1))
  ok('a sprint keeps its knees and arms', same((r) => r.knee, 0.02) && same((r) => r.swing, 0.05) && same((r) => r.head, 0.02),
    `knee over hip well ${cm(w0.knee)}, ${cm(w1.knee)}, hurt ${cm(h0.knee)}, ${cm(h1.knee)}; hands apart well ${cm(w0.swing)}, ${cm(w1.swing)}, hurt ${cm(h0.swing)}, ${cm(h1.swing)}`)
  // and healed they stand up again
  await B(() => window.__set(1, 1))
  await B(async () => { await window.__frames(); window.__bastions.playOut(2, 1 / 60) })
  const again = await B(() => window.__watch(0.5))
  ok('healed, they stand up again', Math.abs(mean(again.me, head) - mean(well.me, head)) < 0.03, cm(mean(again.me, head)))
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
