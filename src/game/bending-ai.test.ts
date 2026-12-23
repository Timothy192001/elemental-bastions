// Trial 2's opponent: whole rounds of brain against brain on the headless duel (`bending-sim.ts`), seeded, so the same
// code always fights the same fights; and set scenes for what one round cannot show.

import assert from 'node:assert/strict'
import { BEND_AI, BEND_HOME, newAiOut, newBendAi, stepBendAi, type AiOut, type AiSide, type AiView, type BendAi } from './bending-ai.ts'
import { followNow, denies, isHeld, launchNow, released } from './bending.ts'
import { BEND_KITS, BEND_ORDER, FPS, isWet, type BendMoveId } from './bending-moves.ts'
import { coverBetween, readyWalls } from './bending-world.ts'
import { FIGHT } from './bending-fight.ts'
import { SIM, newSim, newWish, simCtx, stepSim, type BendSim, type SimFighter, type SimWish } from './bending-sim.ts'
import type { Difficulty } from './bot-skill.ts'

const WATER: readonly BendMoveId[] = [...BEND_ORDER.filter(isWet), ...BEND_KITS.water.signatures, 'dodge', 'break-free']
const EARTH: readonly BendMoveId[] = [...BEND_ORDER.filter((id) => id === 'dodge' || !WATER.includes(id)), ...BEND_KITS.earth.signatures, 'break-free']
const SKILLS: readonly Difficulty[] = ['recruit', 'samurai', 'shogun', 'master']

// ---- a duel ---------------------------------------------------------------------------------------------------

function look(f: SimFighter, o: AiSide): void {
  o.x = f.body.x
  o.z = f.body.z
  o.y = f.body.y
  o.yaw = f.body.yaw
  o.vx = f.vx + f.carry.vx
  o.vz = f.vz + f.carry.vz
  o.hp = f.hp / FIGHT.health
  o.grounded = f.body.y <= 0.01
  o.stun = f.stun
  o.bend = f.state
}

/** Someone who fights: a brain, or a set of habits written down for one test. */
type Mind = (sim: BendSim, me: number, dt: number) => SimWish

type Watch = (out: AiOut, v: AiView, ai: BendAi, sim: BendSim) => void

/** The brain as a mind; `watch` sees each of its answers, `eyes` what it is shown. */
function brain(skill: Difficulty, moves: readonly BendMoveId[], seed: number, watch?: Watch, eyes?: (v: AiView) => void): Mind {
  const ai = newBendAi(skill, moves, seed)
  const out = newAiOut()
  const v: AiView = { me: {} as AiSide, foe: {} as AiSide, id: 0, side: 0, things: [], time: 0, ring: SIM.ring }
  return (sim, me, dt) => {
    look(sim.fighters[me], v.me)
    look(sim.fighters[1 - me], v.foe)
    v.id = sim.fighters[me].body.id
    v.side = me
    v.things = sim.world.things
    v.time = sim.time
    eyes?.(v)
    stepBendAi(ai, v, dt, out)
    watch?.(out, v, ai, sim)
    return out
  }
}

function play(minds: readonly [Mind, Mind], sim: BendSim, limit = SIM.round, dt = 1 / 60, each?: (sim: BendSim) => void): BendSim {
  while (sim.winner < 0 && sim.time < limit) {
    const a = minds[0](sim, 0, dt)
    const b = minds[1](sim, 1, dt)
    stepSim(sim, dt, [a, b])
    each?.(sim)
  }
  return sim
}

/** A fresh round of a player (left) against the brain (right). */
const facing = (skill: Difficulty, seed: number): BendSim => newSim(seed, [FIGHT.lead.player, FIGHT.lead[skill]])

/** What a side did over a set of rounds. */
interface Tally {
  wins: number
  time: number
  presses: number
  casts: Partial<Record<BendMoveId, number>>
  landed: Partial<Record<BendMoveId, number>>
  /** presses that could not go off, and presses of moves that are not on its list */
  refused: number
  foreign: number
  /** follow-ups */
  again: number
  /** the shortest time between two moves of its own accord (s), and from the end of the big wave to the next one */
  quick: number
  gasp: number
  /** seconds its feet were free, of these standing still or at the very edge of the ring, and the longest it stood (s) */
  free: number
  still: number
  rim: number
  longest: number
}
const newTally = (): Tally => ({ wins: 0, time: 0, presses: 0, casts: {}, landed: {}, refused: 0, foreign: 0, again: 0, quick: 99, gasp: 99, free: 0, still: 0, rim: 0, longest: 0 })

