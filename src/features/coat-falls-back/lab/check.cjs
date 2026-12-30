// The hem of the player's coat in the built game (npm run build first), measured on the bones that are drawn: about four
// minutes of rough play in a duel (runs, stops, jumps, dodges, blows given and taken), the same for every build. PASS / FAIL,
// about a minute. The game's own frames are stepped by hand here and hardly any is painted, which is what makes it quick.
// `playOut` is no use for this: it leaves out `features.update`, and the coat's own layer then loses the hero.
//   node src/features/coat-falls-back/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), EL: fire | water | earth | air,
//   VIEW=WxH (844x390), TICKS (9000), OUT=<folder> for pictures: six frames from tick FILM on, and the page as the player sees it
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
const el = env.EL || 'fire'
const [width, height] = (env.VIEW || '844x390').split('x').map(Number)
const name = `${el}-${width}x${height}${env.BEFORE ? '-before' : ''}`
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok && !env.BEFORE) bad++
  console.log(env.BEFORE ? 'WAS ' : ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await (await browser.newContext({ viewport: { width: 105, height: 49 }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    // the game's frames, by hand once `__byHand` is called; nothing is painted while `paint` is off
    const later = window.requestAnimationFrame.bind(window)
    let [byHand, paint, clock, queue] = [false, true, 0, []]
    window.requestAnimationFrame = (f) => (byHand ? (queue.push(f), 0) : later((t) => { if (byHand) queue.push(f); else { clock = t; f(t) } }))
    window.__byHand = () => { byHand = true }
    const frame = () => {
      clock += 1000 / 60
      const now = queue
      queue = []
      for (const f of now) f(clock)
    }
    window.__frame = frame
    const gl = WebGL2RenderingContext.prototype
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = gl[k]
      gl[k] = function (...a) { if (paint) draw.apply(this, a) }
    }
    const H = () => window.__bastions
    const HEMS = ['hem_front_l', 'hem_back_l', 'hem_front_r', 'hem_back_r']
    let hems = null
    let rest = null
    const find = () => {
      const p = H().punchInfo()
      let hips = null
      for (const s of scenes) s.traverse((o) => {
        if (hips || o.name !== 'pelvis') return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        o.updateWorldMatrix(true, false)
        const e = o.matrixWorld.elements
        if (Math.hypot(e[12] - p.x, e[14] - p.z) < 0.6) hips = o
      })
      hems = HEMS.map((n) => hips?.getObjectByName(n))
      rest = hems.every(Boolean) && hems.map((b) => b.quaternion.clone())
      return !!rest
    }
    /** the furthest a hem is turned from where it hung at rest (degrees) */
    const off = () => Math.max(...hems.map((b, i) => b.quaternion.angleTo(rest[i]) * 57.3))
    window.__set = () => {
      H().hold({ yaw: 0 })
      H().warp(8, -8)
      H().warpFoe(8, 30)
      H().stillFoes(600, true)
      paint = false
      for (let i = 0; i < 90; i++) frame()
      return find()
    }
    /** rough play, a burst of moves and then a stop, over and over: one tick at each `next` */
    const play = (function* () {
      let seed = 1234
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      for (let n = 0; ; n++) {
        H().setHealth(1)
        H().duelHeal()
        const p = H().punchInfo()
        if (Math.abs(p.z) > 14 || Math.abs(p.x - 8) > 12) H().warp(8, -8)
        H().stillFoes(60, true)
        const o = { yaw: rnd() < 0.6 ? 0 : rnd() * 6.28 }
        const [way, what, long] = [rnd(), rnd(), 21 + rnd() * 30]
        if (n % 2 === 0) {
          if (way < 0.45) Object.assign(o, { forward: 1, sprint: true })
          else if (way < 0.65) o.forward = -1
          else if (way < 0.75) o.strafe = 1
          if (what < 0.15) H().act('jump')
          else if (what < 0.3) H().act('dodge')
          else if (what < 0.4) H().hurtPlayer(20, 7)
          else if (what < 0.6) o.attack = true
        }
        H().hold(o)
        for (let i = 0; i < long; i++) { frame(); yield }
      }
    })()
    window.__play = (ticks) => {
      paint = false
      const r = []
      for (let i = 0; i < ticks; i++) { play.next(); r.push(Math.round(off())) }
      return r
    }
    const canvas = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    window.__film = (shots, size, side) => {
      const out = document.createElement('canvas')
      out.width = size * shots
      out.height = size
      paint = true
      for (let k = 0; k < shots; k++) {
        const p = H().punchInfo()
        const y = H().groundHere(p.x, p.z).h
        const [c, s] = [Math.cos(p.yaw ?? 0), Math.sin(p.yaw ?? 0)]
        H().pinCamera([p.x + (c * 1.9 - s * 0.9) * side, y + 0.95, p.z - (s * 1.9 + c * 0.9) * side], [p.x, y + 0.75, p.z])
        play.next()
        out.getContext('2d').drawImage(canvas(), 0, 0, canvas().width, canvas().height, k * size, 0, size, size)
      }
      H().pinCamera(null)
      return out.toDataURL('image/jpeg', 0.92)
    }
    window.__paint = () => { paint = true; for (let i = 0; i < 20; i++) frame() }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((e) => { window.__bastions.startMode(e, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: e === 'fire' ? 'water' : 'fire', rounds: 3, standoff: false, dojo: null } }) }, el)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 80 && (H.snapshot().state !== 'play' || H.flow().countdown); i++) {
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
  })
  await B(() => window.__byHand())
  await page.waitForTimeout(300)
  const found = await B(() => window.__set())
  say('the coat was found', found)
  const film = +(env.FILM || 0)
  if (found && !(film && env.OUT)) {
    const rows = await B((n) => window.__play(n), +(env.TICKS || 9000))
    const over = rows.flatMap((v, i) => (v > 95 ? [i] : []))
    say('no hem turns inside out', !over.length, `${over.length} of ${rows.length} frames past 95 degrees, ${Math.max(...rows)} at most${over.length ? `, at ticks ${over.slice(0, 12).join(' ')}` : ''}`)
    say('it still swings', rows.filter((v) => v > 12).length > rows.length / 10, `past 12 degrees in ${Math.round((rows.filter((v) => v > 12).length / rows.length) * 100)}% of frames`)
  }
  if (env.OUT) {
    fs.mkdirSync(env.OUT, { recursive: true })
    if (film) {
      await B((n) => window.__play(n), film)
      await page.setViewportSize({ width: 320, height: 320 })
      await page.waitForTimeout(200)
      fs.writeFileSync(path.join(env.OUT, `${name}-strip.jpg`), Buffer.from((await B((side) => window.__film(6, 320, side), +(env.SIDE || 1))).split(',')[1], 'base64'))
    }
    await page.setViewportSize({ width, height })
    await B(() => window.__paint())
    await page.screenshot({ path: path.join(env.OUT, `${name}-page.jpg`), type: 'jpeg', quality: 88 })
  }
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
