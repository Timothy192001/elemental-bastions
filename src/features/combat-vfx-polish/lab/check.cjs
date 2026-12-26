// The feature in the built game (npm run build first): PASS / FAIL and pictures.
// env: MODE (duel; trial, trial2, siege), FACTION (the player's; flame), FOE (tide), PHONE=1 (844x390) or PHONE=upright (390x844),
// QUALITY (medium), OUT=<folder>, ROOT (dist), OFF=1 (ours is not drawn: whose is what the picture shows?)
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
const mode = env.MODE || 'duel'
const faction = env.FACTION || 'flame'
const foe = env.FOE || 'tide'
const size = env.PHONE === 'upright' ? { width: 390, height: 844 } : env.PHONE ? { width: 844, height: 390 } : { width: 720, height: 450 }
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), ok ? 'PASS' : 'FAIL', `${mode} ${faction}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', ...(env.PHONE ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(170000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([f, q, off]) => {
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
    const which = () => ({ 'combat-vfx-bursts': 'bursts', 'combat-vfx-trails': 'trails' })[now && names.get(now)]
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
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'medium', !!env.OFF])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const step = (what) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(3), '    ', what)
  step('menu')
  /** ours must have been made behind the loading screen (again for a map with other lights); the game's own are only told */
  const compiled = async (since) => {
    const names = await page.evaluate(() => window.ours.names)
    const mine = (n) => /^combat-vfx/.test(n)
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
      // (as good as still: a frame of no length at all leaves the opponent of Trial 2 at no place: 0 / 0 in bending-fight.ts)
      else { window.pace = 0.01; most.corners = o.corners; go(most) }
    }
    requestAnimationFrame(f)
  }), [n, s])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${mode}-${faction}-${n}.jpg`), type: 'jpeg', quality: 90 })
  }
  const bare = () => page.addStyleTag({ content: '#hud, #hud *, body > button, #touch, .ebe, [class^=ebhf], [class^=ebsg] { visibility: hidden !important }' })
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

  if (mode === 'siege') {
    await page.evaluate(([a, b]) => void window.__bastions.startSiege('attacker', a, b), [faction, foe])
    await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300 })
    step('siege loaded')
    // (the walk-up may be skipped once it has run for a second; between two calls the clock all but stands still)
    for (let i = 0; i < 30 && (await page.evaluate(() => { window.__bastions.siegeSkip(); return window.__bastions.snapshot().state })) !== 'play'; i++) await frames(6, 1 / 20)
    step('siege on')
    // on until somebody of theirs is out in the open, and the hero before them
    const met = await page.evaluate(() => {
      const h = window.__bastions
      h.siegeMatch().command({ command: 'shield-march', lane: 'center' })
      for (let i = 0; i < 80; i++) {
        h.advanceSim(1)
        h.setHealth(1)
        const at = h.siegeMatch().heroTargets('attacker')
        const t = at.find((q) => !q.thing) || (i > 40 && at.find((q) => q.thing))
        if (t) { h.warp(t.x, t.z - t.r - 1.1); h.hold({ yaw: 0 }); return { thing: t.thing, x: t.x, z: t.z } }
      }
      return null
    })
    say('something to strike', !!met, JSON.stringify(met))
    const over = () => page.evaluate(() => { const h = window.__bastions; h.setHealth(1); const { x, z } = h.siegeMatch().hero; h.pinCamera([x + 3, 2.9, z - 2.2], [x, 0.5, z + 1]) })
    await over()
    await bare()
    await frames(2)
    const made = await programs()
    await page.evaluate(() => window.__bastions.hold({ yaw: 0, attack: true }))
    f = await watch('chain', 16, 6, over)
    say('the hero\'s blows throw sparks, in one draw', f.bursts === 1, JSON.stringify(f))
    say('soldiers\' hands trail, in one draw', f.trails === 1, JSON.stringify(f))
    await compiled(made)
    await page.evaluate(() => { const h = window.__bastions; h.hold({}); h.pauseAction('quit') })
  } else {
    const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([e, o, m, map]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe: o, rounds: 3, standoff: false, dojo: null } }) }, [ELEMENT[faction], ELEMENT[foe], mode, map])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && window.__bastions.duelInfo().active }, null, { polling: 300 })
    await page.evaluate(() => {
      const h = window.__bastions
      h.skipIntro()
      for (let i = 0; i < 40 && h.duelInfo().phase !== 'fight'; i++) h.advanceSim(0.25)
    })
    const cam = () => page.evaluate(() => {
      const { player: p, foe: o } = window.__bastions.duelInfo()
      const [x, z] = [(p.x + o.x) / 2, (p.z + o.z) / 2]
      const d = Math.hypot(o.x - p.x, o.z - p.z) || 1
      const [sx, sz] = [(o.z - p.z) / d, -(o.x - p.x) / d]
      window.__bastions.pinCamera([x + sx * 3.4, 1.7, z + sz * 3.4], [x, 1, z])
    })
    await bare()
    await page.evaluate(() => { const h = window.__bastions; h.stillFoes(1); const d = h.duelInfo(); h.warpFoe(d.player.x, d.player.z + 1.7); h.hold({ yaw: 0 }) })
    await cam()
    f = await frames(20)
    const made = await programs()
    // a hard blow by the hook that strikes for the player
    await page.evaluate(() => { const h = window.__bastions; const { id, maxHp } = h.duelInfo().foe; h.labStrike(id, null, false, maxHp * 0.4) })
    f = await watch('hard', 4, 2)
    say('a hard blow throws sparks, in one draw', f.bursts === 1, JSON.stringify(f))
    await compiled(made)
    await page.evaluate(() => window.__bastions.hurtPlayer(30, 4))
    f = await watch('hurt', 3, 2)
    say('one on the player too', f.bursts === 1, JSON.stringify(f))
    f = await frames(60)
    f = await frames(3)
    say('and they are gone', f.bursts === 0, JSON.stringify(f))
    // the foe fights on by itself until its limbs have trailed
    const all = { trails: 0, trailed: 0, corners: 0 }
    for (let i = 0; i < 30 && all.trailed < 24; i++) {
      await page.evaluate(() => { const h = window.__bastions; h.setHealth(1); if (!window.ours.trails) h.advanceSim(0.1) })
      await cam()
      f = await frames(3)
      if (f.trailed) await shot(`foe${String(i).padStart(2, '0')}`)
      all.trails = Math.max(all.trails, f.trails)
      all.trailed += f.trailed
      all.corners = Math.max(all.corners, f.corners)
    }
    say('the opponent\'s limbs trail, in one draw', all.trails === 1 && all.trailed > 5, JSON.stringify(all))
    await page.evaluate(() => { const h = window.__bastions; h.pinCamera(null); h.pauseAction('quit') })
  }
  await frames(3)
  f = await frames(3)
  say('nothing is left in the menu', !f.bursts && !f.trails, JSON.stringify(f))
  say('no errors', !errors.length, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
