// The bots of the big modes against the player's bending: real moves thrown on a real field (`bending-world.ts`).

import assert from 'node:assert/strict'
import { READ, READ_SKILL, answerTo, keepAway, newEyes, spentFor, spot, wantsPunish, type Answer, type BendField, type Can } from './bot-react.ts'
import { UNDER, type AiSide, type Danger } from './bending-ai.ts'
import { BOT_COMBAT } from './bot-combat.ts'
import { DIFFICULTY_ORDER, type Difficulty } from './bot-skill.ts'
import { STYLE, styledSkill } from './fight-style.ts'
import { BEND_ORDER, type BendMoveId } from './bending-moves.ts'
import { mulberry } from './bending-world.ts'
import { FIGHT } from './bending-fight.ts'
import { newSim, newWish, stepSim } from './bending-sim.ts'
import type { ElementId } from './elements.ts'

const ELS: readonly ElementId[] = ['fire', 'water', 'earth', 'air']
const ALL: Can = { captain: true, dodge: true, jump: true, wall: true }

// ---- seeing ----------------------------------------------------------------------------------------------------

/** The player throws `id` at somebody `d` metres off, who looks every tenth of a second; what they see, and when the
 *  first blow of it would have touched them. */
function thrown(id: BendMoveId, d: number, marked = true): { seen: { at: number; g: Danger }[]; hit: number; spent: number } {
  const sim = newSim(3, [FIGHT.lead.player, 0])
  const [a, b] = sim.fighters
  Object.assign(a.body, { x: 0, z: 0, yaw: 0 })
  Object.assign(b.body, { x: 0, z: d, yaw: Math.PI })
  const go = newWish()
  const rest = newWish()
  const eyes = newEyes()
  const seen: { at: number; g: Danger }[] = []
  let hit = Infinity
  let spent = 0
  go.press = id
  for (let k = 0; k < 180; k++) {
    stepSim(sim, 1 / 60, [go, rest])
    go.press = null
    const who: AiSide = { x: a.body.x, z: a.body.z, y: 0, yaw: a.body.yaw, vx: 0, vz: 0, hp: 1, grounded: true, stun: 0, bend: a.state }
    const f: BendField = { things: sim.world.things, side: a.body.side, who, mark: marked ? b.body.id : -1 }
    if (sim.blows.length && hit === Infinity) hit = sim.time
    if (hit === Infinity && k % 6 === 0) {
      const g = spot(f, { x: b.body.x, z: b.body.z, vx: 0, vz: 0 }, b.body.id, eyes, sim.time)
      if (g) seen.push({ at: sim.time, g })
    }
    spent = Math.max(spent, spentFor(a.state))
  }
  return { seen, hit, spent }
}

{
  const slab = thrown('slab-shot', 11)
  assert.equal(slab.seen.length, 1, 'a slab is seen once')
  const { at, g } = slab.seen[0]
  assert.ok(slab.hit < Infinity && at < slab.hit, 'before it is there')
  assert.ok(Math.abs(at + g.time - slab.hit) < 0.2, `and rightly judged (${(at + g.time).toFixed(2)} s, it came after ${slab.hit.toFixed(2)})`)
  assert.equal(thrown('slab-shot', 11, false).seen.length, 1, 'whoever it was meant for')
  // three lines of ice are one thing
  assert.equal(thrown('ice-spikes', 8).seen.length, 1)
  // a fist of rock never flies: it is read in the body, by the one it is meant for
  const fist = thrown('rock-gauntlets', 2.4)
  assert.ok(fist.seen.length >= 1 && fist.seen[0].g.key < 0, 'a wind-up is read')
  assert.equal(thrown('rock-gauntlets', 2.4, false).seen.length, 0, 'by nobody else')
  // most of what the player has can be seen coming
  let shown = 0
  let hits = 0
  for (const id of BEND_ORDER) {
    for (const d of [2.5, 6]) {
      const r = thrown(id, d)
      if (r.hit === Infinity) continue
      hits++
      if (r.seen.length && r.seen[0].at < r.hit) shown++
    }
  }
  assert.ok(hits > 20 && shown > hits * 0.85, `${shown} of ${hits} blows announce themselves`)
}

// ---- answering ---------------------------------------------------------------------------------------------------

const danger = (o: Partial<Danger> = {}): Danger => ({ key: 1, move: 'slab-shot', time: 0.8, dx: 0, dz: -1, off: 0.2, reach: 1, jump: 0, breaks: 40, ...o })

