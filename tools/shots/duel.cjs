// Combat depth Step 2: a 60 s scripted fight, the player against one bot captain ('bot' dummy: the normal bot
// brain) at an enemy skill (default samurai), on a cleared field. Built game in dist/ (`npm run build` first).
// Each second of game time is stepped as 30 frames through the frameCost hook (sim, visuals and render timed
// apart). The player's script: walk at the foe, punch three seconds, then hold block one second, round again.
// Prints frame-time medians and worst, every combat event (combatLog), and a count per kind.
// FRAMES (default 30) of each second are drawn and timed; the rest are stepped by advanceSim (sim only), for slow
// machines (software graphics: FRAMES=3). Progress every 10 s on stderr.
// env: PORT (default 47431), PHONE=1 (844x390 touch phone), SKILL recruit | samurai | shogun, SECONDS (60),
//      QUALITY (medium), ELEMENT (earth), FOE (fire), EVENTS=0 (counts only)
const { startMatch } = require('./combat-common.cjs')

const SECONDS = Number(process.env.SECONDS || 60)
const FRAMES = Math.max(1, Math.min(30, Number(process.env.FRAMES || 30)))
const ELEMENT = process.env.ELEMENT || 'earth'
const FOE = process.env.FOE || 'fire'
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0
}

;(async () => {
  const run = await startMatch({ element: ELEMENT, skill: process.env.SKILL || 'samurai', quality: process.env.QUALITY || 'medium', port: 47431 })
  const { B } = run
  await B((foe) => {
    const h = window.__bastions
    h.labQuiet()
    h.warp(0, -34)
    h.hold({ yaw: 0 })
    h.advanceSim(0.3)
    h.combatLog(true)
    return h.spawnDummy(foe, 'bot', 5)
  }, FOE)
  const blocks = []
  for (let s = 0; s < SECONDS; s++) {
    if (s % 10 === 0) console.error(`duel: ${s} s`)
    const r = await B(([s, frames]) => {
      const h = window.__bastions
      const i = h.combatInfo()
      if (!i.player || !i.target || i.target.hp <= 0) return { over: true }
      const yaw = Math.atan2(i.target.x - i.player.x, i.target.z - i.player.z)
      const dist = Math.hypot(i.target.x - i.player.x, i.target.z - i.player.z)
      const guard = s % 4 === 3
      h.hold({ yaw, forward: dist > 2.2 && !guard ? 1 : 0, attack: !guard, block: guard })
      const c = h.frameCost(frames, true)
      if (frames < 30) h.advanceSim((30 - frames) / 30)
      return { sim: c.sim, visuals: c.visuals, render: c.render, calls: c.calls }
    }, [s, FRAMES])
    if (r.over) break
    blocks.push(r)
  }
  const out = await B(() => {
    const h = window.__bastions
    h.hold({})
    const info = h.combatInfo()
    const log = h.combatLog()
    const kinds = {}
    for (const e of log) kinds[e.kind] = (kinds[e.kind] || 0) + 1
    return { info, log, kinds }
  })
  const m = (k) => +median(blocks.map((b) => b[k])).toFixed(2)
  const frame = blocks.map((b) => b.sim + b.visuals + b.render)
  const result = {
    view: process.env.PHONE ? 'phone' : 'desktop',
    seconds: blocks.length,
    framesTimed: FRAMES,
    frameMs: +median(frame).toFixed(2),
    worstMs: +Math.max(0, ...frame).toFixed(2),
    sim: m('sim'),
    visuals: m('visuals'),
    render: m('render'),
    calls: Math.round(m('calls')),
    player: out.info.player && { hp: out.info.player.hp, maxHp: out.info.player.maxHp },
    foe: out.info.target && { hp: out.info.target.hp, maxHp: out.info.target.maxHp },
    events: out.kinds,
    errors: run.errors,
  }
  if (process.env.EVENTS !== '0') for (const e of out.log) console.log('event', JSON.stringify(e))
  console.log(JSON.stringify(result))
  await run.close()
  process.exit(run.errors.length ? 1 : 0)
})()
