// The feature in the built game (npm run build first): PASS / FAIL and pictures. A software renderer needs 3-5 minutes.
// env: FACTION (flame), FOE (tide), MODE (duel), MAP (ruined-plain), TIME (noon), MOVES (ids, comma between), QUALITY (medium),
// PHONE=1 (844x390) or PHONE=upright (390x844), OFF=1 (ours is not drawn: the same pictures without it), OUT=<folder>, ROOT (dist)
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
const ELEMENT = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const faction = env.FACTION || 'flame'
const foe = env.FOE || (faction === 'tide' ? 'flame' : 'tide')
const mode = env.MODE || 'duel'
const moves = env.MOVES ? env.MOVES.split(',') : { stone: ['slab-shot'], flame: ['fire-ball'], tide: ['tidal-rush'], gale: ['air-blade'] }[faction]
const size = env.PHONE === 'upright' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 640, height: 400 }
let bad = 0
const t0 = Date.now()
const secs = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(3)
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(secs(), ok ? 'PASS' : 'FAIL', `${mode} ${faction}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q, off]) => {
    // our own clock: every frame as long as we say
    const raf = window.requestAnimationFrame.bind(window)
    let [t, was] = [0, 0]
    window.pace = null
    window.requestAnimationFrame = (go) => raf((now) => {
      if (now !== was) t = window.pace === null ? now : t + window.pace
      was = now
      go(t)
    })
    // our two programs, known by name
    const gl = WebGL2RenderingContext.prototype
    const names = new WeakMap()
    window.ours = { linked: [], pieces: 0, trails: 0 }
    const { linkProgram, useProgram } = gl
    gl.linkProgram = function (p) {
      const n = (this.getAttachedShaders(p) || []).map((s) => (/SHADER_NAME (\S+)/.exec(this.getShaderSource(s)) || [])[1]).find(Boolean) || '?'
      window.ours.linked.push(n)
      names.set(p, n)
      return linkProgram.call(this, p)
    }
    let now = null
    gl.useProgram = function (p) { now = p; return useProgram.call(this, p) }
    for (const n of ['drawElements', 'drawElementsInstanced']) {
      const draw = gl[n]
      gl[n] = function (...a) {
        const k = { 'daylight-pieces': 'pieces', 'daylight-trails': 'trails' }[now && names.get(now)]
        if (k) window.ours[k]++
        if (!k || !off) draw.apply(this, a)
      }
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'medium', !!env.OFF])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const h = (go, a) => page.evaluate(go, a)
  /** `n` frames of `s` seconds: the most draws of ours in one of them */
  const frames = (n, s = 1 / 60) => h(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    const o = window.ours
    const most = { pieces: 0, trails: 0 }
    o.pieces = o.trails = 0
    const f = () => {
      for (const w of ['pieces', 'trails']) { most[w] = Math.max(most[w], o[w]); o[w] = 0 }
      if (k-- > 0) requestAnimationFrame(f)
      else { window.pace = 0.01; go(most) }
    }
    requestAnimationFrame(f)
  }), [n, s])
  await h(([e, o, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, element: e, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: o, rounds: 3, standoff: false, dojo: null } }) }, [ELEMENT[faction], ELEMENT[foe], mode, env.MAP || 'ruined-plain'])
  await page.waitForFunction(() => { const b = window.__bastions, i = b.loadInfo(); return !i.up && !i.hold && ['intro', 'play'].includes(b.snapshot().state) }, null, { polling: 300 })
  console.log(secs(), '     loaded')
  await h((time) => { window.__bastions.timeOfDay(time) }, env.TIME || 'noon')
  // past the fly-in and the count, until blows count
  for (let i = 0, on = false; i < 8 && !on; i++) {
    on = await h(() => {
      const b = window.__bastions
      const fights = () => b.snapshot().state === 'play' && (!b.duelInfo().active || b.duelInfo().phase === 'fight')
      b.skipIntro()
      for (let i = 0; i < 24 && !fights(); i++) b.advanceSim(0.25)
      return fights()
    })
    if (!on) await frames(1)
  }
  await h(() => { const b = window.__bastions; b.advanceSim(1); if (b.trial2Info().open === false) b.trial2Hold(true) })
  await page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf], [class^=ebsg] { visibility: hidden !important }' })
  await frames(3)
  const made = await h(() => window.ours.linked.length)
  await frames(1)
  console.log(secs(), '     fighting', await h(() => JSON.stringify([window.__bastions.snapshot().state, window.__bastions.duelInfo().phase])))
  for (const move of moves) {
    // the player on open ground, the foe held still before them, the camera beside the two
    await h(() => {
      const b = window.__bastions
      b.setHealth(1)
      b.stillFoes(20)
      const { x, z } = b.snapshot().player
      b.warpFoe(x, z + 6.5, true)
      b.hold({ yaw: 0 })
      const y = b.groundHere(x, z)
      const g = typeof y === 'number' ? y : (y && (y.y ?? y.ground ?? y.surface)) || 0
      b.pinCamera([x + 5.6, g + 3.3, z + 0.2], [x, g + 0.7, z + 3.4])
    })
    await frames(2)
    await h((m) => window.__bastions.trial2Force('me', m, true), move)
    const most = { pieces: 0, trails: 0 }
    // (until it has landed: the wind-up is over quickly, what flies is looked at closely)
    for (let i = 0, seen = 0; i < 40 && seen < 7; i++) {
      const f = await frames(seen ? 3 : 2, seen ? 1 / 50 : 1 / 30)
      most.pieces = Math.max(most.pieces, f.pieces)
      most.trails = Math.max(most.trails, f.trails)
      if (!f.pieces && !f.trails) continue
      if (env.OUT) {
        fs.mkdirSync(env.OUT, { recursive: true })
        await page.screenshot({ path: path.join(env.OUT, `${faction}-${move}-${seen}${env.OFF ? '-off' : ''}.jpg`), type: 'jpeg', quality: 90 })
      }
      seen++
    }
    say(`${move}: trail, sparks and marks, in one draw each`, most.pieces === 1 && most.trails === 1, JSON.stringify(most))
  }
  const linked = await h(() => window.ours.linked)
  const mine = (n) => /^daylight-/.test(n)
  const since = linked.slice(made)
  // (when the game's lights change in number it builds every program of the scene again, ours among them)
  const all = since.includes('crowd')
  if (all) console.log(secs(), `     the game built its whole scene's programs again (${since.length}), with this feature or without`)
  say('both programs are made before the fight, none in it for our sake', new Set(linked.slice(0, made).filter(mine)).size === 2 && (all || !since.some(mine)), since.filter(mine).join(', '))
  await h(() => { const b = window.__bastions; b.hold({}); b.pinCamera(null); b.pauseAction('quit') })
  await frames(2)
  const left = await frames(2)
  say('nothing is left in the menu', !left.pieces && !left.trails, JSON.stringify(left))
  say('no errors', !errors.length, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
