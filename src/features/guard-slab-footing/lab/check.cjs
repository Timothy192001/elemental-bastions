// Does Stone's raised guard stand in the ground, in the built game (`npm run build` first)? PASS / FAIL, under a minute, most of
// it the game loading. A duel as Stone, pictures at both phone sizes.
//   node src/features/guard-slab-footing/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OUT, ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !BEFORE) bad++
  console.log(BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', what, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (tiny while it loads: software WebGL)
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.startMode('earth', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }))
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
    H.filmLook(true)
    const { scene, renderer } = H.debug()
    let rocks = null
    let ground = null
    scene.traverse((o) => {
      if (o.userData.construct === 'guard-slabs') rocks = o
      if (o.name === 'guard-slab-footing') ground = o
    })
    window.__set = (block) => {
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      H.duelHeal()
      H.warp(8, -6)
      H.warpFoe(8, -3)
      H.stillFoes(60, true)
      H.playOut(1, 1 / 60)
      H.hold({ yaw: 0, block })
      H.playOut(0.5, 1 / 60)
    }
    /** how wide each of the slabs is at a height over the ground, by the triangles that cross it */
    const width = (i, y) => {
      const m = rocks.matrixWorld.clone()
      rocks.getMatrixAt(i, m)
      const p = rocks.geometry.getAttribute('position')
      const v = scene.position.clone()
      const w = [0, 1, 2].map(() => v.clone())
      let [lo, hi] = [Infinity, -Infinity]
      const [ex, ez, l] = [m.elements[0], m.elements[2], Math.hypot(m.elements[0], m.elements[2])]
      for (let t = 0; t < p.count; t += 3) {
        for (let c = 0; c < 3; c++) w[c].fromBufferAttribute(p, t + c).applyMatrix4(m)
        for (let c = 0; c < 3; c++) {
          const [a, b] = [w[c], w[(c + 1) % 3]]
          if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) continue
          const k = (y - a.y) / (b.y - a.y)
          const at = ((a.x + (b.x - a.x) * k) * ex + (a.z + (b.z - a.z) * k) * ez) / l
          lo = Math.min(lo, at)
          hi = Math.max(hi, at)
        }
      }
      return Math.max(0, hi - lo)
    }
    window.__measure = () => {
      // (dust and light make one of their own at the first guard, with or without this)
      const rock = () => renderer.info.programs.filter((p) => /eb-rock/.test(p.cacheKey)).length
      const programs = rock()
      window.__set(true)
      H.frameCost(1, false, H.filmClock())
      const p = H.snapshot().player
      const g = H.groundHere(p.x, p.z).h
      const out = []
      for (let i = 0; i < rocks.count; i++) out.push([width(i, g + 0.02), width(i, g + 0.9)])
      return { slabs: out, heaves: ground ? ground.count : 0, programs: [programs, rock()] }
    }
    window.__look = (from, to) => {
      const p = H.snapshot().player
      const y = H.groundHere(p.x, p.z).h
      H.pinCamera(from && [p.x + from[0], y + from[1], p.z + from[2]], from && [p.x + to[0], y + to[1], p.z + to[2]])
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      H.frameCost(1, false, H.filmClock())
    }
  })
  const m = await B(() => window.__measure())
  say('three slabs are up', m.slabs.length === 3, `${m.slabs.length}`)
  say('each is as wide where it meets the ground as at its waist', m.slabs.every(([a, b]) => a > b * 0.85), m.slabs.map(([a, b]) => `${(a * 100).toFixed(0)} cm of ${(b * 100).toFixed(0)}`).join(', '))
  say('the ground is broken open round each', m.heaves === 3, `${m.heaves}`)
  say('no rock shader is made in the fight', m.programs[0] > 0 && m.programs[0] === m.programs[1], m.programs.join(' -> '))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const shoot = async (name, w, h, from, to) => {
      await page.setViewportSize({ width: w, height: h })
      await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      await B(([f, t]) => { window.__set(true); window.__look(f, t); window.__bastions.freezeSim(true) }, [from, to])
      // (from beside them, without the page's buttons over the picture)
      const bare = from && (await page.addStyleTag({ content: 'body * { visibility: hidden !important } body canvas { visibility: visible !important }' }))
      await page.screenshot({ path: path.join(OUT, `${BEFORE ? 'before' : 'now'}-${name}.jpg`), type: 'jpeg', quality: 90 })
      if (bare) await bare.evaluate((n) => n.remove())
      await B(() => window.__bastions.freezeSim(false))
    }
    await shoot('side', 560, 480, [3.1, 1.2, 1], [0, 0.85, 0.7])
    await shoot('front', 560, 480, [-1.7, 1.3, 3.7], [0, 0.8, 0.8])
    await shoot('844', 844, 390, null)
    await shoot('390', 390, 844, null)
  }
  const after = await B(() => {
    const H = window.__bastions
    H.pinCamera(null)
    H.hold({ yaw: 0 })
    H.playOut(0.6, 1 / 60)
    let n = 0
    H.debug().scene.traverse((o) => { if (o.name === 'guard-slab-footing' || o.userData.construct === 'guard-slabs') n += o.count })
    return n
  })
  say('nothing is left when the guard comes down', after === 0, `${after}`)
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
