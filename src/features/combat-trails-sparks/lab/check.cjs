// The feature in the built game (npm run build first): PASS / FAIL and pictures.
// env: MODE (depth; conquest, stand: all of ours; duel, trial2, siege...: ribbons behind thrown moves alone), FACTION (flame),
// FOE (tide), PHONE=1 (844x390) or PHONE=upright (390x844), QUALITY (medium), CALM=1 (Reduce Motion), HUD=1 (the page is left
// on the pictures), PART (all; thrown, blows, chain, foes: one of them alone, 1-2 minutes each), MOVE=<id>, OUT=<folder>, ROOT (dist), OFF=1 (ours is not drawn: whose is what the picture shows?)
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
const mode = env.MODE || 'depth'
const whole = ['conquest', 'stand', 'depth'].includes(mode)
const THROWN = env.MOVE ? [env.MOVE] : { stone: ['slab-shot'], flame: ['fire-ball'], tide: ['tidal-rush', 'ice-spikes'], gale: ['air-blade'] }[faction()]
const MAPS = { conquest: 'bastions', stand: 'ruined-plain', depth: 'bastions', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow', siege: 'bastions', assault: 'hollow-citadel' }
function faction() { return env.FACTION || 'flame' }
const foe = env.FOE || 'tide'
const size = env.PHONE === 'upright' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 720, height: 450 }
const part = (n) => !env.PART || env.PART === n
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${mode} ${faction()}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q, off, calm]) => {
    // our own clock: every frame as long as we say, or none at all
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
    window.ours = { bursts: 0, trails: 0, corners: 0 }
    const link = gl.linkProgram
    window.ours.names = []
    const names = new WeakMap()
    gl.linkProgram = function (p) {
      const n = (this.getAttachedShaders(p) || []).map((q) => (/SHADER_NAME (\S+)/.exec(this.getShaderSource(q)) || [])[1]).find(Boolean) || '?'
      window.ours.names.push(n)
      names.set(p, n)
      return link.call(this, p)
    }
    let now = null
    const use = gl.useProgram
    gl.useProgram = function (p) { now = p; return use.call(this, p) }
    const which = () => ({ 'combat-trails-bursts': 'bursts', 'combat-trails-ribbons': 'trails' })[now && names.get(now)]
    for (const n of ['drawElements', 'drawElementsInstanced']) {
      const draw = gl[n]
      gl[n] = function (...a) {
        const k = which()
        if (k) window.ours[k]++
        if (k && off) return
        if (k === 'trails') window.ours.corners = Math.max(window.ours.corners, a[1])
        return draw.apply(this, a)
      }
    }
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: calm }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction(), env.QUALITY || 'medium', !!env.OFF, !!env.CALM])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const step = (what) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), '    ', what)
  step('menu')
  /** ours must have been made behind the loading screen (again for a map with other lights); the game's own are only told */
  const compiled = async (since) => {
    const names = await page.evaluate(() => window.ours.names)
    const mine = (n) => /^combat-trails-/.test(n)
    const [before, after] = [names.slice(0, since), names.slice(since)]
    say('ours are made before the fight, none in it', new Set(before.filter(mine)).size === 2 && !after.some(mine), `${before.filter(mine).length} before; since: ${after.join(', ') || 'none'}`)
  }
  const programs = () => page.evaluate(() => window.ours.names.length)
  /** `n` frames of `s` seconds: the most draws of ours in one, and in how many there were any */
  const frames = (n, s = 1 / 60) => page.evaluate(([k, s]) => new Promise((go) => {
    window.pace = s * 1000
    const o = window.ours
    const most = { bursts: 0, trails: 0, trailed: 0, corners: 0 }
    o.bursts = o.trails = o.corners = 0
    const f = () => {
      most.bursts = Math.max(most.bursts, o.bursts)
      most.trails = Math.max(most.trails, o.trails)
      if (o.trails) most.trailed++
      o.bursts = o.trails = 0
      if (k-- > 0) requestAnimationFrame(f)
      // (as good as still: a frame of no length at all leaves the opponent of Trial 2 at no place: 0 / 0)
      else { window.pace = 0.01; most.corners = o.corners; go(most) }
    }
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${faction()}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  const bare = () => env.HUD || page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf], [class^=ebsg] { visibility: hidden !important }' })
  /** `n` looks, `k` frames apart, with a picture of each in which something of ours shows */
  const watch = async (name, n, k, first = async () => {}) => {
    const most = { bursts: 0, trails: 0, trailed: 0, corners: 0 }
    for (let i = 0; i < n; i++) {
      await first()
      const f = await frames(k)
      if (f.bursts || f.trailed || env.OFF) await shot(`${name}${String(i).padStart(2, '0')}`)
      for (const w of ['bursts', 'trails', 'corners']) most[w] = Math.max(most[w], f[w])
      most.trailed += f.trailed
    }
    return most
  }
  let f

  const h = (go, a) => page.evaluate(go, a)
  await h(([e, o, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, element: e, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: o, rounds: 3, standoff: false, dojo: null } }) }, [ELEMENT[faction()], ELEMENT[foe], mode, MAPS[mode]])
  await page.waitForFunction(() => { const b = window.__bastions, i = b.loadInfo(); return !i.up && !i.hold && ['intro', 'play'].includes(b.snapshot().state) }, null, { polling: 300 })
  step('loaded')
  await h(() => {
    const b = window.__bastions
    b.skipIntro()
    for (let i = 0; i < 40 && (b.snapshot().state !== 'play' || i < 4 || (b.duelInfo().active && b.duelInfo().phase !== 'fight')); i++) { b.advanceSim(0.25); b.skipIntro() }
    if (b.trial2Info().open === false) b.trial2Hold(true)
    // (Last Stand: until the first of a wave are out)
    if (b.snapshot().mode === 'stand') { b.standWave(2); for (let i = 0; i < 60 && !b.nearestFoe(); i++) { b.setHealth(1); b.advanceSim(0.25) } }
  })
  await bare()
  await frames(4)
  /** the player on open ground, whoever is nearest held still `ahead` metres before them; the camera beside the two */
  const SPOT = { conquest: [30, 0], stand: [14, 14], depth: [30, 0] }[mode]
  const pose = (ahead, first) => h(([ahead, at, first]) => {
    const b = window.__bastions
    if (first && at) b.warp(...at)
    b.setHealth(1)
    b.stillFoes(20)
    const { x, z } = b.snapshot().player
    b.warpFoe(x, z + ahead, true)
    b.hold({ yaw: 0 })
    const y = b.groundHere(x, z)
    const g = typeof y === 'number' ? y : (y && (y.y ?? y.ground ?? y.surface)) || 0
    b.pinCamera([x + 3.6 + ahead * 0.35, g + 2.1, z - 1.2], [x, g + 0.9, z + ahead * 0.55])
  }, [ahead, SPOT, first])
  const id = () => h(() => { const b = window.__bastions, n = b.nearestFoe(); return n && (n.id ?? b.duelInfo().foe?.id) })
  await pose(9, true)
  await frames(6)
  const made = await programs()

  // ---- what is thrown draws a ribbon, in every match ----
  if (part('thrown')) for (const move of THROWN) {
    await pose(9)
    await frames(3)
    await h((m) => window.__bastions.trial2Force('me', m, true), move)
    f = await watch(move, 9, 7)
    say(`${move} draws a ribbon, in one draw`, f.trails === 1 && f.trailed > 5, JSON.stringify(f))
    if (!whole) say('and nothing else of ours', f.bursts === 0)
    await frames(12, 1 / 20)
  }

  // ---- a blow, given and taken ----
  await pose(1.7)
  await frames(3)
  const strike = (share) => h(([n, s]) => { const b = window.__bastions, u = b.unit(n); return b.labStrike(n, null, false, Math.max(4, (u?.hp ?? 60) * s)) }, [target, share])
  const target = await id()
  if (part('blows')) await strike(0.4)
  if (part('blows')) f = await watch('hard', 5, 2)
  if (part('blows')) say(whole ? 'a hard blow throws sparks, in one draw' : 'sparks are left to those who have them', f.bursts === (whole ? 1 : 0), JSON.stringify(f))
  if (whole && part('blows')) {
    await frames(12, 1 / 20)
    await h(() => window.__bastions.hurtPlayer(window.__bastions.snapshot().mode === 'stand' ? 240 : 40, 4)) // (heroes there have six times the health)
    f = await watch('hurt', 3, 2)
    say('one on the player too', f.bursts === 1, JSON.stringify(f))
    await frames(20, 1 / 20)
    f = await watch('ring', 1, 2)
    say('its ring lies there a while', f.bursts === 1, JSON.stringify(f))
    await frames(45, 1 / 20)
    // (the others fight on round about, and may land one just now)
    for (let i = 0; i < 6; i++) if (!(f = await frames(3)).bursts) break; else await frames(12, 1 / 20)
    say('and is gone in time', f.bursts === 0, JSON.stringify(f))
  }
  if (whole && part('chain')) {
    // the player's own chain, by the button
    await pose(1.7)
    await h(() => window.__bastions.hold({ yaw: 0, attack: true }))
    f = await watch('chain', 9, 6, () => h(() => { const b = window.__bastions, p = b.snapshot().player; b.setHealth(1); b.warpFoe(p.x, p.z + 1.6, true) }))
    say('a chain throws sparks, in one draw', f.bursts === 1, JSON.stringify(f))
    await h(() => window.__bastions.hold({}))
  }
  if (whole && part('foes')) {
    // the others fight on by themselves until a striking limb has trailed
    const all = { trails: 0, trailed: 0, corners: 0 }
    await h(() => window.__bastions.stillFoes(0))
    for (let i = 0; i < 40 && all.trailed < 20; i++) {
      await h(() => { const b = window.__bastions; b.setHealth(1); const p = b.snapshot().player; const n = b.nearestFoe(); if (n && Math.hypot(n.x - p.x, n.z - p.z) > 3) b.warpFoe(p.x + 1, p.z + 1.6, true); if (!window.ours.trails) b.advanceSim(0.1) })
      f = await frames(4)
      if (f.trailed) await shot(`foe${String(i).padStart(2, '0')}`)
      all.trails = Math.max(all.trails, f.trails)
      all.trailed += f.trailed
      all.corners = Math.max(all.corners, f.corners)
    }
    say('a foe\'s limbs trail, in one draw', all.trails === 1 && all.trailed > 5, JSON.stringify(all))
  }
  await compiled(made)
  await h(() => { const b = window.__bastions; b.hold({}); b.pinCamera(null); b.pauseAction('quit') })
  await frames(3)
  f = await frames(3)
  say('nothing is left in the menu', !f.bursts && !f.trails, JSON.stringify(f))
  say('no errors', !errors.length, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
