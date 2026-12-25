// The feature in the built game (npm run build first): PASS / FAIL and pictures, one part of it in about a minute.
// env: FACTION (flame), PART (blow; dodge, charge, move (an element move, with MODE=trial2), city (at the practice dummy)),
// MODE (duel; trial, trial2, stand), PHONE=844x390 / 390x844, SIZE (640x400), QUALITY (low), OUT=<folder>, ROOT (dist)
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
const faction = env.FACTION || 'flame'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const [width, height] = (env.PHONE || env.SIZE || '640x400').split('x').map(Number)
const mode = env.MODE || 'duel'
const part = env.PART || 'blow'
const quality = env.QUALITY || 'low'
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${faction} ${part === 'city' ? 'city' : `${mode} ${part}`}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q]) => {
    // our own clock: a frame is as long as we say, and none comes while we look (one of no length at all is not a frame)
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf(function on(now) {
      if (window.pace === 0) return raf(on)
      if (now !== was) t = window.pace === null ? Math.max(t, now) : t + window.pace
      was = now
      go(t)
    })
    // our draws, known by the shader's own attribute; and how often its program is made
    const gl = WebGL2RenderingContext.prototype
    window.gl = { ours: 0, corners: 0, mine: 0 }
    const source = gl.shaderSource
    gl.shaderSource = function (sh, text) { if (text.includes('attribute') && text.includes('aWay') && text.includes('aLook')) window.gl.mine++; return source.call(this, sh, text) }
    const mine = new WeakMap()
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    const draw = gl.drawElements
    gl.drawElements = function (...a) {
      if (now && !mine.has(now)) mine.set(now, this.getAttribLocation(now, 'aWay') >= 0 && this.getAttribLocation(now, 'aLook') >= 0)
      if (now && mine.get(now)) { window.gl.ours++; window.gl.corners = Math.max(window.gl.corners, a[1]) }
      return draw.apply(this, a)
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** `n` frames of 1/60 s; the most of our draws in one of them, the most corners */
  const frames = (n, s = 1 / 60) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    window.gl.corners = 0
    let [draws, shown] = [0, 0]
    const f = () => {
      draws = Math.max(draws, window.gl.ours)
      if (window.gl.ours) shown++
      window.gl.ours = 0
      if (k-- > 0) requestAnimationFrame(f)
      else { window.pace = 0; go({ draws, shown, corners: window.gl.corners }) }
    }
    window.gl.ours = 0
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}-${faction}.jpg`), type: 'jpeg', quality: 90 })
  }

  const wait = (go) => page.waitForFunction(go, null, { polling: 200 })
  /** The start's own program, and not one more. */
  const once = async () => { const n = await page.evaluate(() => window.gl.mine); say('its one program was made before the first blow', n === 1 || n === before, `${before} -> ${n}`) }
  let before = 0
  /** `n` looks, `k` frames apart */
  const watch = async (name, n, k, s) => {
    const most = { draws: 0, shown: 0, corners: 0 }
    for (let i = 0; i < n; i++) {
      const f = await frames(k, s)
      if (f.shown && env.OUT) await shot(`${name}${String(i).padStart(2, '0')}`)
      Object.assign(most, { draws: Math.max(most.draws, f.draws), shown: most.shown + f.shown, corners: Math.max(most.corners, f.corners) })
    }
    return most
  }
  let f

  if (part !== 'city') {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow', stand: 'ruined-plain' }[mode]
    await page.evaluate(([e, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: e === 'fire' ? 'earth' : 'fire', rounds: 3, standoff: false, dojo: null } }) }, [element, mode, map])
    await wait(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && ['play', 'intro'].includes(window.__bastions.snapshot().state) })
    // (the fly-in ends on a drawn frame, and a round opens only when its count is over)
    await page.evaluate(() => window.__bastions.skipIntro())
    await frames(4)
    await page.evaluate(() => {
      const h = window.__bastions
      h.skipIntro()
      for (let i = 0; i < 40 && (i < 6 || (h.duelInfo().active && h.duelInfo().phase !== 'fight')); i++) h.advanceSim(0.25)
      h.stillFoes(999)
      const foe = h.nearestFoe()
      if (foe) { h.warp(foe.x + 1.5, foe.z); h.hold({ yaw: -Math.PI / 2 }) }
    })
    const cam = () => page.evaluate(() => {
      const h = window.__bastions
      const p = h.punchInfo()
      const g = h.groundHere(p.x, p.z)
      const y = typeof g === 'number' ? g : g.y ?? 0
      h.pinCamera([p.x + 0.9, y + 1.5, p.z + 2.9], [p.x - 0.4, y + 1.05, p.z])
    })
    await cam()
    await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf] { visibility: hidden !important }' })
    await frames(10, 1 / 5)
    f = await frames(4)
    before = await page.evaluate(() => window.gl.mine)
    say('no draw while the hero stands', f.draws === 0, JSON.stringify(f))
    if (part === 'blow') {
      await page.evaluate(() => window.__bastions.hold({ attack: true }))
      f = await watch(`${mode}-blow`, 10, 5)
      say('blows trail, in one draw', f.draws === 1 && f.shown > 10 && f.corners > 100, JSON.stringify(f))
      await once()
      await page.evaluate(() => window.__bastions.hold({ attack: false }))
      await page.evaluate(() => window.__bastions.playOut(1.5))
      f = await frames(3)
      say('gone after them', f.draws === 0, JSON.stringify(f))
    } else if (part === 'dodge') {
      await page.evaluate(() => window.__bastions.hold({ forward: 1 }))
      await frames(8, 1 / 20)
      f = await frames(3)
      say('a run draws nothing', f.draws === 0, JSON.stringify(f))
      await cam()
      await page.evaluate(() => window.__bastions.act('dodge'))
      f = await watch(`${mode}-dodge`, 5, 4)
      say('a dodge trails', f.draws === 1, JSON.stringify(f))
      await once()
    } else if (part === 'charge') {
      // (the first move of the page, its button held)
      await page.keyboard.down('Digit1')
      await page.evaluate(() => window.__bastions.playOut(0.8, 1 / 60))
      await frames(1)
      const w = await page.evaluate(() => document.querySelector('.ebch-n')?.textContent)
      say('the button charges', parseInt(w) > 20, w)
      await page.keyboard.up('Digit1')
      f = await watch(`${mode}-charge`, 8, 4)
      say('the charged move trails', f.draws === 1 && f.shown > 10, JSON.stringify(f))
      await once()
    } else {
      await page.evaluate((id) => window.__bastions.trial2Force('me', id, true), { fire: 'fire-ball', water: 'water-jet', earth: 'slab-shot', air: 'air-push' }[element])
      f = await watch(`${mode}-move`, 10, 5)
      say('an element move trails', f.draws === 1 && f.shown > 5, JSON.stringify(f))
      await once()
    }
    await page.evaluate(() => { const h = window.__bastions; h.pinCamera(null); h.pauseAction('quit') })
    await frames(2)
    f = await frames(2)
    say('and gone with the match', f.draws === 0)
  } else {
    await page.evaluate((q) => { window.__bastions.openCity(undefined, { quality: q, time: 'midday' }) }, quality)
    await wait(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) })
    // (the practice dummy: the walker itself neither strikes nor dodges)
    const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
    await page.evaluate(() => { const h = window.__bastions; h.cityHold(true); h.cityWarp(21.9, -15.4, Math.PI / 2); h.cityRun(0.3, true) })
    await page.keyboard.down('e')
    await run(0.1)
    await page.keyboard.up('e')
    await run(0.5, true)
    await page.addStyleTag({ content: '.ebct-root > :not(canvas) { opacity: 0 !important }' })
    await page.evaluate(() => window.__bastions.cityView([21.5, 1.6, -13.3], [22.3, 1.1, -15.4]))
    const drawn = async (n, name) => {
      const most = { draws: 0, shown: 0 }
      for (let i = 0; i < n; i++) {
        await page.evaluate(() => { window.gl.ours = 0 })
        await run(1 / 30, true)
        const d = await page.evaluate(() => window.gl.ours)
        most.draws = Math.max(most.draws, d)
        if (d) { most.shown++; await shot(`${name}${String(i).padStart(2, '0')}`) }
      }
      return most
    }
    f = await drawn(3, 'city-still')
    before = await page.evaluate(() => window.gl.mine)
    say('no draw while the hero stands', f.draws === 0, JSON.stringify(f))
    await page.keyboard.down('j')
    f = await drawn(24, 'city')
    await page.keyboard.up('j')
    say('blows on the practice dummy trail, in one draw', f.draws === 1 && f.shown > 4, JSON.stringify(f))
    await once()
    await page.evaluate(() => { window.pace = null; window.__bastions.closeCity() })
    f = await frames(2)
    say('gone with the city', f.draws === 0)
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 5).join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