interface Side {
  skill: Difficulty
  moves: readonly BendMoveId[]
}

/** `n` rounds of two brains; they change sides every round, so neither gains by where it starts. */
function rounds(a: Side, b: Side, n: number, dt = 1 / 60): { a: Tally; b: Tally; n: number; time: number; late: number; rest: number } {
  const all = { a: newTally(), b: newTally(), n, time: 0, late: 0, rest: 0 }
  for (let k = 0; k < n; k++) {
    const sides = k % 2 ? [b, a] : [a, b]
    const T = k % 2 ? [all.b, all.a] : [all.a, all.b]
    const stood = [0, 0]
    const mind = (i: number): Mind => {
      const t = T[i]
      let last = -99
      let wave = -99
      return brain(sides[i].skill, sides[i].moves, k * 977 + i * 31 + 5, (out, v, ai, sim) => {
        if (!out.press) return
        t.presses++
        if (!sides[i].moves.includes(out.press)) t.foreign++
        if (ai.why === 'again') {
          // the same button once more, into the follow-up: only while that is open, and only what it can pay for (a
          // wall's for as long as it stands)
          const next = (out.press === v.me.bend.id ? followNow(v.me.bend) : null) ?? launchNow(v.me.bend, out.press, { grounded: true, stun: 0, live: true, walls: readyWalls(sim.world, v.id) })
          if (!next || v.me.bend.stamina < next.cost!) t.refused++
          t.again++
          return
        }
        if (denies(v.me.bend, out.press, { grounded: v.me.grounded, stun: v.me.stun, live: true })) t.refused++
        if (ai.why === 'answer' || ai.why === 'free') return
        t.quick = Math.min(t.quick, v.time - last)
        t.gasp = Math.min(t.gasp, v.time - wave)
        last = v.time
        const plan = v.me.bend.book['tidal-rush']
        wave = out.press === 'tidal-rush' ? v.time + (plan.cancel - 1) / FPS / plan.rate : -99
      })
    }
    const sim = play([mind(0), mind(1)], newSim(k + 1, [FIGHT.lead[sides[0].skill], FIGHT.lead[sides[1].skill]]), SIM.round, dt, (s) => {
      let idle = 0
      s.fighters.forEach((f, i) => {
        const t = T[i]
        if (!released(f.state) || isHeld(f.state, simCtx(f)) || f.stun > 0 || f.body.y > 0.01) {
          stood[i] = 0
          return
        }
        t.free += dt
        if (Math.hypot(f.body.x, f.body.z) > SIM.ring - 0.1) t.rim += dt
        if (Math.hypot(f.vx, f.vz) < 0.6) {
          idle++
          t.still += dt
          stood[i] += dt
          t.longest = Math.max(t.longest, stood[i])
        } else stood[i] = 0
      })
      if (idle === 2) all.rest += dt
    })
    all.time += sim.time
    if (sim.time > SIM.round - 0.1) all.late++
    if (sim.winner < 2) T[sim.winner].wins++
    else for (const t of T) t.wins += 0.5
    for (const t of T) t.time += sim.time
    for (const c of sim.casts) T[c.by].casts[c.id] = (T[c.by].casts[c.id] ?? 0) + 1
    for (const h of sim.blows) if (h.hit.move !== 'ground-pound') T[h.by].landed[h.hit.move] = (T[h.by].landed[h.hit.move] ?? 0) + 1
  }
  return all
}

const percent = (x: number): string => `${(x * 100).toFixed(0)}%`

// ---- earth against water: the whole of it ---------------------------------------------------------------------

