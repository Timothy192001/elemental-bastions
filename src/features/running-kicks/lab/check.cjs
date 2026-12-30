// A chain of blows thrown on the run in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// Does a boot stand on the ground before the finishing kick, or do both glide along with the body?
//   OUT=<folder> node src/features/running-kicks/lab/check.cjs
// env: OWN=fire|air (Stone's and Tide's finishers are thrown with the arms and not touched), FOE, SIZE=844x390 (the picture of the
//      page), ROOT=dist (a build from before shows what it was), OUT=<folder> for pictures
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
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
const say = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 480, height: 480 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the balls of both feet of whoever stands at (x, z) */
    window.__feet = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips && [hips.getObjectByName('ball_l'), hips.getObjectByName('ball_r')]
    }
    /** the player on their feet, 30 m from a foe who stands */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, -14)
      H.warpFoe(0, 16)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
    /** tick `i`: running on, and from the 40th on Punch five times a second */
    window.__tick = (i) => {
      const H = window.__bastions
      H.hold({ yaw: 0, forward: 1, attack: i >= 40 && i < 90 && (i - 40) % 12 < 4 })
      H.playOut(1 / 60 - 1e-5, 1 / 60)
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [OWN, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  const got = await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    await window.__ready()
    const at = H.duelInfo().player
    const feet = window.__feet(at.x, at.z)
    if (!feet) return null
    const pos = () => feet.map((b) => { b.updateWorldMatrix(true, false); return [12, 13, 14].map((k) => b.matrixWorld.elements[k]) })
    const over = (p) => p[1] - H.groundHere(p[0], p[2]).h
    const rest = pos().map(over)
    let was = pos()
    let before = at
    let [glide, way, first, stood, longest, jump] = [0, 0, 0, 0, 0, 0]
    let last = null
    for (let i = 0; i < 140; i++) {
      window.__tick(i)
      const p = H.duelInfo().player
      const now = pos()
      const go = now.map((b, k) => Math.hypot(b[0] - was[k][0], b[2] - was[k][2]))
      const up = now.map((b, k) => over(b) - rest[k])
      const step = Math.hypot(p.x - before.x, p.z - before.z)
      if (H.punchInfo().step === 4) {
        if (!first) { first = i; jump = Math.max(...go.map((g, k) => Math.abs(g - last[k]))) }
        // (until the kick goes up: 0.32 s)
        if (i - first < 19) {
          way += step
          if (Math.min(...up) < 0.09 && Math.min(...go) * 60 > 1.5) glide += step
          stood = go.some((g, k) => g * 60 < 0.6 && up[k] < 0.05) ? stood + 1 : 0
          longest = Math.max(longest, stood)
        }
      }
      was = now
      before = p
      last = go
    }
    return { first, glide: Math.round(glide * 100), way: Math.round(way * 100), longest, jump: Math.round(jump * 100) }
  })
  say('the chain ends in the finishing kick', !!got && got.first > 0, JSON.stringify(got))
  if (OWN === 'fire') say('a boot stands on the ground on the way into it', !!got && got.longest >= 5, got && `${got.longest} frames; both glide for ${got.glide} of ${got.way} cm`)
  say('no boot jumps as it begins', !!got && got.jump < 15, got && `${got.jump} cm`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const strip = await B(async (from) => {
      const H = window.__bastions
      await new Promise((r) => setTimeout(r, 300))
      await window.__ready()
      const n = 10
      const sheet = document.createElement('canvas')
      sheet.width = 200 * n
      sheet.height = 270
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      for (let i = 0; i < from + 3 * n; i++) {
        window.__tick(i)
        if (i < from || (i - from) % 3) continue
        const { x, z } = H.duelInfo().player
        const y = H.groundHere(x, z).h
        H.pinCamera([x + 2.5, y + 0.95, z + 0.1], [x, y + 0.95, z + 0.1])
        H.frameCost(1, false, H.filmClock())
        const w = (c.height * 200) / 270
        g.drawImage(c, (c.width - w) / 2, 0, w, c.height, (200 * (i - from)) / 3, 0, 200, 270)
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    }, got ? got.first : 85)
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    // the page as it is played, HUD and all, on the way into the kick
    await page.setViewportSize({ width, height })
    await B(async (to) => {
      const H = window.__bastions
      await window.__ready()
      H.filmLook(false)
      for (let i = 0; i < 12; i++) await new Promise((r) => requestAnimationFrame(r))
      for (let i = 0; i < to; i++) window.__tick(i)
      H.freezeSim(true)
      await new Promise((r) => requestAnimationFrame(r))
    }, (got ? got.first : 85) + 14)
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
