// The bots against the player's bending, in the built game: a stand-in player throws its element's moves at whoever is
// near and walks at them; what the bots saw and did about it is counted (hook `botSkill()`), at two levels.
// env: ROOT (dist), PORT (47650), MODES=duel,trial,siege,..., EL (earth), FOE (the duel's opponent), LEVELS=recruit,master,
//   SECONDS (45), SHOTS=<folder>. Run several at once with other PORTs.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const MAPS = { siege: 'bastions', conquest: 'bastions', depth: 'bastions', stand: 'ruined-plain', assault: 'hollow-citadel', duel: 'ruined-plain', trial: 'drowned-field' }
/** open ground, away from the walls the player starts by */
const SPOT = { siege: [30, 12], conquest: [30, 12], depth: [30, 12] }
const EL = env.EL || 'earth'
const FOE = env.FOE || (EL === 'water' ? 'earth' : 'water')
;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47650), '127.0.0.1', r))
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' ')))
  await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' })) })
  await p.goto(`http://127.0.0.1:${server.address().port}/`)
  await p.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  let bad = 0
  for (const mode of (env.MODES || 'duel').split(',')) {
    for (const difficulty of (env.LEVELS || 'recruit,master').split(',')) {
      await p.evaluate(() => { const H = window.__bastions; if (['play', 'intro'].includes(H.snapshot().state)) { H.pause(true); H.pauseAction('quit') } })
      await p.evaluate(([mode, map, el, foe, difficulty]) => (window.__bastions.freezeSim(false), window.__bastions.startMode(el, { mode, map, bender: 'element', teams: 'ffa', difficulty, fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 5, standoff: false, dojo: null } })), [mode, MAPS[mode], EL, FOE, difficulty])
      await p.waitForFunction((d) => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up && window.__bastions.botSkill().difficulty === d, difficulty, { timeout: 300000, polling: 200 })
      await p.evaluate(() => { const H = window.__bastions; H.skipIntro(); H.freezeSim(true) })
      const r = await p.evaluate(async ([seconds, foe, spot, mode_]) => {
        const H = window.__bastions
        H.skipIntro()
        for (let i = 0; i < 60 && H.duelInfo().active && H.duelInfo().phase !== 'fight'; i++) H.advanceSim(0.25)
        const moves = H.trial2Info().moves.filter((m) => m !== 'dodge')
        let k = 0
        let fly = 0
        let block = 0
        let taken = 0
          if (mode_ === 'stand') H.standWave(3)
        if (spot) { H.warp(...spot); H.army(12) }
        for (let t = 0; t < seconds * 10; t++) {
          H.hold({ forward: t % 40 < 22 ? 1 : 0, strafe: t % 70 < 20 ? 1 : 0 })
          // (a big field: three soldiers at a time come to them)
          if (spot && t % 60 === 0) {
            const c = H.snapshot().player
            H.placeBots(foe, [0, 1, 2].map((i) => [c.x + Math.sin(i * 0.7) * 9, c.z + Math.cos(i * 0.7) * 9, Math.PI]))
          }
          // (Last Stand, Fortress Siege: the nearest foe is brought over)
          if ((mode_ === 'stand' || mode_ === 'assault') && t % 50 === 0) {
            const c = H.snapshot().player
            H.warpFoe(c.x, c.z + 7, true)
          }
          H.setHealth(1)
          const full = H.snapshot().player.hp
          if (t % 9 === 0) H.trial2Press(moves[k++ % moves.length])
          H.advanceSim(0.1)
          taken += Math.max(0, 1 - H.snapshot().player.hp / full)
          if (t % 20 === 0) H.duelHeal?.()
          const q = H.botSkill()
          fly += q.flying.length
          block += q.guarding.length
          if (t % 25 === 0) await new Promise((d) => setTimeout(d, 0))
        }
        const q = H.botSkill()
        delete q.flying
        delete q.guarding
        return { ...q, flew: +(fly / 10).toFixed(1), blockedFor: +(block / 10).toFixed(1), taken: +taken.toFixed(2), trial: mode_ === 'trial' ? H.trialInfo() : undefined, mode: H.snapshot().mode, thrown: H.trial2Info().stats, over: H.snapshot().state }
      }, [Number(env.SECONDS || 45), FOE, SPOT[mode] || null, mode])
      const did = r.guards + r.dodges + r.walls + r.jumps
      const ok = r.seen > 0 && did > 0 && r.difficulty === difficulty
      if (!ok) bad++
      console.log(ok ? 'PASS' : 'FAIL', EL, 'v', FOE, mode, JSON.stringify(r))
      if (env.SHOTS) {
        await p.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
        await p.screenshot({ path: path.join(env.SHOTS, `bots-${mode}-${difficulty}-${EL}.jpg`), quality: 80, timeout: 120000 })
      }
    }
  }
  if (errors.length) bad++
  console.log(errors.length ? 'FAIL page errors ' + errors.slice(0, 4).join(' | ') : 'no page errors')
  await b.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
