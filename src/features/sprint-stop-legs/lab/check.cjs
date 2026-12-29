// Stops out of a full sprint in the built game (`npm run build` first): PASS / FAIL, about a minute and a half, nearly all
// of it the game loading. Lets go of the sprint at 20 moments of the stride and measures the bones that are drawn.
//   node src/features/sprint-stop-legs/lab/check.cjs
// env: OWN=fire FOE=air, OUT=<folder> for film strips of the stop WHICH=<0..19> (the worst one), ROOT=dist
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'air', OUT, WHICH, ROOT = 'dist' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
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
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    // the game's own frames are drawn only when asked for: the software renderer is slow
    const raf = window.requestAnimationFrame.bind(window)
    let kept = []
    let shut = false
    window.requestAnimationFrame = (f) => (shut ? kept.push(f) : raf(f))
    window.__shut = (on) => { shut = on; if (!on) { const all = kept; kept = []; all.forEach((f) => raf(f)) } }
    window.__frames = (n) => new Promise((done) => { const f = () => (n-- > 0 ? raf(f) : done()); raf(f) })
    const NAMES = ['pelvis', 'Head', ...['l', 'r'].flatMap((s) => [`thigh_${s}`, `calf_${s}`, `foot_${s}`, `ball_${s}`])]
    let hips = null
    /** the joints of whoever stands at (x, z), from under them, and how far forward each kneecap looks */
    window.__legs = (x, z) => {
      if (!hips) for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.5) hips = o
      })
      const out = {}
      for (const n of NAMES) {
        const b = n === 'pelvis' ? hips : hips.getObjectByName(n)
        b.updateWorldMatrix(true, false)
        const e = b.matrixWorld.elements
        out[n] = [e[12] - x, e[13], e[14] - z]
      }
      return out
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  // (the page's size alone: headless Chromium at times refuses to change its window's, as `setViewportSize` does)
  const cdp = await page.context().newCDPSession(page)
  const size = (width, height) => cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await window.__frames(1)
    }
    H.filmLook(true)
    await window.__frames(3)
    window.__shut(true)
    /** a sprint along +z, let go at the `k`th moment of its stride */
    window.__run = (k) => {
      H.hold({})
      H.duelHeal()
      H.stillFoes(600, true)
      H.warp(6, -11)
      H.warpFoe(6, 18)
      H.playOut(0.6, 1 / 60)
      H.hold({ forward: 1, sprint: true })
      H.playOut(1.2 + k / 40, 1 / 60)
      H.hold({})
    }
    window.__tick = () => {
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      const { x, z } = H.duelInfo().player
      return window.__legs(x, z)
    }
  })
  const rows = await B(() => {
    const out = []
    for (let k = 0; k < 20; k++) {
      window.__run(k)
      const F = []
      for (let i = 0; i < 45; i++) F.push(window.__tick())
      let [back, jolt, when] = [0, 0, 0]
      for (let i = 0; i < F.length; i++) {
        for (const s of ['l', 'r']) {
          const [h, c, f] = [F[i][`thigh_${s}`], F[i][`calf_${s}`], F[i][`foot_${s}`]]
          const line = f.map((v, j) => v - h[j])
          const knee = c.map((v, j) => v - h[j])
          const u = (knee[0] * line[0] + knee[1] * line[1] + knee[2] * line[2]) / (line[0] ** 2 + line[1] ** 2 + line[2] ** 2)
          if (knee[2] - line[2] * u < -0.03) back++
        }
        if (i > 0 && i + 1 < F.length) for (const n in F[i]) {
          const d = Math.hypot(...[0, 1, 2].map((j) => F[i][n][j] - (F[i - 1][n][j] + F[i + 1][n][j]) / 2)) * 100
          if (d > jolt) [jolt, when] = [d, i]
        }
      }
      out.push({ k, back, jolt: +jolt.toFixed(1), when })
    }
    return { out, phase: window.__bastions.duelInfo().phase }
  })
  const { out } = rows
  ok('the round was still on', rows.phase === 'fight', rows.phase)
  ok('no knee folds backwards', out.every((r) => !r.back), out.map((r) => r.back).join(' '))
  const worst = out.reduce((a, r) => (r.jolt > a.jolt ? r : a))
  ok('no joint jumps', worst.jolt < 25, `worst ${worst.jolt} cm (stop ${worst.k}, tick ${worst.when}); each: ${out.map((r) => r.jolt.toFixed(0)).join(' ')}`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const k = WHICH === undefined ? worst.k : +WHICH
    await size(250, 300)
    await B(async () => { window.__shut(false); await window.__frames(3); window.__shut(true) })
    const urls = await B((k) => {
      const H = window.__bastions
      const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      window.__run(k)
      const all = []
      for (let i = 0; i < 10; i++) {
        window.__tick()
        const { x, z } = H.duelInfo().player
        H.pinCamera([x - 2.5, 0.9, z + 0.5], [x, 0.8, z])
        H.frameCost(1, false, H.filmClock())
        all.push(canvas.toDataURL('image/jpeg', 0.92))
      }
      H.pinCamera(null)
      return all
    }, k)
    urls.forEach((u, i) => fs.writeFileSync(path.join(OUT, `side-${i}.jpg`), Buffer.from(u.split(',')[1], 'base64')))
    // ... and the page as it is played, in the middle of it, both ways round (while it is filmed the
    // game draws no picture of its own)
    for (const [w, h] of [[844, 390], [390, 844]]) {
      await size(w, h)
      await B(async (k) => {
        window.__shut(false)
        await window.__frames(4)
        window.__shut(true)
        window.__run(k)
        for (let i = 0; i < 7; i++) window.__tick()
        window.__bastions.freezeSim(true)
        window.__bastions.filmLook(false)
        window.__shut(false)
        await window.__frames(4)
      }, k)
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })
      fs.writeFileSync(path.join(OUT, `page-${w}x${h}.jpg`), Buffer.from(data, 'base64'))
      await B(() => { window.__bastions.freezeSim(false); window.__bastions.filmLook(true); window.__shut(true) })
    }
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