{
  const r = rounds({ skill: 'samurai', moves: EARTH }, { skill: 'samurai', moves: WATER }, 120)
  const share = r.a.wins / r.n
  assert.ok(share >= 0.4 && share <= 0.6, `earth and water are a match for each other (earth won ${percent(share)})`)
  const length = r.time / r.n
  assert.ok(length > 25 && length < 60, `a round has time to breathe and does not drag on (${length.toFixed(1)} s)`)
  assert.ok(r.late <= r.n * 0.03, 'hardly a round goes to the bell')
  assert.ok(r.rest < r.time * 0.02, 'the two are hardly ever both at rest')

  const T = BEND_AI.samurai
  for (const [name, t, moves] of [['earth', r.a, EARTH], ['water', r.b, WATER]] as const) {
    const casts = Object.values(t.casts).reduce((x, y) => x + y, 0)
    for (const id of moves) {
      if (id === 'break-free') continue // (stone holds nobody: its own scene is below)
      const n = t.casts[id] ?? 0
      assert.ok(n >= r.n * 0.2, `${name} uses ${id} (${n} times in ${r.n} rounds)`)
      assert.ok(n < casts * 0.4, `${name} is not all ${id} (${percent(n / casts)})`)
      if (BEND_HOME[id]) assert.ok((t.landed[id] ?? 0) >= r.n * 0.1, `${name} lands ${id} (${t.landed[id] ?? 0} times)`)
    }
    // a fighter's rhythm: at most about a move a second, and never one it cannot have
    const rate = (t.presses / t.time) * 60
    assert.ok(rate > 14 && rate < 36, `${name} keeps a fighter's rhythm (${rate.toFixed(0)} moves a minute)`)
    assert.ok(t.quick > T.least - 0.02, `${name} leaves time between two moves (${t.quick.toFixed(2)} s)`)
    assert.equal(t.refused, 0, `${name} never presses what it cannot pay for or has only just used`)
    assert.equal(t.foreign, 0, `${name} keeps to its own moves`)
    // on its feet, on the move, and off the edge
    assert.ok(t.still < t.free * 0.15, `${name} does not stand about (${percent(t.still / t.free)} of its free time)`)
    assert.ok(t.longest < 2.5, `${name} never stands for long (${t.longest.toFixed(1)} s)`)
    assert.ok(t.rim < t.free * 0.02, `${name} does not walk along the edge of the ring (${percent(t.rim / t.free)})`)
  }
  assert.ok(r.b.gasp > T.open[0] - 0.05, `after the big wave it needs a breath (${r.b.gasp.toFixed(2)} s)`)
}

// the same seeds fight the same fight, others another
{
  const fight = (seed: number): BendSim['casts'] => play([brain('samurai', EARTH, seed), brain('samurai', WATER, seed + 1)], newSim(3), 20).casts
  assert.deepEqual(fight(11), fight(11))
  assert.notEqual(JSON.stringify(fight(11)), JSON.stringify(fight(12)))
}

// ---- the four levels -------------------------------------------------------------------------------------------

for (const [low, high] of [['recruit', 'samurai'], ['samurai', 'shogun'], ['shogun', 'master']] as const) {
  // (the best two are nearer to each other: more rounds to tell them apart)
  const top = high === 'master'
  const moves = top ? WATER : EARTH
  const r = rounds({ skill: high, moves }, { skill: low, moves }, top ? 80 : 40, 1 / 30)
  assert.ok(r.a.wins >= r.n * (top ? 0.56 : 0.62), `${high} beats ${low} (${r.a.wins} of ${r.n})`)
  assert.ok(r.a.presses / r.a.time > r.b.presses / r.b.time, `${high} is the busier of the two`)
  assert.ok(r.a.again > r.b.again, `${high} goes on into a follow-up more often (${r.a.again}, ${r.b.again})`)
}

// ---- set scenes: it against someone with one idea ---------------------------------------------------------------

const STILL = newWish()
const statue: Mind = () => STILL

/** Stands on the mark and does one thing over and over. */
function repeats(pick: (sim: BendSim) => BendMoveId | null, pause: number): Mind {
  const w = newWish()
  let t = 1
  return (sim, _, dt) => {
    t -= dt
    w.press = t <= 0 ? pick(sim) : null
    if (w.press) t = pause
    return w
  }
}

