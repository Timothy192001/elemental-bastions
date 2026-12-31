// Does a mouth move with the voice in the built game (npm run build first)? PASS / FAIL, about a minute, most of it loading.
//   OUT=<folder> node src/features/voiced-mouth/lab/check.cjs
// env: EL=fire|water|earth|air (whose face), ROOT=<folder> (dist; a build from before shows what it was), OUT=<folder> for the strip of a
// "Charge!" and the page at 844x390 and 390x844. The sound card's clock is turned by hand here, one sixtieth a picture.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'fire', ROOT = 'dist', OUT } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 150 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text()) ? errors.push(m.text().slice(0, 300)) : 0)
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    const Real = window.AudioContext
    const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime').get
    window.__clock = null
    window.AudioContext = class extends Real {
      get currentTime() { return window.__clock ?? real.call(this) }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.touchscreen.tap(2, 2) // (the sound card wakes at a touch)
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, EL === 'earth' ? 'water' : 'earth'])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 200 })
  if (OUT) await page.setViewportSize({ width: 480, height: 480 })
  const got = await B(async ({ film }) => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.freezeSim(true)
    H.filmLook(true)
    H.stillFoes(999, true)
    H.setQuality('medium')
    window.__clock = 1000
    const tick = (n = 1) => {
      for (let i = 0; i < n; i++) {
        window.__clock += 1 / 60
        H.playOut(1 / 60 - 1e-5, 1 / 60)
      }
    }
    H.warp(0, 4)
    H.warpFoe(0, 13)
    H.hold({ yaw: 0 })
    tick(60)
    // (a face is put on the hero in the page's own frames, where they stand by then)
    for (let i = 0; i < 5; i++) await new Promise((r) => requestAnimationFrame(r))
    tick(60)
    // the hero's own skin: the one that stands where they stand
    const at = H.duelInfo().player
    const skins = []
    H.debug().scene.traverse((o) => { if (o.isSkinnedMesh && /^Skin/.test(o.name) && o.visible) skins.push(o) })
    const place = (o) => { const e = o.skeleton.bones[0].matrixWorld.elements; return Math.hypot(e[12] - at.x, e[14] - at.z) }
    const skin = skins.sort((a, b) => place(a) - place(b))[0]
    /** how far the chin and the lower lip are down from where they were (mm): the most of any point of the middle of the face */
    const p = () => skin.geometry.attributes.position
    const rest = Float32Array.from(p().array)
    const down = () => {
      const a = p().array
      let d = 0
      for (let i = 0; i < a.length; i += 3) if (Math.abs(rest[i]) < 0.02 && rest[i + 2] > 0.04) d = Math.max(d, rest[i + 1] - a[i + 1])
      return d * 1000
    }
    const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]
    const shots = []
    const say = (shoot) => {
      const rows = []
      for (let i = 0; i < 60; i++) {
        tick()
        rows.push(+down().toFixed(1))
        if (!shoot || i % 5 !== 1 || shots.length >= 10) continue
        const q = H.duelInfo().player
        H.pinCamera([q.x + 0.3, 1.6, q.z + 0.75], [q.x - 0.03, 1.58, q.z + 0.1])
        H.frameCost(1, false, H.filmClock())
        const s = Math.min(c.width, c.height) * 0.5 // (the face alone)
        const shot = document.createElement('canvas')
        shot.width = shot.height = 260
        shot.getContext('2d').drawImage(c, (c.width - s) / 2, (c.height - s) / 2, s, s, 0, 0, 260, 260)
        shots.push(shot)
      }
      H.pinCamera(null)
      return rows
    }
    const quiet = say(false)
    // (the recordings come a moment after the first touch: until then nobody is heard)
    const heard = H.voiceInfo().shouts
    let spoke = 0
    for (let i = 0; i < 100 && !spoke; i++) {
      if (i) await new Promise((r) => setTimeout(r, 200))
      H.callOrder('charge')
      spoke = H.voiceInfo().shouts - heard
    }
    const charge = say(film)
    tick(90)
    const after = Math.max(...say(false))
    let strip = ''
    if (film) {
      const sheet = document.createElement('canvas')
      sheet.width = 260 * shots.length
      sheet.height = 260
      shots.forEach((s, k) => sheet.getContext('2d').drawImage(s, 260 * k, 0))
      strip = sheet.toDataURL('image/jpeg', 0.92)
    }
    return { spoke, quiet: Math.max(...quiet), charge, after, strip }
  }, { film: !!OUT })
  say('the hero is heard', got.spoke > 0, `${got.spoke} shout`)
  const wide = Math.max(...got.charge)
  say('the mouth opens with it', wide > got.quiet + 3, `${wide} mm, ${got.quiet} mm while nothing is said`)
  // hills: from under a third of the widest to over two thirds of it
  let hills = 0
  let low = true
  for (const v of got.charge) {
    if (low && v > wide * 0.66) { hills++; low = false }
    if (v < wide * 0.4) low = true
  }
  say('and is shut again after it', got.after < got.quiet + 1, `${got.after} mm`)
  console.log('openings:', hills, '| mm, 60 a second:', got.charge.join(' '))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `strip-${EL}.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
    for (const size of ['844x390', '390x844']) {
      const [width, height] = size.split('x').map(Number)
      await page.setViewportSize({ width, height })
      await B(async () => {
        window.__bastions.filmLook(false)
        for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
      })
      await page.screenshot({ path: path.join(OUT, `page-${EL}-${size}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
