// Changes of direction on the drawn body in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the
// game loading. Turns round from side to side and in and out in a duel, from four places of the stride, and measures the boots.
//   node src/features/resolve-conflicts-698-699-711/lab/reversals-check.cjs
// env: OWN=fire FOE=earth, ROOT=dist (a build from before shows what it was), OUT=<folder> for film strips and the page as it
// is played, SIZE=844x390 (or 390x844) for that page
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
const TURNS = {
  'right to left': [{ strafe: 1 }, { strafe: -1 }, 40],
  'left to right': [{ strafe: -1 }, { strafe: 1 }, 25],
  'in to out': [{ forward: 1 }, { forward: -1 }, 30],
  'out to in': [{ forward: -1 }, { forward: 1 }, 30],
}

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
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the balls of both feet of whoever stands at (x, z) */
    window.__boots = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips && ['ball_l', 'ball_r'].map((n) => hips.getObjectByName(n))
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
    window.__run = (from, lead) => {
      H.stillFoes(600, true)
      H.hold({})
      H.duelHeal()
      H.warp(4, -4)
      H.warpFoe(4, 9)
      H.playOut(1, 1 / 60)
      H.hold(from)
      H.playOut(lead, 1 / 60)
    }
  })
  for (const [name, [from, to, most]] of Object.entries(TURNS)) {
    const got = await B(([from, to]) => {
      const H = window.__bastions
      const o = { jolt: 0, slid: 0, stood: 0 }
      for (const lead of [0.7, 0.8, 0.9, 1]) {
        window.__run(from, lead)
        const p = H.duelInfo().player
        const boots = window.__boots(p.x, p.z)
        if (!boots) return null
        H.hold(to)
        const rows = []
        const still = [0, 0]
        let best = 0
        for (let i = 0; i < 40; i++) {
          H.playOut(1 / 60 - 1e-5, 1 / 60)
          const { x, z } = H.duelInfo().player
          rows.push(boots.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13], e[14], e[12] - x, e[14] - z] }))
          if (i < 2) continue
          const [a, b, c] = rows.slice(-3)
          for (const k of [0, 1]) o.jolt = Math.max(o.jolt, Math.hypot(...[1, 3, 4].map((n) => c[k][n] - 2 * b[k][n] + a[k][n])))
          if (i >= 22) continue
          const go = [0, 1].map((k) => Math.hypot(c[k][0] - b[k][0], c[k][2] - b[k][2]))
          o.slid += Math.min(...go) / 4
          go.forEach((g, k) => { still[k] = g < 0.012 ? still[k] + 1 : 0; best = Math.max(best, still[k]) })
        }
        o.stood += best / 4
      }
      H.hold({})
      return o
    }, [from, to])
    const said = got && `sharpest jump ${(got.jolt * 100).toFixed(0)} cm, the steadier boot slides ${(got.slid * 100).toFixed(0)} cm, a boot stands ${got.stood.toFixed(0)} frames`
    ok(name, !!got && got.slid * 100 < most && got.stood >= 6, said)
    if (!OUT) continue
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 320, height: 400 })
    const strip = await B(async ([from, to, side]) => {
      const H = window.__bastions
      await new Promise((r) => setTimeout(r, 300))
      window.__run(from, 0.9)
      H.hold(to)
      const sheet = document.createElement('canvas')
      const n = 9
      sheet.width = 240 * n
      sheet.height = 300
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const o = H.duelInfo().player
      for (let i = 0; i < n; i++) {
        // (the camera stays where it is: a boot that stands stays in its place of the picture)
        H.pinCamera(side ? [o.x + 0.3, 1.15, o.z + 3] : [o.x - 3, 1.15, o.z + 0.3], [o.x, 0.8, o.z])
        H.frameCost(1, false, H.filmClock())
        g.drawImage(c, 240 * i, 0, 240, 300)
        H.playOut(1 / 30, 1 / 60)
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    }, [from, to, 'strafe' in from])
    fs.writeFileSync(path.join(OUT, `${OWN}-${name.replace(/ /g, '-')}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width: 96, height: 96 })
  }
  if (OUT) {
    // the page as it is played, HUD and all, in the middle of a turn
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.stillFoes(600, true)
      H.hold({})
      H.duelHeal()
      H.warp(6, -6)
      H.warpFoe(6, -1)
      // (the camera follows in the game's own frames)
      const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)) }
      H.playOut(0.5, 1 / 60)
      await frames(25)
      H.hold({ strafe: 1 })
      await frames(12)
      H.hold({ strafe: -1 })
      await frames(3)
    })
    await page.screenshot({ path: path.join(OUT, `page-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
