// How much of your opponent you see past your own raised guard, in the built game (`npm run build` first): PASS / FAIL,
// most of the time is the game loading. A duel, the game's own camera, both phone sizes. For four elements at once:
//   for e in fire water earth air; do OWN=$e node src/features/guard-see-over/lab/check.cjs & done; wait
// env: OWN=earth, ROOT=dist (another build, to compare), OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'earth', OUT, ROOT = 'dist' } = process.env
const FOE = OWN === 'fire' ? 'earth' : 'fire'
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${OWN}:`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (tiny while it loads: software WebGL)
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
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
    const { scene, camera } = H.debug()
    const src = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    const c = document.createElement('canvas')
    const g = c.getContext('2d', { willReadFrequently: true })
    const shot = () => {
      H.frameCost(1, false, H.filmClock())
      g.drawImage(src, 0, 0, c.width, c.height)
      return g.getImageData(0, 0, c.width, c.height).data
    }
    /** the meshes of whoever stands at (x, z) */
    const body = (x, z) => {
      let hips = null
      scene.traverse((n) => {
        if (n.name !== 'pelvis') return
        for (let a = n; a; a = a.parent) if (!a.visible) return
        const e = n.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = n
      })
      let top = hips
      while (top.parent && top.parent !== scene && top.parent.children.length < 20) top = top.parent
      const out = []
      top.traverse((n) => n.isMesh && n.visible && out.push(n))
      return out
    }
    /** what the opponent adds to each pixel of the picture: the same moment with them and without */
    const adds = () => {
      const f = H.duelInfo().foe
      const parts = body(f.x, f.z)
      const a = shot()
      for (const n of parts) n.visible = false
      const b = shot()
      for (const n of parts) n.visible = true
      const d = new Uint16Array(a.length / 4)
      for (let i = 0; i < d.length; i++) d[i] = Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2])
      return d
    }
    window.__seen = (away) => {
      c.width = innerWidth
      c.height = innerHeight
      H.pinCamera(null)
      H.hold({})
      H.duelHeal()
      H.warp(6, -6)
      H.warpFoe(6, -6 + away)
      H.stillFoes(600, true)
      // (the camera swings round after both were put there)
      H.playOut(2.4, 1 / 60)
      H.frameCost(1, false, H.filmClock())
      const p = camera.position.toArray()
      const to = camera.getWorldDirection(camera.position.clone()).toArray().map((v, i) => p[i] + v * 6)
      H.pinCamera(p, to)
      const f = H.duelInfo().foe
      const at = (y) => { const v = camera.position.clone().set(f.x, y, f.z).project(camera); return [((v.x + 1) / 2) * c.width, ((1 - v.y) / 2) * c.height] }
      const [x, head] = at(1.85)
      const [, hips] = at(1)
      const [, feet] = at(0)
      let picture = ''
      /** 0.9 s with the guard up; or down, for what an opponent who shifts their weight takes from this by themselves */
      const watch = (block) => {
        const free = adds()
        const mask = []
        let all = 0
        for (let i = 0; i < free.length; i++) {
          const y = i / c.width
          if (free[i] > 45 && y > head - 4 && y < hips && Math.abs((i % c.width) - x) < (feet - head) * 0.25) { mask.push(i); all += free[i] }
        }
        H.hold({ block })
        const seen = []
        for (const t of [0.2, 0.3, 0.4]) {
          H.playOut(t, 1 / 60)
          const now = adds()
          let s = 0
          for (const i of mask) s += Math.min(now[i], free[i])
          seen.push(+(s / all).toFixed(2))
        }
        if (block) { shot(); picture = c.toDataURL('image/jpeg', 0.92) }
        return seen
      }
      const down = watch(false)
      const seen = watch(true)
      H.hold({})
      H.pinCamera(null)
      return { down, seen, picture, up: H.guardInfo().made.walls }
    }
  })
  for (const [width, height] of [[844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await B(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    for (const [name, away] of [['at arm\'s length', 1.4], ['three metres off', 3]]) {
      const v = await B((a) => window.__seen(a), away)
      const sum = (l) => l.reduce((a, b) => a + b, 0)
      const share = sum(v.seen) / sum(v.down)
      ok(`${width}x${height}, ${name}: the opponent is seen from the hips up`, v.up > 0 && share > 0.75 && Math.min(...v.seen) > 0.45, `${Math.round(share * 100)}% of what is seen with it down (over 0.9 s: ${v.seen.map((s) => Math.round(s * 100)).join(', ')}; down: ${v.down.map((s) => Math.round(s * 100)).join(', ')})`)
      if (OUT) {
        fs.mkdirSync(OUT, { recursive: true })
        fs.writeFileSync(path.join(OUT, `${OWN}-${width}-${away}.jpg`), Buffer.from(v.picture.split(',')[1], 'base64'))
      }
    }
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(OWN, e.message ?? e); process.exit(1) })
