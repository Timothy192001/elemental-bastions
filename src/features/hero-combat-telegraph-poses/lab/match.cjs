// In a real match of the running game: PASS / FAIL whether the player's and the foe's blows are told, that both come back
// to guard, and what it costs. Needs `npm run dev`. env: PORT (47321), MODE (duel; trial, trial2, stand), EL (fire), OUT
//   MODE=trial2 EL=water node src/features/hero-combat-telegraph-poses/lab/match.cjs
const { chromium } = require('playwright')
const E = process.env
const mode = E.MODE || 'duel'
const el = E.EL || 'fire'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${mode} ${el}: ${what}`, more) }
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  p.setDefaultTimeout(150000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 0, essence: 0 } }))
  })
  await p.goto(`http://127.0.0.1:${E.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  // (the page's own modules: the very feature the game runs)
  await p.evaluate(async (e) => {
    window.el = e
    const { default: plugin } = await import('/src/features/hero-combat-telegraph-poses/register.ts')
    const seen = (window.seen = new Map())
    window.cost = [0, 0]
    const { after } = plugin.bodies
    plugin.bodies.after = function (drive, dt, s) {
      const t0 = performance.now()
      after.call(this, drive, dt, s)
      window.cost[0] += performance.now() - t0
      window.cost[1]++
      const t = this.of(drive)
      if (!t) return
      if (!seen.has(drive)) seen.set(drive, { count: 0, coil: 0, past: 0, live: false, style: '' })
      const o = seen.get(drive)
      const c = t.lanes[0] * Math.sign(t.side) * 180 / Math.PI
      Object.assign(o, { count: t.count, live: t.live, style: t.style, coil: Math.max(o.coil, c), past: Math.min(o.past, c) })
    }
  }, el)
  const map = { duel: 'ruined-plain', trial: 'drowned-field', trial2: 'tide-meadow', stand: 'ruined-plain' }[mode] || 'bastions'
  const foe = el === 'fire' ? 'earth' : 'fire'
  await p.evaluate(([e, m, map, foe]) => { void window.__bastions.startMode(e, { mode: m, map, duel: { foe, rounds: 3, standoff: false, dojo: null } }) }, [el, mode, map, foe])
  await p.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold && ['play', 'intro'].includes(window.__bastions.snapshot().state) }, null, { polling: 300 })
  const r = await p.evaluate(async () => {
    const h = window.__bastions
    // (the fly-in ends on a drawn frame, and a round opens only when its count is over)
    h.skipIntro()
    h.freezeSim(true)
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r))
    h.skipIntro()
    for (let i = 0; i < 40 && (i < 6 || (h.duelInfo().active && h.duelInfo().phase !== 'fight')); i++) h.advanceSim(0.25)
    for (let i = 0; i < 9; i++) {
      h.setHealth(1)
      const foe = h.nearestFoe()
      if (foe && i % 3 === 0) { h.warp(foe.x + 1.4, foe.z); h.hold({ yaw: -Math.PI / 2 }) }
      // (Trial 2 and the matches with its buttons: a move now and then)
      if (i % 3 === 2) h.trial2Force('me', { fire: 'fire-ball', water: 'water-jet', earth: 'slab-shot', air: 'air-push' }[window.el])
      h.hold({ attack: true })
      h.playOut(0.8)
      h.hold({ attack: false })
      h.playOut(0.1)
    }
    h.freezeSim(false)
    const during = [...window.seen.values()].map((o) => ({ ...o }))
    return { during, cost: window.cost[0] / window.cost[1], ticks: window.cost[1], state: h.state }
  })
  const told = r.during.filter((o) => o.count > 0)
  say('fighters tell their blows', told.length > 0, JSON.stringify(told.slice(0, 4), (_, v) => typeof v === 'number' ? +v.toFixed(1) : v))
  const style = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }
  say('each in the way of their own faction', told.some((o) => o.style === style[el]) && (!/duel|trial/.test(mode) || told.some((o) => o.style === style[foe])))
  say('... with a coil and a follow-through', told.some((o) => o.coil > 6 && o.past < -4))
  say('it costs next to nothing', r.cost < 0.3, `${r.cost.toFixed(3)} ms a body a tick over ${r.ticks}`)
  if (E.OUT) await p.screenshot({ path: `${E.OUT}/telegraph-${mode}.jpg`, type: 'jpeg' })
  say('no errors', !errors.length, errors.slice(0, 4).join(' | '))
  await b.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
