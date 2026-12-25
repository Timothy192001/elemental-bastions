// Whole duels in the built game (npm run build first), played by a middling scripted player: who wins, and how the damage came about.
// env: SIDES=stone,tide,... FOES=... (default all), MODE (duel; trial, trial2), ROUNDS (5), SKILL (samurai), ROOT (dist)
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
const EL = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const list = (v) => (v ? v.split(',') : Object.keys(EL))
const avg = (a) => (a.reduce((n, v) => n + v, 0) / Math.max(1, a.length)).toFixed(1)
const mode = env.MODE || 'duel'
const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
; (async () => {
  const { BEND_KITS } = await import('../../../game/bending-moves.ts')
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width: 320, height: 200 }, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(280000)
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 300 })
  for (const me of list(env.SIDES)) for (const foe of list(env.FOES)) {
    if (me === foe) continue
    await page.evaluate(([e, f, m, map, difficulty]) => { const h = window.__bastions; h.freezeSim(false); if (h.state !== 'menu' && h.state !== 'ended') h.forceEnd('win'); return window.__bastions.startMode(e, { mode: m, map, difficulty, duel: { foe: f, rounds: 5, standoff: false, dojo: null } }) }, [EL[me], EL[foe], mode, map, env.SKILL || 'samurai'])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && !i.launching && window.__bastions.duelInfo().active }, null, { polling: 300 })
    // (the sim steps by hand only once the fly-in is over)
    await page.waitForFunction(() => { const h = window.__bastions; h.skipIntro(); return h.state === 'play' }, null, { polling: 100 })
    await page.evaluate(() => { const h = window.__bastions; h.skipIntro(); h.freezeSim(true); h.release() })
    const r = await page.evaluate(async ([kit, rounds]) => {
      const h = window.__bastions
      const o = { won: 0, lost: 0, time: 0, stun: 0, first: [], by: {}, dmg: { me: [], foe: [] }, dealt: 0, taken: 0, presses: 0 }
      let [round, act, next, blockT, start] = [0, 0, 1.5, 0, 0]
      let hp = [0, 0]
      h.combatLog(true)
      for (let t = 0; t < 1500 && h.state !== 'ended' && h.state !== 'ending'; t += 0.1) {
        const d = h.duelInfo()
        if (d.phase !== 'fight') { h.hold({}); h.advanceSim(0.1); h.combatLog(true); hp = [0, 0]; const w = h.duelInfo().wins; if (w[0] + w[1] >= rounds) break; continue }
        if (d.round !== round) { round = d.round; start = t; act = 0; next = 1; o.first.push(null) }
        const [p, f] = [d.player, d.foe]
        const dist = Math.hypot(f.x - p.x, f.z - p.z)
        const yaw = Math.atan2(f.x - p.x, f.z - p.z)
        act += 0.1; next -= 0.1; blockT -= 0.1
        if (blockT < -0.8 && dist < 4 && Math.random() < 0.05) blockT = 0.7
        if (next <= 0 && blockT <= 0) { next = 1.6 + Math.random() * 1.4; h.trial2Press(kit[Math.floor(Math.random() * kit.length)]); o.presses++ }
        h.hold({ yaw, block: blockT > 0, forward: dist > 2.2 && blockT <= 0 ? 1 : 0, attack: dist < 2.8 && blockT <= 0 && Math.floor(act * 10) % 4 < 2 })
        h.advanceSim(0.1)
        o.time += 0.1
        if (h.unit(p.id)?.stunT > 0) o.stun += 0.1
        for (const e of h.combatLog(true)) {
          const to = e.on === p.id ? 'me' : 'foe'
          const k = `${to}:${e.kind}${e.note && !['light', 'juggle'].includes(e.kind) ? ` ${String(e.note).split(' ')[0]}` : ''}`
          if (e.by !== null && e.on !== null) o.by[k] = (o.by[k] ?? 0) + 1
          if (e.kind === 'hit') o.dmg[to].push(+e.dmg.toFixed(0))
          if (e.kind === 'hit' && to === 'me' && o.first[o.first.length - 1] === null) o.first[o.first.length - 1] = +(t - start).toFixed(1)
        }
        const n = h.duelInfo()
        if (hp[0]) { o.taken += Math.max(0, hp[0] - n.player.hp); o.dealt += Math.max(0, hp[1] - n.foe.hp) }
        hp = [n.player.hp, n.foe.hp]
      }
      ;[o.won, o.lost] = h.duelInfo().wins ?? [0, 0]
      h.release()
      return o
    }, [BEND_KITS[EL[me]].order.filter((id) => id !== 'dodge'), +(env.ROUNDS || 5)])
    const m = r.time / 60
    console.log(`${mode} ${me} v ${foe}: ${r.won}-${r.lost}, ${r.time.toFixed(0)} s, dealt ${(r.dealt / m).toFixed(0)}/min, taken ${(r.taken / m).toFixed(0)}/min, stunned ${((100 * r.stun) / r.time).toFixed(0)}%, first hit ${r.first.join(' ')}; blows taken ${r.dmg.me.length} of ${avg(r.dmg.me)} (most ${Math.max(0, ...r.dmg.me)}), dealt ${r.dmg.foe.length} of ${avg(r.dmg.foe)} (most ${Math.max(0, ...r.dmg.foe)})`, env.VERBOSE ? JSON.stringify(r.by) : '')
  }
  await browser.close()
  server.close()
})().catch((e) => { console.error(e); process.exit(1) })