// someone who only stands there goes down, whoever it is up against
for (const skill of SKILLS) {
  for (const moves of [WATER, EARTH]) {
    const sim = play([statue, brain(skill, moves, 3)], facing(skill, 5), 70, 1 / 30)
    assert.equal(sim.winner, 1, `${skill} puts down someone who does nothing`)
  }
}

// the same slab again and again: the better it is, the fewer of them find it, and nobody dodges them all
{
  const hit = SKILLS.map((skill) => {
    let thrown = 0
    let landed = 0
    for (let k = 1; k <= 20; k++) {
      const sim = play([repeats(() => 'slab-shot', 2.8), brain(skill, WATER, k)], facing(skill, k), 40, 1 / 30)
      thrown += sim.casts.filter((c) => c.by === 0).length
      landed += sim.blows.filter((b) => b.by === 0 && b.hit.kind === 'slab').length
    }
    return landed / thrown
  })
  assert.ok(hit[0] > hit[1] + 0.15 && hit[1] > hit[2] + 0.05, `eyes and feet: ${hit.map(percent).join(', ')} of the slabs hit`)
  assert.ok(hit[3] <= hit[2] + 0.04 && hit[3] > 0, `even Master is hit now and then (${hit.map(percent).join(', ')})`)
}

// someone who sits behind a stone wall and lets the ground do the work: it goes round, and does not waste its ice on it
for (const skill of ['samurai', 'shogun'] as const) {
  let won = 0
  let wasted = 0
  let shots = 0
  for (let k = 1; k <= 6; k++) {
    const hides = repeats((sim) => (sim.world.things.some((t) => t.kind === 'wall' && t.phase !== 'end') ? 'mountain-spikes' : 'stone-wall'), 0.8)
    const watch: Watch = (out, v, _, sim) => {
      if (out.press !== 'water-jet' && out.press !== 'ice-spikes') return
      shots++
      const c = coverBetween(sim.world, v.me.x, v.me.z, v.foe.x, v.foe.z, 1)
      if (c?.thing.kind === 'wall') wasted++
    }
    if (play([hides, brain(skill, WATER, k * 7, watch)], facing(skill, k), 80, 1 / 30).winner === 1) won++
  }
  assert.ok(won >= 4, `${skill} gets round a wall (won ${won} of 6)`)
  assert.ok(wasted <= shots * 0.1, `${skill} does not shoot at a wall (${wasted} of ${shots})`)
}

// caught in the ice: out again after as long as a person of that level needs, and only then
for (const skill of SKILLS) {
  const [from, to] = BEND_AI[skill].free
  for (let k = 1; k <= 8; k++) {
    const sim = facing(skill, k)
    sim.fighters[1].state.frozen = 2.2
    play([statue, brain(skill, WATER, k)], sim, 2)
    const out = sim.casts.find((c) => c.by === 1)
    assert.equal(out?.id, 'break-free', `${skill} breaks free`)
    assert.ok(out!.t > from - 0.02 && out!.t < to + 0.06, `${skill} is out after ${out!.t.toFixed(2)} s`)
  }
}

// with its back to the edge it works its way in again
for (const skill of SKILLS) {
  const sim = facing(skill, 4)
  sim.fighters[0].body.x = 14
  sim.fighters[1].body.x = SIM.ring - 0.5
  play([statue, brain(skill, WATER, 9)], sim, 5)
  const { x, z } = sim.fighters[1].body
  assert.ok(Math.hypot(x, z) < SIM.ring - 2, `${skill} comes off the edge (${Math.hypot(x, z).toFixed(1)} m out)`)
}

// it goes by what it sees: a button the foe has pressed but that has not gone off yet is none of its business
{
  let peeked = 0
  const shut = (v: AiView): void => {
    v.foe.bend = new Proxy(v.foe.bend, {
      get(s, key) {
        if (key === 'want' || key === 'wantT' || key === 'wantX' || key === 'wantZ') peeked++
        return Reflect.get(s, key)
      },
    })
  }
  play([brain('samurai', EARTH, 21), brain('shogun', WATER, 22, undefined, shut)], newSim(8), 15, 1 / 30)
  assert.equal(peeked, 0, 'it never looks at the buttons')
}

