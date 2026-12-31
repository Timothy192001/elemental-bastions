// Awakening moves the body, in the built game (`npm run build` first): PASS / FAIL, one to two minutes, most of it the game loading.
// Holds Surge as a player does, and measures the hero's drawn bones as the shock rolls out and after.
//   OUT=<folder> node src/features/awakening-burst/lab/check.cjs
// env: OWN=earth|fire|water|air, SIZE=844x390, ROOT=dist (a build from before fails), OUT=<folder> for the page as it is played
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'earth', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const FOE = OWN === 'earth' ? 'air' : 'earth'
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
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
    window.__body = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips
    }
    /** Surge held with a full meter until the Awakening begins (scripted presses run in `advanceSim` alone) */
    window.__surge = () => {
      const H = window.__bastions
      H.labSurge(300)
      H.press('surge', 0, 0.65)
      for (let i = 0; i < 60 && !H.awakenInfo().awakened; i++) H.advanceSim(1 / 60, 1 / 60)
      H.hold({ yaw: 0 })
      return H.awakenInfo().awakened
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
    H.hold({ yaw: 0 })
    for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
    H.filmLook(true)
    H.stillFoes(999, true)
    H.duelHeal()
    H.warp(0, -14)
    H.warpFoe(0, -8)
    H.playOut(1.2, 1 / 60)
    const at = H.duelInfo().player
    const hips = window.__body(at.x, at.z)
    if (!hips) return null
    const bone = Object.fromEntries(['hand_l', 'hand_r', 'foot_l', 'foot_r'].map((n) => [n, hips.getObjectByName(n)]))
    const pos = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
    const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    const look = () => ({ span: far(pos(bone.hand_l), pos(bone.hand_r)), hips: pos(hips)[1], feet: [pos(bone.foot_l), pos(bone.foot_r)] })
    const rest = look()
    const began = window.__surge()
    let open = 0
    let low = 9
    let slip = 0
    let after = 0
    for (let i = 0; i < 110; i++) {
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      const now = look()
      const t = i / 60
      if (t < 0.5) { open = Math.max(open, now.span); low = Math.min(low, now.hips) }
      if (t < 1.4) for (const k of [0, 1]) slip = Math.max(slip, far(now.feet[k], rest.feet[k]))
      after = now.span
    }
    return { began, rest: rest.span, open, after, sank: rest.hips - low, slip }
  })
  const m = (v) => `${v.toFixed(2)} m`
  say('Surge held: an Awakening begins', !!got && got.began)
  say('the arms are thrown open', !!got && got.open > got.rest + 0.25, got && `hand to hand ${m(got.rest)} -> ${m(got.open)}`)
  say('the boots stay on their spot', !!got && got.slip < 0.04, got && `${(got.slip * 100).toFixed(1)} cm`)
  // (a guard sways by itself: Tide's hands are 0.51 to 0.70 m apart in a build without the burst)
  say('and it is back in its guard', !!got && got.after < (got.rest + got.open) / 2, got && `hand to hand ${m(got.after)}, the hips sank ${m(got.sank)}`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await B(async () => {
      const H = window.__bastions
      for (let i = 0; i < 200 && H.awakenInfo().awakened; i++) H.playOut(0.1, 1 / 60)
      window.__surge()
      // (no frames of the page's own from here on: a figure goes on by the wall clock, and would be done before the picture is)
      H.playOut(0.6, 1 / 60)
      H.frameCost(1, false, H.filmClock())
    })
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
