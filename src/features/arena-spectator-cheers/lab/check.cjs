// The cheers in the built game (npm run build first): PASS / FAIL and pictures.
// env: SCREEN=880x496 | 844x390 | 390x844, QUALITY (low), TIME (a time of day), PARRY=0 (leaves the parry out), OUT=<folder>, ROOT (dist)
// Runs with other settings can go side by side.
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
const [width, height] = (env.SCREEN || '880x496').split('x').map(Number)
const touch = !!env.SCREEN && env.SCREEN !== '880x496'
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(touch ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 900)) })
  await page.addInitScript((q) => {
    // our own clock: frames as long as we say, or none
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    const gl = WebGL2RenderingContext.prototype
    window.gl = { made: [], ours: {} }
    const known = new WeakMap()
    const marks = { petals: /aPiece/, flags: /transformed\.y -= 6\.4/ }
    const link = gl.linkProgram
    gl.linkProgram = function (p) {
      const text = this.getAttachedShaders(p).map((x) => this.getShaderSource(x)).join('')
      const name = Object.keys(marks).find((k) => marks[k].test(text)) || ''
      known.set(p, name)
      window.gl.made.push(name)
      return link.call(this, p)
    }
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    for (const n of ['drawElementsInstanced']) {
      const was = gl[n]
      gl[n] = function (...a) {
        const name = known.get(now)
        if (name) window.gl.ours[name] = (window.gl.ours[name] || 0) + 1
        return was.apply(this, a)
      }
    }
    // the crowd's voice: the one looping source of four seconds
    window.voices = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (this.loop && Math.abs(this.buffer.duration - 4) < 1e-6) window.voices++
      return start.apply(this, a)
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of `s` seconds; what the last one drew of ours */
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    let last = null
    const f = () => { last = window.gl.ours; window.gl.ours = {}; if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; go(last) } }
    requestAnimationFrame(f)
  }), [n, s])
  const none = (f) => !f.petals && !f.flags
  const both = (f) => f.petals === 1 && f.flags === 1
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('nothing in the menu', none(await frames(2)))
  await page.evaluate(() => { window.pace = null })
  await page.evaluate(() => { void window.__bastions.startMode('fire', { mode: 'duel', map: 'ruined-plain', duel: { foe: 'water', rounds: 3, standoff: false, dojo: null } }) })
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
  await page.mouse.click(width / 2, height / 3)
  await page.evaluate((time) => { const h = window.__bastions; if (time) h.timeOfDay(time); h.skipIntro() }, env.TIME)
  await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 100 })
  await page.evaluate(() => {
    const h = window.__bastions
    h.skipIntro(); h.stillFoes(999); h.freezeSim(true)
    for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
  })
  // (the crowd's voice is made a piece a frame, some forty of them)
  let f = await frames(50)
  const made = await page.evaluate(() => window.gl.made.filter(Boolean))
  say('both shaders are made before the fight', made.includes('petals') && made.includes('flags'), made.join())
  say('quiet stands: nothing of ours is drawn', none(f), JSON.stringify(f))
  const before = await page.evaluate(() => window.gl.made.length)
  const buttons = () => page.evaluate(() => document.querySelectorAll('button').length)
  const had = await buttons()
  const hits = (n) => page.evaluate((k) => { const h = window.__bastions; const { id } = h.duelInfo().foe; for (let i = 0; i < k; i++) h.labStrike(id, 'fire', false, 0.5) }, n)
  await hits(3)
  f = await frames(3)
  say('three hits are no row yet', none(f), JSON.stringify(f))
  await hits(1)
  f = await frames(3)
  const row = await page.evaluate(() => window.__bastions.punchInfo().count.hits)
  say('the fourth is cheered', both(f) && row === 4, JSON.stringify([f, row]))
  const sound = await page.evaluate(() => { const a = window.__bastions.audioDebug(); return { state: a.ctxState, muted: a.muted, voices: window.voices } })
  say('the crowd is heard', sound.voices === 1, JSON.stringify(sound))
  await hits(16)
  await frames(14)
  await shot('row-of-twenty')
  say('no button more', (await buttons()) === had)
  const look = (from, to) => page.evaluate(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
  const hide = await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
  await look([6, 3.4, 6], [30, 8.5, 30])
  await frames(2)
  await hits(12)
  await frames(20)
  await shot('stand')
  f = await frames(95, 0.1)
  say('and quiet again', none(f), JSON.stringify(f))
  await shot('stand-quiet')
  if (env.PARRY !== '0') {
    // a real one: the foe fights, and the guard goes up at one moment after another until it is well timed
    await page.evaluate(() => { const h = window.__bastions; h.pinCamera(null); h.stillFoes(0) })
    const parried = await page.evaluate(() => {
      const h = window.__bastions
      const n = () => h.mixInfo().sounds['hit:parried/me'] || 0
      const mine = () => h.guardInfo().made.struck
      const was = n()
      for (let i = 0; i < 400; i++) {
        const d = h.duelInfo()
        if (d.phase !== 'fight') { h.advanceSim(0.25); continue }
        h.setHealth(1)
        if (Math.hypot(d.foe.x - d.player.x, d.foe.z - d.player.z) > 2.4) h.warpFoe(d.player.x, d.player.z + 1.8)
        h.hold({ block: true })
        h.advanceSim(0.2)
        h.hold({ block: false })
        if (n() > was) return { tries: i + 1, struck: mine() }
        h.advanceSim(0.3 + (i % 5) * 0.07)
        if (n() > was) return { tries: i + 1, late: true }
      }
      return null
    })
    f = await frames(3)
    say('a parry is cheered', !!parried && both(f), JSON.stringify([parried, f]))
    await page.evaluate(() => window.__bastions.stillFoes(999))
  }
  await page.evaluate(() => { const h = window.__bastions; for (let i = 0; i < 20 && h.duelInfo().foe.alive; i++) h.labStrike(h.duelInfo().foe.id, null, false, 400); for (let i = 0; i < 10 && h.duelInfo().phase === 'fight'; i++) h.advanceSim(0.05) })
  await look([6, 3.4, 6], [30, 8.5, 30])
  f = await frames(24)
  say('a knockout is cheered', both(f), JSON.stringify(f))
  await shot('knockout')
  const since = await page.evaluate((n) => window.gl.made.slice(n), before)
  say('nothing of ours was compiled in the fight', !since.some(Boolean), `${since.length} by the game itself`)
  await hide.evaluate((e) => e.remove())
  await page.evaluate(() => { window.pace = null; const h = window.__bastions; h.pinCamera(null); h.freezeSim(false); h.pauseAction('quit') })
  await frames(2)
  say('gone with the match', none(await frames(2)))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
