// Fire on the ground in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the game loading.
// One tall flame is stood beside the hero of a duel, the picture with it is compared with the one without, and the lowest place
// where it can be seen is turned into metres above the ground.
//   node src/features/rooted-flames/lab/check.cjs
// env: OWN=fire FOE=earth, SIZE=844x390 (or 390x844), OUT=<folder> for the page with Flame's Fire Wall up, ROOT=dist (a build
//      from before fails), RAID=1 for the raid on the walkable base instead: it has fire of its own
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZE = '844x390', ROOT = 'dist', OUT, RAID } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|rooted-flames/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the cards are found)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__cards = () => {
      const all = []
      for (const s of scenes) s.traverse((o) => { if (o.material?.isShaderMaterial && o.material.customProgramCacheKey().startsWith('eb-plume')) all.push(o) })
      return all
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  if (RAID) {
    await B(() => { const H = window.__bastions; window.__n = window.__cards().length; void H.openCity('flame', { quality: 'low' }) })
    await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 300 })
    await B(() => void window.__bastions.cityDefend(true))
    await page.waitForFunction(() => window.__cards().length > window.__n, null, { polling: 300, timeout: 60000 })
    const both = await B(() => window.__cards().map((o) => /along - \(kind < 0\.5 \? 0\.300/.test(o.material.vertexShader)))
    say('the raid on the walkable base has its own fire, and that stands too', both.length > 1 && both.every(Boolean), JSON.stringify(both))
    await page.waitForTimeout(1500)
  } else {
    await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [OWN, FOE])
    await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.setViewportSize({ width: 480, height: 480 })
    const got = await B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 60; i++) {
        if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
        H.skipIntro()
        H.advanceSim(0.2)
        await new Promise((r) => requestAnimationFrame(r))
      }
      H.filmLook(true)
      H.stillFoes(999, true)
      H.warp(4, -14)
      H.warpFoe(4, -5)
      H.playOut(1, 1 / 60)
      const { camera } = H.debug()
      const mesh = window.__cards()[0]
      const A = mesh.geometry.attributes
      // (the pool draws nothing while it has let nothing go itself)
      Object.defineProperty(mesh.geometry, 'instanceCount', { configurable: true, get: () => A.iA.count, set() {} })
      const { x, z } = H.duelInfo().player
      const X = x + 1.6
      const c = [...document.querySelectorAll('canvas')].sort((p, q) => q.width * q.height - p.width * p.height)[0]
      const copy = document.createElement('canvas')
      copy.width = c.width
      copy.height = c.height
      const g = copy.getContext('2d', { willReadFrequently: true })
      const shot = () => { H.frameCost(1, false, H.filmClock()); g.drawImage(c, 0, 0); return g.getImageData(0, 0, copy.width, copy.height).data }
      // (the ground beside the hero, from the balls of their feet)
      let low = Infinity
      for (const s of window.__scenes) s.traverse((o) => {
        if (!/^ball_[lr]$/.test(o.name)) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.9) low = Math.min(low, e[13])
      })
      const floor = low - 0.03
      H.pinCamera([X, floor + 1, z - 5], [X, floor + 1, z])
      // one flame a third through its life, `size` m wide and twice as long, held a quarter of a metre above the ground
      const put = (life) => {
        for (let i = 0; i < A.iB.count; i++) A.iB.setW(i, 0)
        A.iA.setXYZW(0, X, floor + 0.25, z, mesh.material.uniforms.uTime.value - 0.3)
        A.iB.setXYZW(0, 0, 0, 0, life)
        A.iC.setXYZW(0, 1.3, 2, 0.37, 0)
        A.iD.setXYZW(0, 0, floor, 0, 1)
        for (const k of ['iA', 'iB', 'iC', 'iD']) { A[k].clearUpdateRanges(); A[k].needsUpdate = true }
      }
      put(0)
      shot()
      const without = shot()
      put(0.9)
      const withIt = shot()
      put(0)
      shot()
      const after = shot()
      const W = copy.width, T = copy.height
      const V = camera.position.constructor
      const row = (y) => { const v = new V(X, y, z).project(camera); return (0.5 - v.y / 2) * T }
      const metre = row(floor) - row(floor + 1)
      // the lowest row of each column in which the fire is plain to see: three rows of it, no more than a metre to its side, and
      // not where the picture changes without it (a mote of dust, a hem, somebody in the stands)
      const off = (a, b, k) => Math.max(...[0, 1, 2].map((q) => Math.abs(a[k + q] - b[k + q])))
      const fire = (i, j) => { const k = (j * W + i) * 4; return off(withIt, without, k) > 40 && off(withIt, after, k) > 40 && off(without, after, k) < 15 }
      const feet = []
      for (let i = Math.max(0, Math.round(W / 2 - metre)); i < Math.min(W, W / 2 + metre); i++)
        for (let j = T - 1; j > 1; j--) if (fire(i, j) && fire(i, j - 1) && fire(i, j - 2)) { feet.push((row(floor) - j) / metre); break }
      feet.sort((p, q) => p - q)
      put(0)
      delete mesh.geometry.instanceCount
      mesh.geometry.instanceCount = 0
      H.pinCamera(null)
      return { at: feet[0], wide: feet.length / metre }
    })
    say('a tall flame comes down to the ground', got.wide > 0.3 && Math.abs(got.at) < 0.25, `it ends ${(got.at * 100).toFixed(0)} cm above it`)
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      await new Promise((r) => setTimeout(r, 200))
      H.trial2Force('me', 'fire-wall')
      H.playOut(1.05, 1 / 60)
      H.frameCost(1, false, H.filmClock())
    })
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      await page.screenshot({ path: path.join(OUT, `page-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
