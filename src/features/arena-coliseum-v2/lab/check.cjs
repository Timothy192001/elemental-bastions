// The coliseum in the built game (npm run build first): PASS / FAIL and pictures.
// env: SIZE=1|2|3 (a side; default 1), SCREEN=880x496 | 844x390 | 390x844, QUALITY (low), TIME (a time of day), OUT=<folder>, ROOT (dist)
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
const team = Number(env.SIZE || 1)
const [width, height] = (env.SCREEN || '880x496').split('x').map(Number)
const touch = !!env.SCREEN && env.SCREEN !== '880x496'
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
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
    window.gl = { all: 0, tris: 0, made: [], ours: {} }
    const known = new WeakMap()
    const marks = { stone: /vStoneAt/, watchers: /aLimb/, banners: /aHang/, air: /uStir/ }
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
    for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const was = gl[n]
      gl[n] = function (...a) {
        window.gl.all++
        window.gl.tris += ((n.startsWith('drawArrays') ? a[2] : a[1]) / 3) * (n.endsWith('Instanced') ? a[a.length - 1] : 1)
        const name = known.get(now)
        if (name) window.gl.ours[name] = (window.gl.ours[name] || 0) + 1
        return was.apply(this, a)
      }
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  }, env.QUALITY || 'low')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of `s` seconds; what the last one drew */
  const frames = (n, s = 1 / 30) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    let last = null
    const f = () => { last = { all: window.gl.all, tris: Math.round(window.gl.tris), ...window.gl.ours }; window.gl.all = window.gl.tris = 0; window.gl.ours = {}; if (k-- > 0) requestAnimationFrame(f); else { window.pace = 0; go(last) } }
    requestAnimationFrame(f)
  }), [n, s])
  const four = (f) => ['stone', 'watchers', 'banners', 'air'].every((k) => f[k] === 1)
  const none = (f) => !f.stone && !f.watchers && !f.banners && !f.air
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('nothing in the menu', none(await frames(2)))
  const buttons = () => page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /ebcv|coliseum/i.test(b.className + b.id)).length)
  await page.evaluate(() => { window.pace = null })
  // through the menu, as a player does: the size is asked for when Start is pressed
  await page.evaluate(() => window.__bastions.menuMode('duel'))
  await page.evaluate(() => document.querySelector('.ebq-start').click())
  await page.waitForSelector(`.ebtm-card[data-size="${team}"]`, { state: 'attached' })
  await page.evaluate((n) => document.querySelector(`.ebtm-card[data-size="${n}"]`).click(), team)
  await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
  await page.evaluate((time) => { const h = window.__bastions; if (time) h.timeOfDay(time); h.skipIntro() }, env.TIME)
  await page.waitForFunction(() => window.__bastions.state === 'play', null, { polling: 100 })
  await page.evaluate(() => {
    const h = window.__bastions
    h.skipIntro(); h.stillFoes(999); h.freezeSim(true)
    for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
  })
  let f = await frames(4)
  say(`${team}v${team}: four draws of ours`, four(f), JSON.stringify(f))
  say('no button of ours', (await buttons()) === 0)
  await shot('play')
  const before = await page.evaluate(() => window.gl.made.length)
  const look = (from, to) => page.evaluate(([a, b]) => window.__bastions.pinCamera(a, b), [from, to])
  await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
  const views = { across: [[-4, 3.2, -20], [6, 4.5, 30]], gate: [[4, 2, 8], [38, 4.5, 0]], stand: [[12, 3, 12], [34, 6.5, 30]], tide: [[8, 2.6, -8], [34, 6, -32]], floor: [[0, 0.9, 26], [-20, 1.4, -10]], above: [[-46, 34, -46], [8, 0, 8]], box: [[14, 7, -20], [23, 2.5, -31]], fires: [[22, 5, 10], [38, 5.5, 6]], near: [[22, 5, 18], [31, 9, 27]] }
  const wanted = env.VIEWS ? env.VIEWS.split(',') : Object.keys(views)
  // (the duel's own camera work eases out from under a pinned view: a few frames each)
  if (env.OUT) for (const v of wanted) { await look(...views[v]); await frames(6, 0.1); await shot(v) }
  // knock out everybody on the other side
  const foes = await page.evaluate(() => { const h = window.__bastions; const mine = h.snapshot().element; return h.fighterSpots().filter((s) => s.f !== mine).map((s) => s.id) })
  say('the other side is there', foes.length === team, String(foes.length))
  await page.evaluate((ids) => { const h = window.__bastions; for (const id of ids) for (let i = 0; i < 12 && h.unit(id)?.alive; i++) h.labStrike(id, null, false, 400) }, foes)
  await page.evaluate((n) => { const h = window.__bastions; if (n < 2) for (let i = 0; i < 10 && h.duelInfo().phase === 'fight'; i++) h.advanceSim(0.05) }, team)
  await look(...views.stand)
  f = await frames(12, 0.08)
  say('a knockout: still four draws', four(f), JSON.stringify(f))
  await shot('knockout-stand')
  await look(...views.across)
  await frames(4, 0.08)
  await shot('knockout-across')
  const since = await page.evaluate((n) => window.gl.made.slice(n), before)
  say('nothing of ours was compiled in the fight', !since.some(Boolean), `${since.length} by the game itself`)
  await page.evaluate(() => { window.pace = null; const h = window.__bastions; h.pinCamera(null); h.freezeSim(false); h.pauseAction('quit') })
  await frames(2)
  say('gone with the match', none(await frames(2)))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
