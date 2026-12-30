// The kicks that carry their fighter in, in the built game (npm run build first): the player of a duel, measured on the bones that
// are drawn. PASS / FAIL, about a minute, most of it the game loading.
//   node src/features/kick-leap-in/lab/check.cjs
// env: SIDE fire | air, ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), VIEW=WxH (844x390),
//   OUT=<folder> for pictures: a strip of each kick from the side, and the page as it is played
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const side = env.SIDE || 'fire'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${side}-${width}x${height}${env.BEFORE ? '-before' : ''}`
/** the kicks, at most how much of the way in is left on the floor (cm), and the first picture of the strip (tick) */
const KICKS = side === 'fire' ? [['fire-roundhouse', 25, 13], ['fire-axe', 25, 26]] : [['air-crescent', 25, 22], ['air-double', 25, 24]]
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 250, height: 250 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeleton is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__ready = async () => {
      const H = window.__bastions
      // (some features go by the frames that are drawn)
      H.filmLook(false)
      H.pinCamera(null)
      H.hold({ yaw: 0 })
      for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r))
      H.filmLook(true)
      H.stillFoes(999, true)
      H.duelHeal()
      H.warp(6, -14)
      H.warpFoe(6, -10)
      H.playOut(1.2, 1 / 60)
    }
    /** one kick at a foe 4 m away, tick by tick; `from`: ten pictures of it, from that tick on */
    window.__kick = (id, from) => {
      const H = window.__bastions
      const at = H.snapshot().player
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - at.x, e[14] - at.z) < 0.7) hips = o
      })
      if (!hips) return null
      const balls = ['ball_l', 'ball_r'].map((n) => hips.getObjectByName(n))
      const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
      const sheet = document.createElement('canvas')
      sheet.width = 2000
      sheet.height = 250
      const got = { slid: 0, most: 0, sink: 0, went: 0, strip: '' }
      let last = null
      let was = at
      H.trial2Force('me', id, true, 0, 1)
      for (let i = 0; i < 80; i++) {
        H.playOut(1 / 60 - 1e-5, 1 / 60)
        const p = H.snapshot().player
        const y = H.groundHere(p.x, p.z).h
        const now = balls.map((b) => { b.updateWorldMatrix(true, false); return [...b.matrixWorld.elements].slice(12, 15) })
        const pace = Math.hypot(p.x - was.x, p.z - was.z) * 60
        if (last) now.forEach((q, k) => {
          // (3 cm is the ball of a boot that stands)
          const up = q[1] - y - 0.03
          const go = Math.hypot(q[0] - last[k][0], q[2] - last[k][2])
          if (up < 0.025 && go * 60 > 1 && pace > 2.5) { got.slid += go * 100; got.most = Math.max(got.most, go * 60) }
          got.sink = Math.max(got.sink, -up * 100)
        })
        last = now
        was = p
        if (from !== undefined && i >= from && i < from + 10) {
          H.pinCamera([p.x + 3.1, y + 1.2, p.z + 0.5], [p.x, y + 0.95, p.z])
          H.frameCost(1, false, H.filmClock())
          sheet.getContext('2d').drawImage(c, (c.width * 25) / 250, 0, (c.width * 200) / 250, c.height, (i - from) * 200, 0, 200, 250)
        }
      }
      H.pinCamera(null)
      got.went = Math.hypot(was.x - at.x, was.z - at.z)
      if (from !== undefined) got.strip = sheet.toDataURL('image/jpeg', 0.92)
      return got
    }
  }, side === 'fire' ? 'flame' : 'gale')
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B((el) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: 'earth', rounds: 3, standoff: false, dojo: null } }), side)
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
  })
  if (env.OUT) fs.mkdirSync(env.OUT, { recursive: true })
  for (const [id, most, from] of KICKS) {
    await B(() => window.__ready())
    const r = await B(([id, from]) => window.__kick(id, from), [id, env.OUT ? from : undefined])
    if (!r) { say(`${id}: the body is found`, false); continue }
    say(`${id}: no boot slides on the way in`, r.slid < most, `${r.slid.toFixed(0)} cm along the floor, at most ${r.most.toFixed(1)} m/s; ${r.went.toFixed(2)} m gone; ${r.sink.toFixed(1)} cm into the floor`)
    if (env.OUT) fs.writeFileSync(path.join(env.OUT, `${name}-${id}.jpg`), Buffer.from(r.strip.split(',')[1], 'base64'))
  }
  if (env.OUT) {
    const [id, , from] = KICKS[1]
    await page.setViewportSize({ width, height })
    await B(() => window.__ready())
    await B(([id, t]) => {
      const H = window.__bastions
      H.trial2Force('me', id, true, 0, 1)
      H.playOut(t / 60 - 1e-5, 1 / 60)
      H.freezeSim(true)
      H.frameCost(1, false, H.filmClock())
    }, [id, from + 4])
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 500)); process.exit(1) })
