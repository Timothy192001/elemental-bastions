// How the fight answers the player's hands, in the built game: what a press does in the awkward moments (the end of a move
// or of a stun, in the middle of a blow, on the way off the ground, close over the ground), and how many foes go for the
// player at once. Each check says PASS or FAIL. Run `npm run build` first.
//   env: ROOT (dist), PORT (47730), MODES=trial2,siege (duel, trial, conquest), EL=earth (or a list), CROWD=1 only the crowd
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' }
const MAPS = { siege: 'bastions', conquest: 'bastions', duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }
const PAIRS = ['duel', 'trial', 'trial2']
/** a move of each element that stands still and is over on the ground */
const MOVE = { earth: 'seismic-slam', water: 'ice-spikes', fire: 'fire-ball', air: 'air-blade' }
let bad = 0
const say = (ok, tag, what, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${tag}: ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`)
}
;(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    res.end(fs.readFileSync(file))
  })
  await new Promise((r) => server.listen(Number(env.PORT || 47730), '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', comboAssist: false, autoBlock: false })) })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  for (const el of (env.EL || 'earth').split(',')) for (const mode of (env.MODES || 'trial2,siege').split(',')) {
    const tag = `${mode}-${el}`
    const pair = PAIRS.includes(mode)
    await B(() => { const b = window.__bastions; b.freezeSim(false); if (b.snapshot().state !== 'menu') { b.pause(true); b.pauseAction('quit') } })
    await page.waitForFunction(() => window.__bastions.snapshot().state === 'menu', null, { timeout: 60000, polling: 100 })
    await B(([mode, map, el, pair]) => void window.__bastions.startMode(el, { mode, map, bender: 'element', teams: pair ? 'duo' : 'ffa', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe: el === 'water' ? 'earth' : 'water', rounds: 3, standoff: false, dojo: null } }), [mode, MAPS[mode], el, pair])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
    await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
    await B(() => new Promise((r) => { let i = 0; const f = () => (++i > 2 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
    await B((pair) => {
      const b = window.__bastions
      b.skipIntro()
      if (pair) b.trial2Hold?.(true)
      b.stillFoes(120)
      for (let i = 0; i < 40 && (i < 6 || (b.duelInfo().active && b.duelInfo().phase !== 'fight')); i++) { b.setHealth(1); b.advanceSim(0.25) }
      // everything below goes by these: a tick, a rest on open ground, and the player now
      window.T = (o = {}, act) => { b.setHealth(1); b.hold({ yaw: 0, ...o }); if (act) b.act(act); b.advanceSim(1 / 60, 1 / 60); return window.P() }
      window.P = () => { const s = b.snapshot().player, i = b.punchInfo(), t = b.trial2Info().me; return { y: s.y, grounded: s.grounded, step: i.step, guard: t.guard, move: t.move, free: t.free, stun: t.stun, flips: b.flipInfo().flips, pounds: b.flipInfo().pounds } }
      window.REST = () => { b.warp(pair ? 0 : 30, pair ? -8 : 12); if (pair) b.warpFoe(0, 14); b.duelHeal?.(); b.stillFoes(120); for (let i = 0; i < 300; i++) T() }
    }, pair)
    if (!env.CROWD) {
      const r = await B((move) => {
        const b = window.__bastions
        const out = {}
        // a jump pressed a little before a move lets go of the feet
        REST()
        b.trial2Press(move)
        let n = 0
        let last = 0
        for (let i = 0; i < 240; i++) { const p = T(); if (p.move && !p.free) last = i; if (i > 30 && p.free && !p.move) break }
        REST()
        b.trial2Force?.('me', move)
        for (n = 0; n < last - 7; n++) T()
        let up = -1
        for (let i = 0; i < 40; i++) { const p = T({}, i === 0 ? 'jump' : null); if (!p.grounded && up < 0) up = i }
        out.moveJump = { held: +(last / 60).toFixed(2), leftGroundAfter: up }
        // Block in the middle of a blow, before and after it has landed
        for (const [name, at] of [['early', 4], ['late', 20]]) {
          REST()
          T({ attack: true })
          for (let i = 0; i < at; i++) T()
          let both = 0
          let guard = -1
          for (let i = 0; i < 30; i++) { const p = T({ block: true }); if (p.guard && guard < 0) guard = i; if (p.guard && p.step >= 0) both++ }
          out[`block-${name}`] = { guardAfter: guard, ticksOfBoth: both }
        }
        // jump out of a blow that has landed; and Punch held through a jump
        REST()
        T({ attack: true })
        for (let i = 0; i < 18; i++) T()
        let both = 0
        let air = -1
        for (let i = 0; i < 40; i++) { const p = T({}, i === 0 ? 'jump' : null); if (!p.grounded) { if (air < 0) air = i; if (p.step >= 0) both++ } }
        out.jumpOut = { leftGroundAfter: air, ticksPunchingInTheAir: both }
        REST()
        let started = 0
        let was = -1
        for (let i = 0; i < 12; i++) { const p = T({ attack: i > 4 }, i === 0 ? 'jump' : null); if (p.step >= 0 && was < 0) started++; was = p.step }
        out.heldInJump = { groundBlowsBegunLeavingIt: started }
        // the flip pressed late, close over the ground
        REST()
        T({}, 'jump')
        for (let i = 0; i < 12; i++) T()
        T({}, 'jump')
        let p = P()
        for (let i = 0; i < 200; i++) { const q = T(); if (q.y < p.y && q.y < 0.7) break; p = q }
        const from = P().y
        T({}, 'jump')
        let t = 0
        for (; t < 90; t++) if (T().grounded) break
        out.lowFlip = { from: +from.toFixed(2), airFor: +(t / 60).toFixed(2) }
        // the Ground Pound with Punch held on through the landing
        REST()
        T({}, 'jump')
        for (let i = 0; i < 12; i++) T()
        T({}, 'jump')
        for (let i = 0; i < 14; i++) T()
        let land = -1
        let next = -1
        for (let i = 0; i < 90; i++) { const q = T({ attack: true }); if (land < 0 && q.grounded) land = i; if (land >= 0 && next < 0 && q.step >= 0) next = i }
        out.pound = { pounds: P().pounds, firstBlowAfterLanding: +((next - land) / 60).toFixed(2) }
        return out
      }, MOVE[el])
      say(r.moveJump.leftGroundAfter >= 0, tag, 'a jump pressed as a move ends comes out', r.moveJump)
      say(r['block-early'].guardAfter >= 0 && r['block-early'].ticksOfBoth === 0, tag, 'Block takes a blow back', r['block-early'])
      say(r['block-late'].guardAfter >= 0 && r['block-late'].ticksOfBoth === 0, tag, 'Block cuts the end of a blow', r['block-late'])
      say(r.jumpOut.leftGroundAfter >= 0 && r.jumpOut.ticksPunchingInTheAir === 0, tag, 'a jump cuts the end of a blow', r.jumpOut)
      say(r.heldInJump.groundBlowsBegunLeavingIt === 0, tag, 'no blow begins on the way off the ground', r.heldInJump)
      say(r.lowFlip.airFor >= 0.62, tag, 'a late flip still gets round', r.lowFlip)
      say(r.pound.pounds > 0 && r.pound.firstBlowAfterLanding >= 0.1 && r.pound.firstBlowAfterLanding <= 0.35, tag, 'the Ground Pound is seen to land before the next blow', r.pound)
    }
    if (!pair) {
      // six soldiers round a player who stands there: how many swing at once, and how long the player is held by it
      const c = await B(([foe, seconds]) => {
        const b = window.__bastions
        b.stillFoes(0)
        b.army(12)
        const s = { most: 0, crowded: 0, any: 0, stun: 0, hurt: 0, blows: 0 }
        let was = new Set()
        const n = 60 * seconds
        for (let i = 0; i < n; i++) {
          if (i % 300 === 0) { b.warp(30, 12); b.placeBots(foe, [0, 1, 2, 3, 4, 5].map((k) => [30 + Math.sin(k * 1.05) * 4, 12 + Math.cos(k * 1.05) * 4, Math.PI + k * 1.05])) }
          b.setHealth(1)
          b.hold({ yaw: 0 })
          b.advanceSim(1 / 60, 1 / 60)
          const h = b.hurtInfo()
          s.hurt += Math.max(0, 1 - h.hp / h.maxHp)
          const now = new Set(b.punchInfo().foes.filter((o) => o.atMe).map((o) => o.id))
          for (const id of now) if (!was.has(id)) s.blows++
          was = now
          s.most = Math.max(s.most, now.size)
          if (now.size > 2) s.crowded++
          if (now.size) s.any++
          if (h.stunT > 0) s.stun++
        }
        return { most: s.most, moreThanTwoAtOnce: +(s.crowded / n).toFixed(3), someoneSwinging: +(s.any / n).toFixed(2), playerHeld: +(s.stun / n).toFixed(3), blowsPerSecond: +(s.blows / seconds).toFixed(2), healthPerSecond: +(s.hurt / seconds).toFixed(3) }
      }, [el === 'fire' ? 'water' : 'fire', Number(env.SECONDS || 30)])
      say(c.most <= 3 && c.moreThanTwoAtOnce < 0.03 && c.blowsPerSecond > 0.6, tag, 'the crowd takes turns, and keeps coming', c)
    }
  }
  say(!errors.length, 'page', 'no errors', errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
