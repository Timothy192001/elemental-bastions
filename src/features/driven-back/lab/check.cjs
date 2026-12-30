// A fighter driven back by blows in the built game (`npm run build` first), measured on the bones that are drawn: PASS / FAIL,
// about a minute, most of it the game loading.
//   node src/features/driven-back/lab/check.cjs
// env: OWN=fire FOE=earth, ROOT=dist (with BEFORE=1 a build without the feature, which only prints), SIZE=844x390 (or 390x844),
//   OUT=<folder> for film strips and the page as it is played, ONLY='a hard blow' for one of them
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'fire', FOE = 'earth', SIZE = '844x390', OUT, ONLY, ROOT = 'dist', BEFORE } = process.env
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
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${OWN}: ${what}`, more) }
// damage, knock of the blow (22 puts them on the ground), whether the guard is up
const BLOWS = { 'a jab': [8, 3], 'a solid blow': [16, 7], 'a hard blow': [24, 13], 'a hard blow on the guard': [24, 16, true] }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 96, height: 96 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the hips and the balls of both feet of whoever stands at (x, z) */
    window.__bones = (x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - x, e[14] - z) < 0.6) hips = o
      })
      return hips && [hips, hips.getObjectByName('ball_l'), hips.getObjectByName('ball_r')]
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
    /** face to face, at rest */
    window.__stand = (guard) => {
      H.stillFoes(600, true)
      H.hold({})
      H.duelHeal()
      H.warp(4, -1)
      H.warpFoe(4, 1.4)
      H.playOut(1, 1 / 60)
      if (guard) { H.hold({ block: true }); H.playOut(0.5, 1 / 60) }
    }
    window.__blow = ([damage, knock, guard]) => { window.__stand(guard); H.hurtPlayer(damage, knock) }
  })
  for (const [name, blow] of Object.entries(BLOWS)) {
    if (ONLY && ONLY !== name) continue
    const got = await B((blow) => {
      const H = window.__bastions
      // (how high the ball of a boot is over the ground right under it when it stands: the paving is not level)
      const over = (at) => at[1] - H.groundHere(at[0], at[2]).h
      window.__stand(blow[2])
      const p = H.duelInfo().player
      const bones = window.__bones(p.x, p.z)
      if (!bones) return null
      const sole = Math.min(...bones.slice(1).map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return over([e[12], e[13], e[14]]) }))
      const { staggers } = H.hurtInfo()
      H.hurtPlayer(blow[0], blow[1])
      const o = { path: 0, slid: 0, step: 0 }
      let was = null
      const low = [true, true, true]
      for (let i = 0; i < 80; i++) {
        const at = bones.map((b) => { b.updateWorldMatrix(true, false); const e = b.matrixWorld.elements; return [e[12], e[13], e[14]] })
        if (was) {
          const go = at.map((a, k) => Math.hypot(a[0] - was[k][0], a[2] - was[k][2]))
          o.path += go[0]
          for (const k of [1, 2]) {
            const up = over(at[k]) - sole
            o.step = Math.max(o.step, up)
            if (up < 0.025 && low[k] && go[k] * 60 > 1) o.slid += go[k]
            low[k] = up < 0.025
          }
        }
        was = at
        H.playOut(1 / 60 - 1e-5, 1 / 60)
      }
      o.staggered = H.hurtInfo().staggers > staggers
      return o
    }, blow)
    // (not nothing: struck, a fighter gives up the wide stance that others lay over the legs, and `hit-reactions` slides one foot.
    // A stagger begins with a clip of its own, which has the legs for a moment)
    ok(name, !!got && got.slid < 0.35 + got.path * 0.05 + (got.staggered ? 0.8 : 0), got && `driven ${got.path.toFixed(2)} m, both boots slide ${(got.slid * 100).toFixed(0)} cm along the floor, a boot lifts ${(got.step * 100).toFixed(0)} cm${got.staggered ? ' (staggered)' : ''}`)
    if (!OUT) continue
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 320, height: 330 })
    const strip = await B(async (blow) => {
      const H = window.__bastions
      await new Promise((r) => setTimeout(r, 300))
      window.__blow(blow)
      const n = 9
      const sheet = document.createElement('canvas')
      sheet.width = 240 * n
      sheet.height = 248
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const o = H.duelInfo().player
      for (let i = 0; i < n; i++) {
        // (the camera stays where it is: a boot that stands keeps its place in the picture)
        H.pinCamera([o.x - 4.3, 1, o.z - 1.4], [o.x, 0.75, o.z - 1.4])
        H.frameCost(1, false, H.filmClock())
        g.drawImage(c, 240 * i, 0, 240, 248)
        H.playOut(1 / 20 - 1e-5, 1 / 60)
      }
      H.pinCamera(null)
      return sheet.toDataURL('image/jpeg', 0.92)
    }, blow)
    fs.writeFileSync(path.join(OUT, `${OWN}-${name.replace(/ /g, '-')}${BEFORE ? '-before' : ''}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width: 96, height: 96 })
  }
  if (OUT) {
    // the page as it is played, HUD and all, a moment after a hard blow
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      H.filmLook(false)
      window.__blow([4, 13])
      const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)) }
      await frames(6)
    })
    await page.screenshot({ path: path.join(OUT, `page-${SIZE}${BEFORE ? '-before' : ''}.jpg`), type: 'jpeg', quality: 88 })
  }
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
