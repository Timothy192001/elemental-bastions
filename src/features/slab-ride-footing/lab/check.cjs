// Stone's slab ride in the built game (`npm run build` first), measured on the bones and on the slab that are drawn: a Duel, three
// rides (straight on, steered from side to side, with a hop). PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/slab-ride-footing/lab/check.cjs
// env: ROOT=<folder> (dist; a build from before shows what it was), SIZE=844x390 (or 390x844), FOE=fire, ROWS=1 every tick,
//   OUT=<folder> for pictures: each ride from the side, and the page as the player sees it
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { ROOT = 'dist', SIZE = '844x390', FOE = 'fire', ROWS, OUT } = process.env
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
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
const cm = (m) => `${(m * 100).toFixed(0)} cm`

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how what is drawn is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const NAMES = ['pelvis', 'Head', 'foot_l', 'ball_l', 'foot_r', 'ball_r']
    let bones = null
    let board = null
    window.__find = () => {
      const p = window.__bastions.duelInfo().player
      bones = board = null
      for (const s of scenes) s.traverse((o) => {
        if (o.isInstancedMesh && o.geometry.attributes.iStone && o.instanceMatrix.count === 4) {
          // the board of the ride is 1.5 by 2.1 m, its top at 0
          o.geometry.computeBoundingBox()
          const b = o.geometry.boundingBox
          if (b.min.y < -0.2 && b.max.y < 0.4 && Math.abs(b.max.z - b.min.z - 2.12) < 0.25) board = o
        }
        if (bones || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.7) bones = NAMES.map((n) => (n === 'pelvis' ? o : o.getObjectByName(n)))
      })
      return !!bones && !!board
    }
    window.__see = () => {
      const at = {}
      bones.forEach((b, i) => { b.updateWorldMatrix(true, false); at[NAMES[i]] = [...b.matrixWorld.elements].slice(12, 15) })
      const m = board.instanceMatrix.array
      const ride = window.__bastions.trial2Info().things.find((t) => t.kind === 'ride' && t.phase !== 'end')
      // the top of the slab as it is drawn, under a place
      const top = (x, z) => m[13] - (m[4] * (x - m[12]) + m[6] * (z - m[14])) / m[5]
      const slab = ride && board.count > 0 ? Object.fromEntries(['foot_l', 'ball_l', 'foot_r', 'ball_r'].map((n) => [n, top(at[n][0], at[n][2])])) : null
      const { clip, y } = window.__bastions.trial2Info().me
      return { at, slab, clip, y, mid: slab && [m[12], m[13], m[14]] }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((foe) => void window.__bastions.startMode('earth', { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), FOE)
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    window.__tick = () => H.playOut(1 / 60 - 1e-5, 1 / 60)[0].me
    // (past the middle of the court, which is solid on some builds, and past the foe)
    window.__set = () => {
      H.hold({ yaw: 0 })
      H.duelHeal()
      H.stillFoes(600, true)
      H.warp(9, -12)
      H.warpFoe(-9, 12)
      H.playOut(1.5, 1 / 60)
      return window.__find()
    }
    window.__steer = (how, i) => {
      // (the camera of a Duel keeps to the foe: a turn is steered with the stick)
      H.hold(how === 'steered' && i > 30 ? { forward: Math.cos((i - 30) / 9), strafe: Math.sin((i - 30) / 9) } : { forward: 1 })
      if (how === 'hop' && i === 46) H.act('jump')
    }
  })
  const rides = {}
  for (const how of ['straight', 'steered', 'hop']) {
    rides[how] = await B((how) => {
      if (!window.__set()) return null
      // how high each joint is over the floor in standing
      const rest = window.__see().at
      for (const p of Object.values(rest)) p[1] -= window.__bastions.groundHere(p[0], p[2]).h
      window.__bastions.trial2Force('me', 'stone-ride', true)
      const rows = []
      for (let i = 0; i < 170; i++) {
        window.__steer(how, i)
        const me = window.__tick()
        rows.push({ me, ...window.__see() })
      }
      return { rest, rows }
    }, how)
    if (!rides[how]) { say(`${how}: the fighter and the slab are found`, false); continue }
    const { rest, rows } = rides[how]
    // riding: from when the slab is up until the leap off it begins
    const on = rows.filter((r) => r.slab && /Surf|Lean/i.test(r.me))
    const deep = on.flatMap((r) => ['ball_l', 'ball_r', 'foot_l', 'foot_r'].map((n) => r.slab[n] + rest[n][1] - r.at[n][1]))
    const mean = deep.reduce((a, b) => a + b, 0) / deep.length
    // (a tick's change of a tick's change: what is not smooth jumps out)
    const jolt = (n, a = 2, b = rows.length) => { let m = 0; let at = 0; for (let i = a; i < b; i++) { const j = Math.abs(rows[i].at[n][1] - 2 * rows[i - 1].at[n][1] + rows[i - 2].at[n][1]); if (j > m) [m, at] = [j, i] } return [m, at] }
    say(`${how}: the boots stand on the slab`, on.length > 25 && Math.abs(mean) < 0.03 && Math.max(...deep) < 0.06 && Math.min(...deep) > -0.08, `${on.length} ticks; in the stone ${cm(mean)}, at most ${cm(Math.max(...deep))}; over it at most ${cm(-Math.min(...deep))}`)
    if (how === 'hop') say('hop: the slab hopped', Math.max(...on.map((r) => r.y)) > 0.8, `${Math.max(...on.map((r) => r.y)).toFixed(2)} m`)
    // a boot keeps its place on the slab
    const spot = (r, n) => [r.at[n][0] - r.mid[0], r.at[n][2] - r.mid[2]]
    let slid = 0
    for (let i = 6; i < on.length; i++) for (const n of ['ball_l', 'ball_r']) { const [a, b] = [spot(on[i], n), spot(on[i - 1], n)]; slid = Math.max(slid, Math.hypot(a[0] - b[0], a[1] - b[1])) }
    say(`${how}: and stay where they are on it`, slid < 0.06, `at most ${cm(slid)} in a tick`)
    // (the ride and the leap off it, up to where the rules bring the fighter down: the landing is another matter)
    const to = rows.findLastIndex((r) => r.slab && r.y >= 0.399)
    const [h, hi] = jolt('pelvis', 2, to)
    const [f, fi] = ['ball_l', 'ball_r'].map((n) => jolt(n, 2, to)).sort((a, b) => b[0] - a[0])[0]
    say(`${how}: nothing jumps`, h < 0.12 && f < 0.17, '')
    console.log(`     ${how}: hips ${cm(Math.min(...on.map((r) => r.at.pelvis[1] - r.mid[1])))} to ${cm(Math.max(...on.map((r) => r.at.pelvis[1] - r.mid[1])))} over the slab; hardest jolt, hips ${cm(h)} (tick ${hi}, ${rows[hi].me}), boots ${cm(f)} (tick ${fi}, ${rows[fi].me})`)
    if (ROWS) rows.forEach((r, i) => i % 2 || console.log(i, r.me, 'y', r.y, 'slab', r.mid?.[1].toFixed(2), 'hips', r.at.pelvis[1].toFixed(2), 'balls', r.at.ball_l[1].toFixed(2), r.at.ball_r[1].toFixed(2), 'deep', r.slab ? ['ball_l', 'ball_r'].map((n) => (r.slab[n] + rest[n][1] - r.at[n][1]).toFixed(2)).join(' ') : ''))
  }
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(600)
    // (in the page's own frames: the camera of a fight goes by them)
    await B(async () => {
      const H = window.__bastions
      const frame = () => new Promise((r) => requestAnimationFrame(r))
      window.__set()
      H.filmLook(false)
      for (let i = 0; i < 6; i++) await frame()
      H.trial2Force('me', 'stone-ride', true)
      for (let i = 0; i < 400 && H.trial2Info().me.frame < 44; i++) { H.hold({ forward: 1 }); await frame() }
      H.freezeSim(true)
      await frame()
    })
    await page.screenshot({ path: path.join(OUT, `page-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
    await B(() => { window.__bastions.freezeSim(false); window.__bastions.filmLook(true) })
    await page.setViewportSize({ width: 300, height: 360 })
    await page.waitForTimeout(600)
    for (const how of ['straight', 'steered', 'hop']) {
      const url = await B((how) => {
        const H = window.__bastions
        window.__set()
        H.trial2Force('me', 'stone-ride', true)
        const out = document.createElement('canvas')
        const [w, h, shots] = [300, 360, 14]
        out.width = (w * shots) / 2
        out.height = h * 2
        for (let i = 0, k = 0; k < shots; i++) {
          window.__steer(how, i)
          window.__tick()
          if (i < 14 || (i - 14) % 8) continue
          const p = window.__see().at.pelvis
          H.pinCamera([p[0] + 3.2, 1.7, p[2] + 0.6], [p[0], 1.15, p[2]])
          H.frameCost(1, false, H.filmClock())
          const c = document.getElementById('view')
          out.getContext('2d').drawImage(c, 0, 0, c.width, c.height, (k % (shots / 2)) * w, Math.floor(k / (shots / 2)) * h, w, h)
          k++
        }
        H.pinCamera(null)
        return out.toDataURL('image/jpeg', 0.92)
      }, how)
      fs.writeFileSync(path.join(OUT, `${how}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', (e.stack ?? e.message).slice(0, 700)); process.exit(1) })
