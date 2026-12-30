// How much of an awakened hero is seen, in the built game (`npm run build` first): PASS / FAIL, about a minute, nearly all of it
// the game loading. The hero's own pixels are found by drawing the same moment with and without the body; `covered` is the share of
// them that the element round the body changes much.
//   node src/features/awakened-in-sight/lab/check.cjs
// env: EL=earth FOE=water, SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=dist, BEFORE=1 (a build without the feature),
//   MODE=duel (or depth, siege), MAP=sanctuary
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', FOE = EL === 'water' ? 'earth' : 'water', SIZE = '844x390', OUT, ROOT = 'dist', BEFORE, MODE = 'duel', MAP = 'sanctuary' } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${EL} ${SIZE}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn things are found)
    window.__scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.__scenes.push(e.detail) })
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe, mode, map]) => void window.__bastions.startMode(el, { mode, map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [EL, FOE, MODE, MAP])
  await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async (duel) => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && (!duel || H.duelInfo().phase === 'fight')) break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.stillFoes(600, true)
    /** the match, and the features' own frames with it */
    window.__go = async (s) => { for (let t = 0; t < s - 1e-6; t += 1 / 30) { H.setHealth(1); H.playOut(1 / 30 - 1e-5, 1 / 60); await new Promise((r) => requestAnimationFrame(r)) } }
    const canvas = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    window.__see = (from, to, before) => {
      const p = H.punchInfo()
      let hips = null
      const aura = []
      for (const s of window.__scenes) s.traverse((o) => {
        if (o.name === 'pelvis' && Math.hypot(o.matrixWorld.elements[12] - p.x, o.matrixWorld.elements[14] - p.z) < 0.7) {
          let shown = true
          for (let a = o; a; a = a.parent) shown &&= a.visible
          if (shown) hips = o
        }
        if (!o.isMesh || !o.visible) return
        const u = o.material?.uniforms
        if (before ? u?.uLevel && ((u.uA && u.uB) || u.uC) && !o.isInstancedMesh : o.name === 'awakened-in-sight') aura.push(o)
      })
      if (!hips) return null
      let body = hips
      while (body.parent && !body.parent.isScene) body = body.parent
      if (from) H.pinCamera([p.x + from[0], from[1], p.z + from[2]], [p.x + to[0], to[1], p.z + to[2]])
      const c = document.createElement('canvas')
      const shot = () => {
        H.frameCost(1, false, H.filmClock())
        const g = canvas()
        c.width = g.width
        c.height = g.height
        const x = c.getContext('2d', { willReadFrequently: true })
        x.drawImage(g, 0, 0)
        return x.getImageData(0, 0, c.width, c.height).data
      }
      shot()
      const all = shot()
      const url = c.toDataURL('image/jpeg', 0.92)
      for (const o of aura) o.visible = false
      const bare = shot()
      const kept = body.children.map((o) => o.visible)
      // (the game shows a body again each frame, its parts are left alone)
      const layers = []
      body.traverse((o) => { layers.push([o, o.layers.mask]); o.layers.mask = 0 })
      const none = shot()
      for (const [o, m] of layers) o.layers.mask = m
      body.children.forEach((o, i) => { o.visible = kept[i] })
      for (const o of aura) o.visible = true
      if (from) H.pinCamera(null)
      const far = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
      let own = 0
      let covered = 0
      for (let i = 0; i < all.length; i += 4) {
        if (far(bare, none, i) < 60) continue
        own++
        if (far(all, bare, i) > 90) covered++
      }
      return { own, covered: covered / Math.max(1, own), aura: aura.length, url }
    }
  }, MODE === 'duel')
  const programs = () => B(() => window.__bastions.programList())
  await page.setViewportSize({ width, height })
  await B(async (duel) => { const H = window.__bastions; if (duel) { H.warp(6, -6); H.warpFoe(6, 0) } await window.__go(1.5) }, MODE === 'duel')
  const had = await programs()
  await B(() => window.__bastions.awakenNow())
  // (the dust and smoke of the first moment, which are other effects, have to go)
  await B(() => window.__go(1.6))
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const wide = width > height
  const cams = { own: [null, null], back: [[1.2 * (wide ? 1 : 1.3), 1.8, -3.2 * (wide ? 1 : 1.3)], [0, 1.1, 0]], close: [[2.2, 1.5, 2.6], [0, 1.1, 0]] }
  const seen = []
  for (const [name, [from, to]] of Object.entries(cams)) {
    const r = await B(([f, t, b]) => window.__see(f, t, b), [from, to, !!BEFORE])
    if (!r) { ok(`the hero is found (${name})`, false); continue }
    seen.push(r.covered)
    if (OUT) fs.writeFileSync(path.join(OUT, `${EL}-${name}-${SIZE}.jpg`), Buffer.from(r.url.split(',')[1], 'base64'))
    ok(`${name}: the hero is seen`, r.own > 200 && r.covered < 0.3, `${(r.covered * 100).toFixed(0)}% covered, of ${r.own} pixels, ${r.aura} aura meshes`)
  }
  if (OUT) await page.screenshot({ path: path.join(OUT, `${EL}-page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  await B(() => { window.__bastions.hold({ forward: 1, sprint: true }) })
  await B(() => window.__go(0.6))
  // (pinned too: the game's own camera is still on its way between the pictures that are compared)
  const run = await B(([b, k]) => window.__see([1.2 * k, 2.3, -5 * k], [0.4, 1.1, 0], b), [!!BEFORE, wide ? 1 : 1.3])
  if (run && OUT) fs.writeFileSync(path.join(OUT, `${EL}-run-${SIZE}.jpg`), Buffer.from(run.url.split(',')[1], 'base64'))
  ok('at a sprint the hero is seen', !!run && run.covered < 0.3, run ? `${(run.covered * 100).toFixed(0)}% covered` : '')
  await B(() => window.__bastions.hold({}))
  const late = (await programs()).filter((x) => !had.includes(x))
  // (told, not judged: a duel makes some of its own here. As many as with BEFORE=1 means none of them is this feature's)
  console.log('INFO', `${EL} ${SIZE}: ${late.length} shaders made since the hero awakened`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
