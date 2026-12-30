// The Seismic Slam (WHAT=slam, Stone only) or a Ground Pound (WHAT=pound: jump, jump, Punch) in a Duel of the built game (npm run
// build first), measured on the bones that are drawn: PASS / FAIL, about a minute, most of it the game loading.
//   WHAT=pound EL=air node src/features/both-fists-down/lab/check.cjs
// env: WHAT, EL (earth), ROOT=<folder> (dist; a build from before shows what it was), OUT=<folder> for a film strip from the side
// and the page as it is played, SIZE=844x390 (or 390x844) for that page. No more than two at once: the software renderer is slow.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { WHAT = 'slam', EL = 'earth', ROOT = 'dist', SIZE = '844x390', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
/** ticks of the film, and the one of the page */
const SHOW = { slam: { film: [30, 37, 41, 45, 52, 62, 72, 80], page: 52 }, pound: { film: [50, 57, 60, 64, 70, 78, 88, 98], page: 72 } }[WHAT]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 400, height: 400 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__hips = (x, z) => {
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
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.healFoes()
      H.duelHeal()
      H.warp(0, 6)
      H.warpFoe(0, 13)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
    window.__tick = (what, i) => {
      const H = window.__bastions
      if (what === 'slam') { if (i === 0) H.trial2Force('me', 'seismic-slam', true, 0, 1) }
      else {
        if (i === 0 || i === 16) H.act('jump')
        if (i === 30 || i === 34) H.hold({ yaw: 0, attack: i === 30 })
      }
      H.playOut(1 / 60 - 1e-5, 1 / 60)
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, EL === 'water' ? 'fire' : 'water'])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  const got = await B(async ({ what, film }) => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    await window.__ready()
    const me = H.duelInfo().player
    const hips = window.__hips(me.x, me.z)
    if (!hips) return null
    const joint = ['pelvis', 'neck_01', 'Head', 'hand_l', 'hand_r', 'calf_r', 'ball_l', 'ball_r'].map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
    const out = { head: 9, back: 0, fist: 9, knee: 9, boots: 9, strip: '' }
    const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    const w = 300
    const sheet = document.createElement('canvas')
    sheet.width = w * (film ? film.length : 1)
    sheet.height = w
    for (let i = 0; i < 105; i++) {
      window.__tick(what, i)
      const p = H.duelInfo().player
      const y = H.groundHere(p.x, p.z).h
      const [a, b, h, l, r, k, bl, br] = joint.map((o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13] - y, e[14]] })
      if (i > 5) {
        out.head = Math.min(out.head, h[1])
        out.fist = Math.min(out.fist, Math.max(l[1], r[1]))
        out.knee = Math.min(out.knee, k[1])
        out.boots = Math.min(out.boots, bl[1], br[1])
        if (b[2] > a[2] && Math.min(bl[1], br[1]) < 0.15) out.back = Math.max(out.back, (Math.atan2(Math.hypot(b[0] - a[0], b[2] - a[2]), b[1] - a[1]) * 180) / Math.PI)
      }
      const n = film ? film.indexOf(i) : -1
      if (n < 0) continue
      H.pinCamera([p.x - 2.2, 0.4, p.z + 0.6], [p.x, 0.62, p.z - 0.05])
      H.frameCost(1, false, H.filmClock())
      const side = Math.min(c.width, c.height)
      sheet.getContext('2d').drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, n * w, 0, w, w)
    }
    H.pinCamera(null)
    if (film) out.strip = sheet.toDataURL('image/jpeg', 0.92)
    return out
  }, { what: WHAT, film: OUT ? SHOW.film : null })
  const cm = (m) => `${Math.round(m * 100)} cm`
  say('the head stays over the knee', !!got && got.head > 0.55, got && `down to ${cm(got.head)}`)
  say('the back is not folded to the level', !!got && got.back < 72, got && `${got.back.toFixed(0)} degrees from upright`)
  say('one knee goes to the ground', !!got && got.knee < 0.12, got && `joint down to ${cm(got.knee)}`)
  say('both fists go down with it', !!got && got.fist < 0.27, got && `higher wrist down to ${cm(got.fist)}`)
  say('no boot goes into the ground', !!got && got.boots > -0.03, got && cm(got.boots))
  if (OUT && got) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `strip-${WHAT}-${EL}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B(async ({ what, to }) => {
      const H = window.__bastions
      await window.__ready()
      H.filmLook(false)
      for (let i = 0; i < 8; i++) await new Promise((r) => requestAnimationFrame(r))
      for (let i = 0; i < to; i++) window.__tick(what, i)
      H.freezeSim(true)
      await new Promise((r) => requestAnimationFrame(r))
    }, { what: WHAT, to: SHOW.page })
    await page.screenshot({ path: path.join(OUT, `page-${WHAT}-${EL}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
