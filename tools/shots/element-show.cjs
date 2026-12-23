// Fire, Lightning and Air in a real match, close up: each move thrown at a foe, pictured at the times asked for.
// usage: node tools/shots/element-show.cjs <label> <fire|air|...> <move>@<t,t...>[/<side|back>] ...
//   a move is one of the bending moves (fire-ball, air-cyclone, ...), `punch` (the chain held down; `second` first shows the
//   bender's other side: Lightning, Sky), or, with OLD=1, a slot of the kit the bots and the Harmonist fight with
//   (attack:shot, attack:sig, attack:tech1, attack:tech2, skill:wall, skill:control, skill:utility)
// env: ROOT (dist), PORT (47720), MODE (siege), QUALITY (high), PHONE=1 (844x390 touch), DIST (m to the foe), OLD=1,
//   COST=1 (each picture's frame cost, to compare two builds), VERBOSE=1
// Prints page errors, the shaders made during the match (must be 0) and a frame's cost; pictures shots/show-<label>-*.png
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const [label, el, ...list] = process.argv.slice(2)
const mode = env.MODE || 'siege'
const dist = Number(env.DIST || 6)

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
  const viewport = phone ? { width: 844, height: 390 } : { width: 960, height: 540 }
  const page = await (await browser.newContext(phone ? { viewport, isMobile: true, hasTouch: true } : { viewport })).newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
  }, env.LOAD || 'low') // (the match loads on Low, a good deal sooner in software, and is looked at in QUALITY; LOAD=QUALITY for a true count of late shaders)
  const cdp = await page.context().newCDPSession(page)
  const size = (v) => cdp.send('Emulation.setDeviceMetricsOverride', { ...v, deviceScaleFactor: 1, mobile: phone })
  await size({ width: 320, height: 180 }) // (small until something is looked at: the drawing is done in software)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  const t0 = Date.now()
  const clock = (w) => { if (env.VERBOSE) console.log(((Date.now() - t0) / 1000).toFixed(1), w) }
  if (env.OLD) await B(() => window.__bastions.openBending(false))
  await B(([mode, map, el]) => window.__bastions.startMode(el, { mode, map, bender: 'element', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } }), [mode, MAPS[mode], el])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  await B(() => new Promise((r) => { let i = 0; const f = () => (++i > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await B((q) => {
    const b = window.__bastions
    b.skipIntro()
    b.trial2Hold?.(true)
    b.stillFoes(90)
    for (let i = 0; i < 40 && (i < 6 || (b.duelInfo().active && b.duelInfo().phase !== 'fight')); i++) { b.setHealth(1); b.advanceSim(0.25) }
    if (!b.nearestFoe()) b.standWave(1)
    for (let i = 0; i < 20 && !b.nearestFoe(); i++) { b.setHealth(1); b.advanceSim(0.5) }
    b.filmLook(true)
    b.setQuality(q)
  }, env.QUALITY || 'high')
  await page.addStyleTag({ content: '#hud, #touch, #eb-fps, #topbar, #vitals { visibility: hidden !important }' })
  const pair = ['duel', 'trial', 'trial2'].includes(mode)
  const draw = (n = 1) => B((n) => window.__bastions.frameCost(n, false), n)
  const place = (view) => B(([pair, dist, view]) => {
    const b = window.__bastions
    b.hold({}); b.setHealth(1); b.stillFoes(90); b.advanceSim(3)
    b.pinCamera(null)
    const yaw = 0.7, at = pair ? [0, 0] : [30, 12]
    b.warp(...at)
    b.hold({ yaw })
    b.warpFoe(at[0] + Math.sin(yaw) * dist, at[1] + Math.cos(yaw) * dist, true)
    b.stillFoes(90)
    b.advanceSim(0.3)
    const p = b.punchInfo(), s = Math.sin(yaw), c = Math.cos(yaw)
    if (view === 'back') b.pinCamera([p.x - s * 5 - c * 1.6, 2.6, p.z - c * 5 + s * 1.6], [p.x + s * 5, 1.1, p.z + c * 5])
    else b.pinCamera([p.x + s * dist * 0.5 - c * 8.5, 2.6, p.z + c * dist * 0.5 + s * 8.5], [p.x + s * dist * 0.5, 1.4, p.z + c * dist * 0.5])
  }, [pair, dist, view])
  clock('match up')
  await place('back')
  await draw(2)
  clock('first frame')
  const before = await B(() => window.__bastions.programList())
  await size(viewport)
  for (const item of list) {
    clock(item)
    const [, move, times, view] = /^([^@]+)@([\d.,]+)(?:\/(\w+))?$/.exec(item)
    await place(view || 'side')
    if (move === 'second') { await B((el) => { const b = window.__bastions; b.trial2Force('me', { earth: 'earth-block', water: 'ice-wall', fire: 'fire-static', air: 'air-wall' }[el]) }, el) }
    else if (move.includes(':')) await B(([a, slot]) => window.__bastions.labMove(a, slot), move.split(':'))
    else if (move !== 'punch') await B((m) => window.__bastions.trial2Force('me', m), move)
    let t = 0
    for (const at of times.split(',').map(Number)) {
      await B(([dt, held]) => {
        const b = window.__bastions
        for (let k = Math.round(dt * 60); k > 0; k--) { b.setHealth(1); if (held) b.hold({ yaw: 0.7, attack: held === 'punch', ability: held !== 'punch' }); b.advanceSim(1 / 60) }
      }, [at - t, move === 'punch' ? 'punch' : /:(sig|shot)$/.test(move) ? 'ability' : ''])
      t = at
      await draw(1)
      if (env.VERBOSE) clock(JSON.stringify(await B(() => ({ fire: window.__bastions.fireInfo(), air: window.__bastions.airInfo() }))))
      if (env.COST) { const c = await draw(6); console.log('cost', move, at, JSON.stringify(c)) } // (the same picture six times)
      await page.screenshot({ path: `shots/show-${label}-${move.replace(':', '-')}-${view || 'side'}-${at}.png` })
    }
  }
  const after = await B(() => window.__bastions.programList())
  const late = after.filter((p) => !before.includes(p))
  await size({ width: 320, height: 180 })
  const cost = await draw(8)
  console.log(JSON.stringify({ label, el, mode, errors, late: late.length, lateNames: late.slice(0, 6).map((s) => String(s).slice(0, 120)), programs: after.length, calls: cost.calls, triangles: cost.triangles }))
  await browser.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })
