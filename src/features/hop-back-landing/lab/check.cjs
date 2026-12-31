// Jumps while backing off in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// Does a boot stand soon after the touch, or do both slide on?
//   OUT=<folder> node src/features/hop-back-landing/lab/check.cjs
// env: OWN=fire|water|earth|air, FOE, SIZE=844x390 (the picture of the page), ROOT=dist (a build from before fails), OUT=<folder> for pictures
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
  const page = await browser.newPage({ // (small while it loads: drawing in software is what takes the time)
    viewport: { width: 160, height: 160 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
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
    /** on their feet, 5 m from a foe who stands */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, -9)
      H.warpFoe(0, -4)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
    /** tick `i`: backing off, and at tick `at` the jump; true as they touch down */
    window.__tick = (i, at) => {
      const H = window.__bastions
      if (i === 0) window.__up = false
      H.hold({ yaw: 0, forward: -1 })
      if (i === at) H.act('jump')
      const state = H.playOut(1 / 60 - 1e-5, 1 / 60)[0].me.split(' ')[0]
      const was = window.__up
      window.__up = state === 'air'
      return was && !window.__up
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
    // how far they go in the 0.3 s after the touch with neither boot on its spot, out of six places of the stride
    const all = []
    for (let lead = 0; lead < 30; lead += 5) {
      await window.__ready()
      const p = H.duelInfo().player
      const feet = window.__feet(p.x, p.z)
      if (!feet) return null
      const pos = () => feet.map((b) => { b.updateWorldMatrix(true, false); return [b.matrixWorld.elements[12], b.matrixWorld.elements[14]] })
      let was = pos()
      let since = -1
      let glide = 0
      for (let i = 0; i < 160 && since < 18; i++) {
        if (window.__tick(i, 26 + lead)) since = 0
        const now = pos()
        if (since >= 0) {
          const least = Math.min(...[0, 1].map((k) => Math.hypot(now[k][0] - was[k][0], now[k][1] - was[k][1])))
          if (least > 0.012) glide += least
          since++
        }
        was = now
      }
      if (since > 0) all.push(Math.round(glide * 100))
    }
    H.hold({})
    return all
  })
  const mean = got && got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : 999
  say('they jump and come down going backwards', !!got && got.length === 6)
  say('a boot stands soon after the touch, wherever in the stride they jumped', !!got && got.length === 6 && Math.max(...got) <= 55, got && `${got.join(', ')} cm with neither on its spot, mean ${mean}`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 400, height: 400 })
    const strip = await B(async (lead) => {
      const H = window.__bastions
      await window.__ready()
      const n = 9
      const sheet = document.createElement('canvas')
      sheet.width = 200 * n
      sheet.height = 230
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      let since = -1
      let spot = null
      for (let i = 0; i < 160 && since < 2 * n; i++) {
        if (window.__tick(i, 26 + lead)) since = 0
        if (since < 0) continue
        if (since % 2 === 0) {
          const { x, z } = H.duelInfo().player
          const y = H.groundHere(x, z).h
          spot ??= [x, z]
          // (the camera stands, so that a boot that stands does so in the picture)
          H.pinCamera([spot[0] + 4.4, y + 0.8, spot[1] - 0.7], [spot[0], y + 0.8, spot[1] - 0.7])
          H.frameCost(1, false, H.filmClock())
          const w = (c.height * 200) / 230
          g.drawImage(c, (c.width - w) / 2, 0, w, c.height, 100 * since, 0, 198, 230)
        }
        since++
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    }, +(process.env.LEAD || 0))
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      await window.__ready()
      let down = 0
      for (let i = 0; i < 160 && down < 5; i++) if (window.__tick(i, 26) || down) down++
      H.filmLook(false)
      H.freezeSim(true)
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