// somebody who throws a big blow at nothing from close by pays for it, the more surely the better it is
{
  const paid = SKILLS.map((skill) => {
    let n = 0
    for (const moves of [EARTH, WATER, [...BEND_KITS.fire.order], [...BEND_KITS.air.order]]) {
      for (let k = 1; k <= 8; k++) {
        const watch: Watch = (out, _, ai) => { if ((out.press || out.punch) && ai.why === 'whiff') n++ }
        play([repeats(() => 'rock-gauntlets', 2.4), brain(skill, moves, k * 5, watch)], facing(skill, k), 30, 1 / 30)
      }
    }
    return n
  })
  assert.ok(paid[1] > paid[0] * 1.3 && Math.min(paid[2], paid[3]) > paid[0] * 1.3, `missed blows are punished (${paid.join(', ')})`)
}

// fists: somebody who only punches is met with a guard or empty air, not with the face every time
{
  const boxer: Mind = (sim, me) => {
    const w = newWish()
    const [a, b] = [sim.fighters[me].body, sim.fighters[1 - me].body]
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1
    w.x = d > 1.8 ? (b.x - a.x) / d : 0
    w.z = d > 1.8 ? (b.z - a.z) / d : 0
    w.punch = d < 2.6
    return w
  }
  for (const skill of ['samurai', 'master'] as const) {
    let guards = 0
    let won = 0
    // (many rounds: a good one is mostly done with them before it needs its guard)
    for (let k = 1; k <= 40; k++) {
      const sim = play([boxer, brain(skill, EARTH, k, (out) => { if (out.guard) guards++ })], facing(skill, k), 60, 1 / 30)
      if (sim.winner === 1) won++
    }
    assert.ok(guards > 0, `${skill} puts its guard up`)
    assert.ok(won >= 30, `${skill} beats somebody who only punches (${won} of 40)`)
  }
}

// thrown into the air it catches itself: the better, the oftener, and air more than earth
{
  const caught = (skill: Difficulty, moves: readonly BendMoveId[]): number => {
    let n = 0
    for (let k = 1; k <= 30; k++) {
      const sim = facing(skill, k)
      const f = sim.fighters[1]
      f.body.y = 2.2
      f.vy = 4
      let up = false
      play([statue, brain(skill, moves, k * 3, (out, v) => { if (out.jump && !v.me.grounded) up = true })], sim, 1.2, 1 / 60)
      if (up) n++
    }
    return n
  }
  const [low, high] = [caught('recruit', EARTH), caught('master', EARTH)]
  assert.ok(high > low && high >= 15, `it catches itself in the air (${low}, ${high} of 30)`)
}

// what the player can answer: after every big move, whoever threw it, there is a moment in which it does nothing
for (const skill of SKILLS) {
  const T = BEND_AI[skill]
  assert.ok(T.open[0] >= 0.25 && T.least >= 0.2, `${skill} leaves openings`)
}

// ---- it keeps coming: against somebody who only stands there it does not circle for ever waiting for a better moment
// (a slow signature move may wait a little for its opening; before the pacing pass Hard let up 3.8 times a minute)
for (const skill of SKILLS) {
  let gaps = 0
  let time = 0
  for (const id of ['earth', 'water', 'fire', 'air'] as const) for (let seed = 1; seed <= 6; seed++) {
    const sim = facing(skill, seed * 31)
    const still = newWish()
    let last = 0
    let n = 0
    let blow = -9
    play([() => still, brain(skill, [...BEND_KITS[id].order, 'break-free'], seed * 7)], sim, 40, 1 / 60, (s) => {
      s.fighters[0].hp = FIGHT.health
      let at = s.fighters[1].blowAt !== blow
      blow = s.fighters[1].blowAt
      for (; n < s.casts.length; n++) if (s.casts[n].by === 1 && BEND_HOME[s.casts[n].id]) at = true
      if (!at) return
      if (s.time - last > 4) gaps++
      last = s.time
    })
    time += sim.time
  }
  assert.ok((gaps / time) * 60 < 2.8, `${skill} lets up for over 4 s ${((gaps / time) * 60).toFixed(1)} times a minute`)
}

console.log('bending-ai: all good')
