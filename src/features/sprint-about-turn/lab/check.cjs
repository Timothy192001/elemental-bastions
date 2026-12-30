// About-turns at a full sprint on the drawn bones of a duel in the built game (`npm run build` first): PASS / FAIL, about a
// minute, most of it the game loading.
//   node src/features/sprint-about-turn/lab/check.cjs
// env: OWN=fire FOE=air, OUT=<folder> for a film strip and the page as it is played, SIZE=844x390 (or 390x844), ROOT=dist
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'air', SIZE = '844x390', OUT, ROOT = 'dist' } = process.env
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
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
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
      for (const n of ['pelvis', 'neck_01', 'ball_l', 'ball_r']) {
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
    /** a sprint up the court for `wait` s, then the stick the other way */
    window.__off = (wait) => {
      H.stillFoes(600, true)
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      H.duelHeal()
      H.warp(5, -9)
      H.warpFoe(-6, 25)
      H.playOut(1.2, 1 / 60)
      H.hold({ forward: 1, sprint: true, yaw: 0 })
      H.playOut(wait, 1 / 60)
      H.hold({ forward: -1, sprint: true, yaw: 0 })
    }
  })

  // the drawn boots, over turns that begin in different places of the stride
  const all = await B(() => [1.3, 1.36, 1.42, 1.48, 1.54, 1.6].map((wait) => {
    const H = window.__bastions
    window.__off(wait)
    const rows = []
    for (let i = 0; i < 36; i++) {
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      const { player: p } = H.duelInfo()
      rows.push({ z: p.z, ...window.__joints(p.x, p.z) })
    }
    H.hold({})
    return rows
  }))
  let least = 99
  let most = 0
  let lean = 9
  for (const rows of all) {
    const pace = (i, b) => Math.hypot(rows[i][b][0] - rows[i - 1][b][0], rows[i][b][2] - rows[i - 1][b][2]) * 60
    // the longest that one boot stands (less than 1 cm a frame) while they brake, turn and push off
    let best = 0
    for (const b of ['ball_l', 'ball_r']) for (let i = 1, n = 0; i < 20; i++) best = Math.max(best, (n = pace(i, b) < 0.5 ? n + 1 : 0))
    least = Math.min(least, best)
    for (let i = 1; i < rows.length; i++) if (i < 20) most = Math.max(most, Math.abs(rows[i].pelvis[1] - rows[i - 1].pelvis[1]))
    const r = rows[8]
    lean = Math.min(lean, Math.atan2(r.pelvis[2] - r.neck_01[2], r.neck_01[1] - r.pelvis[1]))
  }
  ok('one boot stands still through the turn', least >= 7, `${least} frames of 60 a second at the least, in ${all.length} turns`)
  ok('they lean against the way they came', lean > 0.3, `${(lean * 57.3).toFixed(0)} degrees at the least`)
  ok('the hips make no jump', most < 0.085, `${(most * 100).toFixed(1)} cm in a frame at the most`)

  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const save = (n, u) => fs.writeFileSync(path.join(OUT, n), Buffer.from(u.split(',')[1], 'base64'))
    await page.setViewportSize({ width: 260, height: 300 })
    save(`strip-${OWN}.jpg`, await B(() => {
      const H = window.__bastions
      const c = document.createElement('canvas')
      c.width = 260 * 8
      c.height = 600
      const g = c.getContext('2d')
      window.__off(1.3)
      let at = null
      for (let i = 0; i < 16; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const { player: p } = H.duelInfo()
        at ??= [p.x, p.z]
        H.pinCamera([at[0] - 3.4, 1.35, at[1] + 0.1], [at[0], 0.95, at[1] + 0.1])
        H.frameCost(1, false, H.filmClock())
        const cv = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
        g.drawImage(cv, (i % 8) * 260, (i >> 3) * 300, 260, 300)
      }
      H.pinCamera(null)
      H.hold({})
      return c.toDataURL('image/jpeg', 0.9)
    }))
    // as it is played, HUD and all, in the middle of the turn
    await page.setViewportSize({ width, height })
    await B(() => {
      const H = window.__bastions
      window.__off(1.3)
      H.playOut(9 / 60, 1 / 60)
      H.freezeSim(true)
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
    await B(() => window.__bastions.freezeSim(false))
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
