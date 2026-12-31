// A jump on the spot in the built game (npm run build first): PASS / FAIL, about a minute, most of it the game loading.
// Does the fighter land on their legs with the guard up, or sit down on both heels with the hands down by the knees?
//   OUT=<folder> node src/features/fighters-landing/lab/check.cjs
// env: OWN=fire|water|earth|air, FOE, SIZE=844x390 (the picture of the page), ROOT=dist (a build from before shows what it was),
//      OUT=<folder> for pictures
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
    /** height of a bone of whoever stands at (x, z) */
    window.__bone = (name, x, z) => {
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.sqrt((e[12] - x) ** 2 + (e[14] - z) ** 2) < 0.6) hips = o
      })
      return hips && (name === 'pelvis' ? hips : hips.getObjectByName(name))
    }
    /** the player in their stance, 24 m from a foe who stands */
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, -10)
      H.warpFoe(0, 14)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
    /** tick `i`: Jump is pressed on the third */
    window.__tick = (i) => {
      const H = window.__bastions
      H.hold({ yaw: 0 })
      if (i === 3) H.act('jump')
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
    const { x, z } = H.duelInfo().player
    const bones = ['pelvis', 'hand_l', 'hand_r', 'ball_l', 'ball_r', 'Head'].map((n) => window.__bone(n, x, z))
    if (bones.some((b) => !b)) return null
    const floor = H.groundHere(x, z).h
    const at = () => bones.map((b) => { b.updateWorldMatrix(true, false); return b.matrixWorld.elements[13] - floor })
    const low = (p) => ({ hips: p[0], hand: Math.min(p[1], p[2]), boots: Math.min(p[3], p[4]), head: p[5], guard: Math.min(p[1], p[2]) - p[0] })
    const stood = low(at())
    let [up, touch] = [false, 0]
    const least = { hips: 9, head: 9, guard: 9 }
    for (let i = 0; i < 100; i++) {
      window.__tick(i)
      const p = low(at())
      if (p.boots > stood.boots + 0.3) up = true
      if (up && !touch && p.boots < stood.boots + 0.1) touch = i
      if (touch) for (const k of Object.keys(least)) least[k] = Math.min(least[k], p[k])
    }
    const cm = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100)]))
    return { touch, stood: cm(stood), least: cm(least) }
  })
  say('the fighter jumps and comes down', !!got && got.touch > 0, JSON.stringify(got))
  const down = (k) => (got ? got.stood[k] - got.least[k] : 0)
  say('the knees give', down('hips') >= 8, `hips ${down('hips')} cm down`)
  say('and nobody sits down on their heels', !!got && down('hips') <= 20, `hips ${down('hips')} cm, head ${down('head')} cm down`)
  say('the hands stay over the hips', !!got && got.least.guard >= 10, got && `the lower one ${got.least.guard} cm over them, ${got.stood.guard} in the stance`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    const strip = await B(async (from) => {
      const H = window.__bastions
      await window.__ready()
      const n = 9
      const sheet = document.createElement('canvas')
      sheet.width = 200 * n
      sheet.height = 250
      const g = sheet.getContext('2d')
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const { x, z } = H.duelInfo().player
      const y = H.groundHere(x, z).h
      for (let i = 0; i < from + 3 * n; i++) {
        window.__tick(i)
        if (i < from || (i - from) % 3) continue
        H.pinCamera([x + 2.3, y + 0.95, z + 0.85], [x, y + 0.9, z])
        H.frameCost(1, false, H.filmClock())
        const w = (c.height * 200) / 250
        g.drawImage(c, (c.width - w) / 2, 0, w, c.height, (200 * (i - from)) / 3, 0, 198, 250)
      }
      H.pinCamera(null)
      H.hold({})
      return sheet.toDataURL('image/jpeg', 0.92)
    }, got ? got.touch - 5 : 40)
    fs.writeFileSync(path.join(OUT, `strip-${OWN}.jpg`), Buffer.from(strip.split(',')[1], 'base64'))
    // the page as it is played, HUD and all, at the deepest of the landing
    await page.setViewportSize({ width, height })
    await B(async (to) => {
      const H = window.__bastions
      await window.__ready()
      H.warpFoe(0, -6)
      H.filmLook(false)
      for (let i = 0; i < 12; i++) await new Promise((r) => requestAnimationFrame(r))
      for (let i = 0; i < to; i++) window.__tick(i)
      H.freezeSim(true)
      await new Promise((r) => requestAnimationFrame(r))
    }, (got ? got.touch : 45) + 5)
    await page.screenshot({ path: path.join(OUT, `page-${OWN}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
