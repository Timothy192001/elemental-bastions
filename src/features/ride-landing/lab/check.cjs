// How the Glider and the Orb (EL=air) or Stone's slab ride (EL=earth) end in the built game (npm run build first), measured on the
// bones that are drawn: PASS / FAIL, about a minute, most of it the game loading.
//   EL=air node src/features/ride-landing/lab/check.cjs
// env: EL, ROOT=<folder> (dist; a build from before shows what it was), OUT=<folder> for film strips, PAGE=1 for a picture of the
// page as it is played instead, SIZE=844x390 (or 390x844) for that page. Run no more than two at once, and one with PAGE=1.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'air', ROOT = 'dist', PAGE, SIZE = '844x390', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
// film: ticks after the move begins; page: the tick of the picture
const MOVES = {
  air: [{ id: 'air-glide', film: [84, 106, 111, 115, 119, 122, 124, 128, 134, 142], page: 117 }, { id: 'air-scooter', film: [90, 112, 116, 120, 124, 129, 134, 143, 146, 150], page: 121 }],
  earth: [{ id: 'stone-ride', film: [80, 92, 100, 106, 110, 113, 116, 118, 122, 130], page: 114 }],
}[EL]
const [width, height] = PAGE ? SIZE.split('x').map(Number) : OUT ? [400, 480] : [96, 96]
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
  const page = await browser.newPage({ viewport: { width, height }, isMobile: !!PAGE, hasTouch: !!PAGE, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'gale', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__place = () => {
      const H = window.__bastions
      H.stillFoes(600, true)
      H.hold({})
      H.duelHeal()
      H.warp(4, -6)
      H.warpFoe(4, 12)
      H.playOut(2.5, 1 / 60)
    }
    window.__begin = (id, stick) => {
      window.__bastions.trial2Force('me', id, true, 0, 1)
      window.__bastions.hold({ forward: stick })
    }
    window.__ride = ({ id, film, stick }) => {
      const H = window.__bastions
      window.__place()
      window.__begin(id, stick)
      const me = H.snapshot().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let a = o; a; a = a.parent) if (!a.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - me.x, e[14] - me.z) < 0.6) hips = o
      })
      if (!hips) return null
      const boots = ['foot_l', 'foot_r'].map((n) => hips.getObjectByName(n))
      const high = (o) => { o.updateWorldMatrix(true, false); return o.matrixWorld.elements[13] }
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 250 * (film ? film.length : 1)
      sheet.height = 300
      const rows = []
      for (let i = 0; i < 155; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H.duelInfo().player
        const ground = H.groundHere(p.x, p.z).h
        rows.push({ rule: H.trial2Info().me.y, hips: high(hips), boot: Math.min(...boots.map(high)) - ground })
        const k = film ? film.indexOf(i) : -1
        if (k < 0) continue
        H.pinCamera([p.x + 3.6, ground + 1.45, p.z + 0.3], [p.x, ground + 1.2, p.z])
        H.frameCost(1, false, H.filmClock())
        sheet.getContext('2d').drawImage(c, 250 * k, 0, 250, 300)
      }
      H.pinCamera(null)
      H.hold({})
      let pulled = 0
      let last = 0
      rows.forEach((r, i) => {
        if (r.rule > 0.004) last = i
        if (i) pulled = Math.max(pulled, rows[i - 1].hips - r.hips - Math.max(0, rows[i - 1].rule - r.rule))
      })
      return { pulled, hangs: rows[Math.min(rows.length - 1, last + 1)].boot, strip: film ? sheet.toDataURL('image/jpeg', 0.92) : '' }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'sanctuary', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false } }), [EL, EL === 'air' ? 'water' : 'fire'])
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
  })
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  for (const m of MOVES) {
    if (PAGE) {
      await B(async ({ id, page }) => {
        const H = window.__bastions
        H.filmLook(false)
        window.__place()
        // (the camera follows in the game's own frames)
        for (let i = 0; i < 40; i++) await new Promise((r) => requestAnimationFrame(r))
        window.__begin(id, 0)
        H.playOut(page / 60, 1 / 60)
        H.freezeSim(true)
        await new Promise((r) => setTimeout(r, 600))
      }, m)
      await page.screenshot({ path: path.join(OUT || '.', `page-${m.id}-${SIZE}.jpg`), type: 'jpeg', quality: 88 })
      await B(() => window.__bastions.freezeSim(false))
      continue
    }
    for (const stick of [0, 1]) {
      const got = await B((q) => window.__ride(q), { id: m.id, film: OUT ? m.film : null, stick })
      const cm = (x) => `${Math.round(x * 100)} cm`
      const how = `${m.id}${stick ? ', running on' : ''}:`
      say(`${how} no jump down in one frame`, !!got && got.pulled < 0.16, got ? cm(got.pulled) : 'no body found')
      say(`${how} the boots are down when the ride is over`, !!got && got.hangs < 0.24, got ? `lower ankle ${cm(got.hangs)} over the ground (10 is standing)` : '')
      if (OUT && got) fs.writeFileSync(path.join(OUT, `${m.id}-${stick}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