/** A thousand answers to the same thing. */
function many(d: Difficulty, el: ElementId, g: Danger, can = ALL, n = 1000): Record<Answer['kind'] | 'none', number> {
  const out = { guard: 0, dodge: 0, jump: 0, wall: 0, none: 0 }
  const rnd = mulberry(7)
  for (let i = 0; i < n; i++) {
    const a = answerTo(g, can, styledSkill(d, el), BOT_COMBAT[d], STYLE[el], rnd)
    out[a?.kind ?? 'none'] += 1 / n
    if (!a) continue
    assert.ok(a.at >= styledSkill(d, el).react && a.at < g.time, 'after it has seen it, before it is there')
    if (a.kind === 'guard') assert.ok(a.until > g.time && a.z > 0.99, 'the guard faces what comes, and is still up then')
    if (a.kind === 'dodge') assert.ok(Math.abs(a.x * g.dx + a.z * g.dz) < 1e-9, 'out of the line, not along it')
  }
  return out
}

for (const el of ELS) {
  const share = DIFFICULTY_ORDER.map((d) => 1 - many(d, el, danger()).none)
  for (let i = 1; i < share.length; i++) assert.ok(share[i] >= share[i - 1] - 0.03, `${el}: the better, the more it answers (${share.map((v) => v.toFixed(2)).join(', ')})`)
  assert.ok(share[0] < 0.62, `Easy ${el} is caught often (${share[0].toFixed(2)})`)
  assert.ok(share[3] < 0.92 && share[3] > share[0] + 0.2, `even Master ${el} is caught now and then (${share[3].toFixed(2)})`)
  // a soldier in the ranks sees less than a captain
  assert.ok(1 - many('samurai', el, danger(), { ...ALL, captain: false }).none < share[1] * 0.75)
}
{
  const e = many('shogun', 'earth', danger())
  const a = many('shogun', 'air', danger())
  assert.ok(e.guard + e.wall > e.dodge * 2, 'earth stands its ground')
  assert.ok(a.dodge + a.jump > (a.guard + a.wall) * 1.4, 'air is not there any more')
  assert.ok(many('shogun', 'fire', danger()).wall < e.wall, 'fire has little patience for walls')
}
// no Block against what comes out of the ground, no wall either; and no time, no answer
for (const move of UNDER) {
  const r = many('master', 'earth', danger({ move, breaks: Infinity }))
  assert.ok(r.guard === 0 && r.wall === 0 && r.jump === 0 && r.dodge > 0, `${move}: only away from it`)
}
assert.equal(many('master', 'air', danger({ time: 0.05 })).none.toFixed(3), '1.000', 'nobody is quicker than their eyes')
// it goes out on the side it stands on
{
  const rnd = mulberry(1)
  for (let i = 0; i < 200; i++) {
    const a = answerTo(danger({ off: 0.6 }), { ...ALL, jump: false, wall: false }, styledSkill('master', 'air'), BOT_COMBAT.master, STYLE.air, rnd)
    if (a?.kind === 'dodge') assert.ok(a.x < 0, 'the nearer way out')
  }
}

// ---- punishing, standing off ---------------------------------------------------------------------------------------

assert.ok(thrown('tidal-rush', 30).spent > READ.punish.held, 'the big wave leaves its maker open')
assert.equal(thrown('dodge', 30).spent, 0, 'a dodge does not')
{
  const eyes = newEyes()
  assert.ok(!wantsPunish('master', eyes, 4, 0.1, 2, 2, 0), 'too late for it')
  assert.ok(!wantsPunish('master', eyes, 4, 0.6, 9, 2, 0), 'too far away')
  assert.ok(wantsPunish('master', eyes, 4, 0.6, 3, 2, 0))
  assert.ok(!wantsPunish('master', eyes, 4, 0.5, 3, 2, 0), 'one thought for one move')
  assert.ok(!wantsPunish('recruit', eyes, 5, 0.6, 3, 2, READ_SKILL.recruit.punish + 0.01))
}
assert.equal(keepAway(STYLE.air, 2, 0.2, 0.5), 0, 'about to strike: in')
assert.ok(keepAway(STYLE.air, 2, 1.5, 0.5) > keepAway(STYLE.earth, 2, 1.5, 0.5) && keepAway(STYLE.fire, 2, 1.5, 0.5) < keepAway(STYLE.earth, 2, 1.5, 0.5))

console.log('bot-react: all good')
