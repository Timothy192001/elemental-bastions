// Combat depth Step 2: a 60 s scripted fight, the player against one bot captain ('bot' dummy: the normal bot
// brain) at an enemy skill (default samurai), on a cleared field. Built game in dist/ (`npm run build` first).
// Each second of game time is stepped as 30 frames through the frameCost hook (sim, visuals and render timed
// apart). The player's script: walk at the foe, punch three seconds, then hold block one second, round again.
// Prints frame-time medians and worst, every combat event (combatLog), and a count per kind.
// FRAMES (default 30) of each second are drawn and timed; the rest are stepped by advanceSim (sim only), for slow
// machines (software graphics: FRAMES=3). Progress every 10 s on stderr.
// env: PORT (default 47431), PHONE=1 (844x390 touch phone), SKILL recruit | samurai | shogun, SECONDS (60),
//      QUALITY (medium), ELEMENT (earth), FOE (fire), EVENTS=0 (counts only)
// BOTS=1 (combat depth Step 9): no player fight; two bot captains (A, B: default fire, water) fight each other for
// MODE=duel (combat depth Step 35): the real Duel mode (rounds, the opening standoff off), the same scripted player
//      against the Duel's opponent; prints the rounds as they go.
//      SECONDS (default 180) by advanceSim only, a new pair when one falls. Prints breaks and parries per side and the
//      longest stun anyone was held in (a stun-lock check: must stay under 3 s).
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
  if (process.env.BOTS === '1') return botDuel()
  const DUELMODE = process.env.MODE === 'duel'
  const run = await startMatch({ element: ELEMENT, skill: process.env.SKILL || 'samurai', quality: process.env.QUALITY || 'medium', port: Number(process.env.PORT) || 47431, ...(DUELMODE ? { map: 'ruined-plain', mode: 'duel' } : {}) })
  const { B } = run
  if (DUELMODE) await B(() => { window.__bastions.combatLog(true); window.__bastions.duelSetup({ standoff: false }) })
  else await B((foe) => {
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
      const dm = h.duelInfo && h.duelInfo()
      if (dm && dm.active) {
        if (dm.status !== 'play') return { over: true }
        i.target = dm.foe
        i.player = dm.player
      }
      if (!i.player || !i.target || (!dm?.active && i.target.hp <= 0)) return { over: true }
      const yaw = Math.atan2(i.target.x - i.player.x, i.target.z - i.player.z)
      const dist = Math.hypot(i.target.x - i.player.x, i.target.z - i.player.z)
      const guard = s % 4 === 3
      h.hold({ yaw, forward: dist > 2.2 && !guard ? 1 : 0, attack: !guard, block: guard })
      const c = h.frameCost(frames, true)
      if (frames < 30) h.advanceSim((30 - frames) / 30)
      return { sim: c.sim, visuals: c.visuals, render: c.render, calls: c.calls, duel: dm && dm.active ? `${dm.phase} r${dm.round} ${dm.wins.join('-')} t${dm.t}` : '' }
    }, [s, FRAMES])
    if (r.over) break
    if (r.duel && s % 5 === 0) console.error('duel', r.duel)
    blocks.push(r)
  }
  const out = await B(() => {
    const h = window.__bastions
    h.hold({})
    const info = h.combatInfo()
    const log = h.combatLog()
    const kinds = {}
    for (const e of log) kinds[e.kind] = (kinds[e.kind] || 0) + 1
    return { info, log, kinds, duel: h.duelInfo ? h.duelInfo() : null }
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
    duel: out.duel,
    errors: run.errors,
  }
  if (process.env.EVENTS !== '0') for (const e of out.log) console.log('event', JSON.stringify(e))
  console.log(JSON.stringify(result))
  await run.close()
  process.exit(run.errors.length ? 1 : 0)
})()

async function botDuel() {
  const SECS = Number(process.env.SECONDS || 180)
  const A = process.env.A || 'fire'
  const Bel = process.env.B || 'water'
  const run = await startMatch({ element: ELEMENT, skill: process.env.SKILL || 'samurai', quality: 'low', port: 47431 })
  const { B } = run
  const start = await B((ab) => {
    const h = window.__bastions
    h.labQuiet()
    h.warp(0, -60)
    h.hold({ yaw: 0 })
    h.advanceSim(0.3)
    h.combatLog(true)
    return h.botDuel(ab[0], ab[1], 600, 14)
  }, [A, Bel])
  console.error('duel pair', JSON.stringify(start))
  const r = await B(([secs, ab]) => {
    const h = window.__bastions
    const sides = {}
    const stunRun = {}
    let maxStun = 0
    let rounds = 1
    let ids = null
    const all = []
    const fresh = () => {
      const p = h.botDuel(ab[0], ab[1], 600, 14)
      ids = { [p.a]: ab[0], [p.b]: ab[1] }
    }
    fresh()
    for (let t = 0; t < secs * 10; t++) {
      h.setHealth(1)
      h.advanceSim(0.1)
      const f = h.fightInfo()
      let dead = 0
      for (const id of Object.keys(ids)) {
        const u = h.unit ? h.unit(Number(id)) : null
        const alive = u ? u.alive : true
        if (!alive) dead++
        const stun = u ? u.stunT : 0
        stunRun[id] = stun > 0 ? (stunRun[id] || 0) + 0.1 : 0
        if (stunRun[id] > maxStun) maxStun = stunRun[id]
      }
      for (const e of h.combatLog(true)) {
        const sideId = e.kind === 'parried' || e.kind === 'broken' ? e.on : e.by
        all.push({ kind: e.kind, note: e.note, side: ids[sideId] || '?' })
      }
      if (dead) {
        rounds++
        fresh()
      }
    }
    for (const e of all) {
      if (!['parried', 'broken', 'perfect-dodge', 'shed', 'riposte', 'counter', 'blocked', 'bot-heavy', 'launch', 'juggle', 'flip-out', 'armour'].includes(e.kind)) continue
      // (Step 17: a bot captain's heavy is counted by kind, 'charged' when held)
      const key = `${e.side} ${e.kind}${e.kind === 'parried' ? ' ' + e.note : ''}${e.kind === 'bot-heavy' ? ' ' + e.note.split(' ')[0] + (e.note.endsWith('charged') ? ' charged' : '') : ''}`
      sides[key] = (sides[key] || 0) + 1
    }
    return { rounds, maxStun: +maxStun.toFixed(1), kinds: sides, events: all.length }
  }, [SECS, [A, Bel]])
  console.log(JSON.stringify({ ...r, errors: run.errors }))
  await run.close()
  process.exit(run.errors.length ? 1 : 0)
}
