// Elemental Bases Stage 3 in the game: one whole base siege, from the walk-up to the end screen. PASS / FAIL.
// env: SIDE=attacker|defender, EL / FOE=stone|tide|flame|gale, PHONE=1 (844x390 touch), STANCE=sally|lockdown (with GATE), GATE=1 (through the War Gate and
// its queue instead of the test hook), SKIP=1 (press Skip in the walk-up), QUALITY, OUT=<folder> (pictures), TO=wall
// (stop once inside), ROOT=<built folder> (else the dev server on PORT 47321)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const side = env.SIDE || 'attacker'
const el = env.EL || 'flame'
const foe = env.FOE || 'stone'
const phone = !!env.PHONE
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const MOVE = { stone: 'splitstone', tide: 'water-jet', flame: 'fire-ball', gale: 'air-blade' }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  let url = `http://127.0.0.1:${env.PORT || 47321}/`
  let server
  if (env.ROOT) {
    const root = path.resolve(process.cwd(), env.ROOT)
    server = http.createServer((req, res) => {
      let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
      if (f.endsWith('/')) f += 'index.html'
      if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
      fs.createReadStream(f).pipe(res)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${server.address().port}/`
  }
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack || e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript(([quality, faction]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    if (!localStorage.getItem('elemental-bases-save-v1')) {
      localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 420, essence: 80 } }))
      localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({
        version: 1, wallet: { gold: 420, essence: 80, shards: 0 }, levels: { 'outer-walls': 3, 'elemental-turrets': 3 }, mastery: { level: 9, xp: 120, insight: 0, spent: 0 },
        rosters: { [faction]: { capacity: 40, troops: { vanguard: { 1: 10 }, shieldbearer: { 1: 6 }, ranged: { 1: 8 }, breacher: { 1: 6 } }, fallen: {} } }, rating: { rating: 460, lossStreak: 0 }, at: Date.now(),
      }))
    }
  }, [env.QUALITY || 'medium', el])
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${n}${phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 84 })
  }
  const info = () => page.evaluate(() => window.__bastions.siegeInfo())
  const phase = () => page.evaluate(() => document.body.dataset.state)
  // (nothing is drawn while the clock runs: the software renderer takes a second a frame)
  const step = (s) => page.evaluate((n) => { const b = window.__bastions; b.filmLook(true); const t = performance.now(); b.advanceSim(n); return performance.now() - t }, s)
  const drawn = async (n) => { await page.evaluate(() => window.__bastions.playOut(2.5, 1 / 30)); await page.evaluate(() => window.__bastions.filmLook(false)); await frames(n) }
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  await page.goto(url)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  const t0 = Date.now()
  if (env.GATE) {
    await page.evaluate(() => window.__bastions.openBase('war-gate'))
    await frames(3)
    const press0 = (t) => page.evaluate((x) => [...document.querySelectorAll('.ebwg-stance')].find((b) => b.textContent === x)?.click(), t)
    if (env.STANCE === 'sally') await press0('Forward Sally')
    await shot('0-war-gate')
    const press = (re) => page.evaluate((s) => { const r = new RegExp(s, 'i'); const b = [...document.querySelectorAll('button')].filter((x) => x.getClientRects().length).find((x) => r.test(x.textContent) || r.test(x.getAttribute('aria-label') || '')); b?.click(); return !!b }, re)
    if (side === 'attacker') say('War Gate: Attack', await press('^attack enemy base'))
    else say('War Gate: Defend', await press('^defend your base'))
    await frames(5)
    await shot('0-queue')
    say('the queue opens', await page.evaluate(() => window.__bastions.stage4Info().queue !== 'closed'))
    for (let i = 0; i < 60 && !(await page.evaluate(() => window.__bastions.baseInfo().fight)); i++) { await page.waitForTimeout(1000); await press('^(attack|defend|siege|hold) .*now') }
    say('an AI base is drawn', await page.evaluate(() => window.__bastions.baseInfo().fight?.what.kind === 'siege'))
  } else await page.evaluate(([a, b, c]) => void window.__bastions.startSiege(a, b, c), [side, el, foe])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && document.getElementById('boot').hidden, null, { polling: 300 })
  if (env.STANCE) say(`the stance is ${env.STANCE}`, (await info()).stance === env.STANCE, (await info()).stance)
  console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
  let i = await info()
  say('the walk-up plays', !!i.cut && (await phase()) === 'intro', JSON.stringify(i.cut))
  if (env.SKIP) {
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => /skip/i.test(x.textContent) && x.getClientRects().length); return b }, null, { polling: 100 })
    await shot('1-skip')
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => /skip/i.test(x.textContent) && x.getClientRects().length).click())
    await frames(3)
    say('Skip gives the hero to the player', (await phase()) === 'play')
  } else {
    const seen = new Set()
    while ((await phase()) === 'intro') {
      i = await info()
      if (i.cut && !seen.has(i.cut)) { seen.add(i.cut); await frames(6); await shot(`1-walk-up-${i.cut}`) }
      await frames(1)
    }
    say('every shot of the walk-up', seen.size >= 4, [...seen].join(' '))
  }
  await page.evaluate(() => window.__bastions.freezeSim(true))
  await frames(8)
  await shot('2-start')
  i = await info()
  say('Stage 1 runs', i.phase === 'stage1_outer_siege', i.phase)
  const act = (f, a) => page.evaluate(([src, x]) => new Function('m', 'x', `return (${src})(m, x)`)(window.__bastions.siegeMatch(), x), [f.toString(), a])
  if (side === 'attacker') {
    console.log('order', JSON.stringify(await act((m) => m.command({ command: 'shield-march', lane: 'center' }))))
  } else {
    console.log('sends', JSON.stringify(await act((m) => { const own = [...m.bands.values()].filter((b) => b.q.side === 'defend'); return ['left', 'center', 'right'].map((l, k) => (own[k] ? m.send(own[k].id, l) : 'none')) })))
    console.log('traps', JSON.stringify(await act((m) => ['sinkpit', 'bramble-snare', 'cinder-cache'].map((t) => m.layTrap(t, 'center')))))
  }
  const log = []
  const over = async () => { const p = await phase(); return p === 'ending' || p === 'ended' }
  let inside = false
  const costs = []
  for (let t = 0; t < 900 && !(await over()); t += 5) {
    // the hero stays with the fight: a step toward the nearest foe, and blows
    await page.evaluate((move) => {
      const b = window.__bastions, m = b.siegeMatch(), h = m.hero
      if (!h) return
      const l = m.heroTargets(m.o.player)
      let q = null, d = 1e9
      for (const x of l) { const k = Math.hypot(x.x - h.x, x.z - h.z); if (k < d) { d = k; q = x } }
      // (inside: through the gap in the wall first; before the wall: up the middle road, round its rocks)
      const FACE = -43, at = m.opening
      let to = q
      if (m.o.player === 'attacker') {
        if (m.stage === 'inner' && at && h.z < FACE + 5) to = Math.abs(h.x - at.x) > 1.5 ? { x: at.x, z: FACE - 5 } : { x: at.x, z: FACE + 8 }
        else if (m.stage === 'outer' && d > 8) to = m.ground.field.lanes.center.line.find((p) => p.z > h.z + 3) ?? q
        if (to !== q) d = 9
      }
      const yaw = to ? Math.atan2(to.x - h.x, to.z - h.z) : 0
      b.hold({ forward: d > (q ? q.r + 1.2 : 2) && (d < 24 || m.o.player === 'attacker') ? 1 : 0, yaw, attack: d < 4 })
      if (d < 14) b.trial2Press(move)
    }, MOVE[el])
    costs.push(await step(5))
    i = await info()
    if (!i) break
    if (t % 30 === 0 || i.phase !== log.at(-1)?.phase) { log.push({ phase: i.phase }); console.log(`${Math.round(i.t)} s ${i.phase} own ${i.own.left}/${i.own.total} foes ${i.foes.left}/${i.foes.total} walls ${JSON.stringify(i.walls)} turrets ${i.turrets.map((q) => q.hp)}${i.inner ? ` zones ${i.inner.zones.map((z) => `${z.id}:${z.taken ? 'x' : z.progress}`)} core ${Math.round(i.inner.core)}` : ''} kills ${i.kills}`) }
    if ([25, 60, 100, 140].includes(t)) { await drawn(5); await shot(`3-stage1-${t}s`) }
    if (side === 'attacker' && t === 60) console.log('order', JSON.stringify(await act((m) => m.command({ command: 'attack-wall' }))))
    if (i.phase === 'breach_transition') { await drawn(4); await shot('4-breach') }
    if (i.inner && !inside && i.phase === 'stage2_inner_citadel') { inside = true; await step(8); await drawn(6); await shot('5-stage2'); if (env.TO === 'wall') break }
  }
  say('no more than a third of real time for the rules', costs.reduce((a, b) => a + b, 0) / costs.length < 1700, `${(costs.reduce((a, b) => a + b, 0) / costs.length / 5).toFixed(0)} ms a second`)
  if (env.TO !== 'wall') {
    await page.evaluate(() => { window.__bastions.filmLook(false); window.__bastions.freezeSim(false) })
    await page.waitForFunction(() => document.body.dataset.state === 'ended', null, { polling: 200 }).catch(() => {})
    await frames(4)
    await shot('6-end')
    i = await info()
    say('the siege ends', !!i?.result, JSON.stringify(i?.result && { winner: i.result.winner, reason: i.result.reason, destroyed: i.result.destroyed }))
    console.log('end screen:', await page.evaluate(() => document.getElementById('end').innerText.replace(/\n+/g, ' | ')))
  }
  say('no errors', errors.length === 0, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  server?.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
