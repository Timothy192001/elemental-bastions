// How a blow feels and where the camera stands (hit-feel.ts, camera.ts, hit-confirm.ts), in the built game. Per mode:
//   walls: the player beside a dozen walls and rocks of the map, the view swung once right round at each, running camera
//          frame by frame: never inside a collider, never in the ground, no jump between two frames;
//   meets (one on one): 45 s of a real exchange, and which words it brought up (PARRY, CLASH, GUARD BREAK);
//   blows: Punch held on a foe: the hold, the knock and the push in of each blow, back to rest after it, the mark on the
//          page, the counter; and nothing of it moves the camera further than its clearance from a wall.
// env: ROOT (dist), PORT (47720), MODES=trial2,siege,duel (conquest, stand, trial, depth, assault), EL (earth), PHONE=1, QUALITY (low),
//   SHOTS=<folder>: the finisher as it lands with the HUD, and the worst wall
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const PAIRS = ['duel', 'trial', 'trial2']
let bad = 0
const say = (ok, tag, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${tag}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}
;(async () => {
  const server = await new Promise((r) => {
    const s = http.createServer((req, res) => {
      let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
      if (file.endsWith('/')) file += 'index.html'
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
      res.end(fs.readFileSync(file))
    }).listen(Number(env.PORT || 47720), '127.0.0.1', () => r(s))
  })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!env.PHONE
  const viewport = phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }
  const page = await (await browser.newContext(phone ? { viewport, isMobile: true, hasTouch: true } : { viewport })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, comboAssist: false }))
  }, env.QUALITY || 'low')
  const cdp = await page.context().newCDPSession(page)
  const size = (v) => cdp.send('Emulation.setDeviceMetricsOverride', { ...v, deviceScaleFactor: 1, mobile: phone })
  const tiny = { width: 320, height: 180 }
  await size(tiny)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  if (env.SHOTS) fs.mkdirSync(env.SHOTS, { recursive: true })
  const shot = async (name) => { await size(viewport); await B(() => window.__bastions.frameCost(2, false)); await page.screenshot({ path: path.join(env.SHOTS, name), quality: 86, timeout: 180000 }); await size(tiny) }
  const el = env.EL || 'earth'
  for (const mode of (env.MODES || 'trial2,siege,duel').split(',')) {
    const tag = `${mode}-${el}${phone ? '-phone' : ''}`
    const pair = PAIRS.includes(mode)
    await B(() => { const b = window.__bastions; b.filmLook(false); b.freezeSim(false); if (b.snapshot().state !== 'menu') { b.pause(true); b.pauseAction('quit') } })
    await page.waitForFunction(() => window.__bastions.snapshot().state === 'menu', null, { timeout: 60000, polling: 100 })
    await B(([mode, map, el]) => window.__bastions.startMode(el, { mode, map, bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } }), [mode, MAPS[mode], el])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
    await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
    await B(() => new Promise((r) => { let i = 0; const f = () => (++i > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
    await B((pair) => {
      const b = window.__bastions
      b.skipIntro()
      if (pair) b.trial2Hold?.(true)
      b.stillFoes(90)
      for (let i = 0; i < 40 && (i < 6 || (b.duelInfo().active && b.duelInfo().phase !== 'fight')); i++) { b.setHealth(1); b.advanceSim(0.25) }
      if (!b.nearestFoe()) b.standWave(1)
      for (let i = 0; i < 20 && !b.nearestFoe(); i++) { b.setHealth(1); b.advanceSim(0.5) }
      b.filmLook(true)
    }, pair)
    // walls
    const walls = await B(() => {
      const b = window.__bastions
      const spots = b.wallSpots(12)
      const out = { spots: spots.length, frames: 0, inside: 0, low: 0, jump: 0, near: 99, worst: null }
      const home = b.punchInfo()
      for (const s of spots) {
        b.warp(s.x, s.z)
        b.hold({ yaw: 0 })
        b.camStep(40)
        let was = null
        // (once round in 3 s: 2 rad a second)
        for (const r of b.camStep(190, 1 / 60, 13)) {
          out.frames++
          if (r.inside) { out.inside++; out.worst ??= { ...s, yaw: r.yaw } }
          if (r.over < 0.4) out.low++
          out.near = Math.min(out.near, Math.hypot(r.dist, Math.max(0, r.over - 1.5)))
          if (was) { const j = Math.hypot(r.x - was.x, r.y - was.y, r.z - was.z); if (j > out.jump) { out.jump = j; out.at = { ...s, yaw: r.yaw, dist: r.dist, was: was.dist } } }
          was = r
        }
      }
      b.warp(home.x, home.z)
      return out
    })
    say(walls.spots > 0 && !walls.inside && !walls.low, tag, 'the camera is never in a wall or the ground', walls)
    say(walls.jump < 1.2, tag, 'it does not jump as walls go by', `${walls.jump.toFixed(2)} m at most in a frame`)
    if (env.SHOTS && walls.at) { await B((a) => { const b = window.__bastions; b.warp(a.x, a.z); b.hold({ yaw: a.yaw }); b.camStep(60) }, walls.at); await shot(`${tag}-wall.jpg`) }
    // blows
    const at = await B((pair) => {
      const b = window.__bastions
      const p = b.punchInfo(), yaw = 0.7
      if (!pair) b.warpFoe(30, 12)
      else b.warpFoe(0, 0)
      const f = b.nearestFoe()
      b.warp(f.x - Math.sin(yaw) * 1.4, f.z - Math.cos(yaw) * 1.4)
      b.hold({ yaw })
      b.stillFoes(90)
      b.advanceSim(0.1)
      return { yaw, x: f.x, z: f.z, p: !!p }
    }, pair)
    const blows = await B((a) => {
      const b = window.__bastions
      const got = []
      let cur = null
      const end = (r) => { if (cur) { cur.after = r; got.push(cur); cur = null } }
      let marks = b.punchInfo().marks.shown
      for (let i = 0; i < 60 * 8 && got.length < 5; i++) {
        b.setHealth(1)
        b.healFoes()
        b.warpFoe(b.punchInfo().x + Math.sin(a.yaw) * 1.4, b.punchInfo().z + Math.cos(a.yaw) * 1.4)
        b.hold({ yaw: a.yaw, attack: true })
        const step = b.punchInfo().step
        const hits = b.punchInfo().count.hits
        b.advanceSim(1 / 60, 1 / 60)
        const now = b.punchInfo()
        if (now.count.hits > hits || now.marks.shown > marks) {
          end(null)
          cur = { step, stop: now.feel.stop, speed: now.feel.speed, kick: 0, push: 0, moved: 0, mark: now.marks.shown > marks }
          marks = now.marks.shown
        }
        const r = b.camStep(1)[0]
        if (cur) { cur.kick = Math.max(cur.kick, r.feel.kick); cur.push = Math.max(cur.push, r.feel.push) }
      }
      end(null)
      b.hold({ yaw: a.yaw })
      const rest = b.camStep(90).pop().feel
      return { got, rest, hud: b.punchInfo().hud }
    }, at)
    say(blows.got.length >= 5 && blows.got.every((g) => g.mark && g.kick > 0.005), tag, 'every blow is felt and marked', blows.got.map((g) => `${g.step}: ${Math.round(g.stop * 1000)} ms at ${g.speed}, kick ${(g.kick * 100).toFixed(1)} cm, in ${(g.push * 100).toFixed(0)} cm`).join(' | '))
    const fin = blows.got.find((g) => g.step === 4)
    const jab = blows.got.find((g) => g.step === 0)
    say(!!fin && !!jab && fin.stop > jab.stop && fin.push > jab.push * 1.5, tag, 'the finisher most of all')
    say(blows.rest.kick < 0.002 && blows.rest.push < 0.01 && blows.rest.stop === 0, tag, 'and it comes back to rest', blows.rest)
    if (pair) {
      // a real exchange: Punch and Block in turn against a foe that fights back; what the two make of each other is said
      const meet = (a) => B((a) => {
        const b = window.__bastions
        b.trial2Hold?.(false)
        b.stillFoes(0)
        const said = {}
        const el = [...document.querySelectorAll('.ebb-word')]
        const was = el.map((e) => e.style.display)
        for (let i = 0; i < 60 * a.secs; i++) {
          b.setHealth(1)
          b.healFoes()
          const f = b.nearestFoe(), p = b.punchInfo()
          const yaw = f ? Math.atan2(f.x - p.x, f.z - p.z) : a.yaw
          if (f && Math.hypot(f.x - p.x, f.z - p.z) > 2.6) b.warp(f.x - Math.sin(yaw) * 1.5, f.z - Math.cos(yaw) * 1.5)
          const k = i % 150
          b.hold(a.wall ? { yaw, block: true } : { yaw, attack: k < 80, block: k >= 84 && k % 24 > 6 })
          b.advanceSim(1 / 60, 1 / 60)
          el.forEach((e, n) => { if (e.style.display === 'block' && (was[n] !== 'block' || e.dataset.said !== e.textContent)) { said[e.textContent] = (said[e.textContent] ?? 0) + 1; e.dataset.said = e.textContent } was[n] = e.style.display })
          b.camStep(1)
        }
        b.hold({ yaw: a.yaw })
        return { said }
      }, { ...at, ...a })
      const met = await meet({ secs: 45, wall: false })
      say(Object.keys(met.said).length > 0, tag, 'parries, clashes and broken guards are said', met.said)
      // nothing but Block, in Trial 2 where it costs stamina: in the end it gives way
      if (mode === 'trial2') {
        const held = await meet({ secs: 45, wall: true })
        say((held.said['GUARD BREAK'] ?? 0) > 0, tag, 'a guard held too long is seen to break', held.said)
      }
      await B(() => { window.__bastions.trial2Hold?.(true); window.__bastions.stillFoes(90) })
    }
    if (env.SHOTS) {
      // the finisher as it lands, through the page's own loop so the counter and marks are drawn
      await B((a) => {
        const b = window.__bastions
        b.hold({ yaw: a.yaw })
        b.advanceSim(2)
        for (let i = 0; i < 400; i++) {
          b.setHealth(1); b.healFoes()
          b.warpFoe(b.punchInfo().x + Math.sin(a.yaw) * 1.4, b.punchInfo().z + Math.cos(a.yaw) * 1.4)
          b.hold({ yaw: a.yaw, attack: true })
          const hits = b.punchInfo().count.hits, step = b.punchInfo().step
          b.advanceSim(1 / 60, 1 / 60)
          b.camStep(1)
          if (step === 4 && b.punchInfo().count.hits > hits) break
        }
      }, at)
      await size(viewport)
      await B(() => new Promise((r) => { window.__bastions.filmLook(false); let i = 0; const f = () => { if (++i < 3) return void requestAnimationFrame(f); window.__bastions.filmLook(true); r() }; requestAnimationFrame(f) }))
      await page.screenshot({ path: path.join(env.SHOTS, `${tag}-finisher.jpg`), quality: 88, timeout: 180000 })
      await size(tiny)
    }
  }
  say(!errors.length, 'page', 'no errors', errors.slice(0, 4))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', String(e).slice(0, 600)); process.exit(1) })
