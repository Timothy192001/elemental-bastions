// Mountain Spikes (EL=earth) or Frost Nova (EL=water) in the built game (npm run build first), measured on the bones that are drawn:
// PASS / FAIL, about a minute, most of it the game loading. With OUT also a film strip from the side; with PAGE=1 instead of all that
// a picture of the page as it is played, in the middle of the skill.
//   EL=earth node src/features/ground-skill-posture/lab/check.cjs
// env: EL, ROOT=<folder> (dist; a build from before shows what it was), OUT=<folder>, PAGE=1, SIZE=844x390 (or 390x844) for that
// page. The strip is drawn at 420x420; run no more than two at once, or Chromium's software renderer dies.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', ROOT = 'dist', PAGE, SIZE = PAGE ? '844x390' : '420x420', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const SKILL = {
  earth: { id: 'mountain-spikes', foe: 'water', low: 0.62, wrist: 0.3, film: [24, 28, 31, 40, 46, 52], page: 30 },
  water: { id: 'frost-nova', foe: 'earth', low: 0.55, wrist: 0.25, film: [20, 34, 40, 44, 46, 50], page: 45 },
}[EL]
const [width, height] = SIZE.split('x').map(Number)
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'stone', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__ready = async () => {
      const H = window.__bastions
      H.filmLook(false)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.duelHeal()
      H.warp(0, 9)
      H.warpFoe(0, 13)
      H.hold({ yaw: 0 })
      H.playOut(1.2, 1 / 60)
    }
    window.__cast = (id) => window.__bastions.trial2Force('me', id, true, 0, 1)
    window.__measure = ({ film, id }) => {
      const H = window.__bastions
      const me = H.snapshot().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - me.x, e[14] - me.z) < 0.6) hips = o
      })
      if (!hips) return null
      const joint = ['pelvis', 'neck_01', 'Head', 'hand_l', 'hand_r'].map((n) => (n === 'pelvis' ? hips : hips.getObjectByName(n)))
      window.__cast(id)
      const got = { head: 9, back: 0, fist: 9, ticks: 0, strip: '' }
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const at = film || []
      const sheet = document.createElement('canvas')
      const w = 330
      sheet.width = w * Math.max(1, at.length)
      sheet.height = w
      const side = Math.min(c.width, c.height)
      for (let i = 0; i < 75; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H.snapshot().player
        const y = H.groundHere(p.x, p.z).h
        const [a, b, h, l, r] = joint.map((o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13] - y, e[14]] })
        const back = (Math.atan2(Math.hypot(b[0] - a[0], b[2] - a[2]), b[1] - a[1]) * 180) / Math.PI
        got.head = Math.min(got.head, h[1])
        got.back = Math.max(got.back, back)
        got.fist = Math.min(got.fist, l[1], r[1])
        if (h[1] < 0.6) got.ticks++
        const k = film ? at.indexOf(i) : -1
        if (k < 0) continue
        H.pinCamera([p.x + 2.3, y + 0.95, p.z + 1.5], [p.x, y + 0.75, p.z + 0.35])
        H.frameCost(1, false, H.filmClock())
        sheet.getContext('2d').drawImage(c, (c.width - side) / 2, (c.height - side) / 2, side, side, k * w, 0, w, w)
      }
      H.pinCamera(null)
      if (film) got.strip = sheet.toDataURL('image/jpeg', 0.92)
      return got
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((k) => void window.__bastions.startMode(k.el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: k.foe, rounds: 3, standoff: false, dojo: null } }), { el: EL, foe: SKILL.foe })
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
    await window.__ready()
  })
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  if (PAGE) {
    await B((k) => {
      const H = window.__bastions
      window.__cast(k.id)
      H.playOut(k.page / 60 - 1e-5, 1 / 60)
      H.freezeSim(true)
      H.frameCost(1, false, H.filmClock())
    }, SKILL)
    await page.screenshot({ path: path.join(OUT || '.', `page-${EL}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
  } else {
    const got = await B((q) => window.__measure(q), { film: OUT ? SKILL.film : null, id: SKILL.id })
    const cm = (m) => `${Math.round(m * 100)} cm`
    say('the hands go into the ground', !!got && got.fist < SKILL.wrist, got && `wrist down to ${cm(got.fist)}`)
    say('the head stays over the knee', !!got && got.head > SKILL.low, got && `down to ${cm(got.head)}, ${got.ticks} ticks under 60 cm`)
    say('the back is not folded past the level', !!got && got.back < 75, got && `${got.back.toFixed(0)} degrees from upright`)
    if (OUT && got) fs.writeFileSync(path.join(OUT, `strip-${EL}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
