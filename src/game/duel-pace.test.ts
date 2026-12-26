// One on one, as a person meets it: every Gale move takes health off a foe, a Stone foe waits, rests and shows what it
// does, nobody is held helpless, and a round starts clean.
import assert from 'node:assert/strict'
import { newBendFighter, carryFighter, newCarry, stepFighter } from './bending-fight.ts'
import { FIRE_AIR, FIRE_AIR_FOLLOW, type FireAirId } from './bending-fireair-moves.ts'
import { wider } from './bending-fireair-world.ts'
import { followWindow } from './bending-follow.ts'
import { BEND_KITS, defaultPlan, type BendMoveId } from './bending-moves.ts'
import { SIGNATURES, type SignatureId } from './bending-signature-moves.ts'
import { newBendWorld, stepBendWorld } from './bending-world.ts'
import { press } from './bending.ts'
import type { Difficulty } from './bot-skill.ts'
import { DUEL } from './duel.ts'
import {
  DUEL_ELEMENT, DUEL_PACE, DUEL_START, MERCY, answered, attackBegan, blowLead, duelHealth, duelMarks, graceOver, mayAttack, mayChain, newFoePace, newMercy,
  coolFor, openRound, putOnMark, restFor, showElement, startStep, stepFoePace, stepMercy, walkIn, type AttackKind, type Carried, type FoePace,
} from './duel-pace.ts'
import { MIGHT } from './element-might.ts'
import { ELEMENTS, type ElementId } from './elements.ts'
import { newPacer, paceFrame } from './frame-pace.ts'
import { resist, strikeFor } from './sim.ts'

const DT = 1 / 60
const ELS: ElementId[] = ['earth', 'fire', 'water', 'air']
const SKILLS: Difficulty[] = ['recruit', 'samurai', 'shogun', 'master']
const rng = (n: number) => () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)

// ---- (a) Gale: every move lands and takes health off, by the Duel's own sums ----------------------------------------

/** The player does `id` with a foe `d` m away who is `up` m off the ground; what is left of the foe's health. */
function gale(id: BendMoveId, foe: ElementId, d: number, o: { again?: boolean; up?: number; step?: number; wide?: number } = {}): { hp: number; max: number; hits: number } {
  const dt = o.step ?? DT
  const w = newBendWorld(3)
  w.open = { mark: 2, solid: () => false, wide: o.wide ?? DUEL_ELEMENT.air.reach }
  const me = newBendFighter(1, 0)
  me.body.el = 'air'
  const it = newBendFighter(2, 1).body
  it.z = d
  it.y = o.up ?? 0
  const max = duelHealth(foe, ELEMENTS[foe].playerHp, ELEMENTS[foe].playerHp)
  let hp = max
  let hits = 0
  const c = newCarry()
  const p = defaultPlan(id)
  const at = o.again ? (followWindow(id, p)[0] + 1) / 30 / p.rate : -1
  press(me.state, id)
  for (let t = 0; t < 6; t += dt) {
    if (o.again && t >= at && t - dt < at) press(me.state, id)
    stepFighter(w, me, dt, { grounded: true, stun: 0, live: true }, Math.atan2(it.x - me.body.x, it.z - me.body.z), [me.body, it])
    carryFighter(w, me, dt, 0, 0, it, c)
    me.body.x += c.vx * dt
    me.body.z += c.vz * dt
    me.body.y = Math.max(0, c.y) + me.air
    stepBendWorld(w, dt, [me.body, it])
    for (const h of w.hits) {
      assert.equal(h.to, 2, `${id} never strikes whoever made it`)
      hits++
      hp -= resist(foe, strikeFor('air', h.damage * DUEL_ELEMENT.air.power, false)).damage * MIGHT.damage.captain
    }
    w.hits.length = w.fx.length = 0
  }
  return { hp, max, hits }
}

const GALE = BEND_KITS.air.order.filter((id) => id !== 'dodge')
{
  assert.equal(GALE.length, 20)
  for (const id of GALE) {
    const sig = id in SIGNATURES ? SIGNATURES[id as SignatureId].use : null
    const use = sig ?? FIRE_AIR[id as FireAirId]?.use
    const from = use ? (use.hold[0] + use.hold[1]) / 2 : 1.8
    const wall = id === 'air-wall'
    for (const foe of ELS) {
      for (const again of FIRE_AIR_FOLLOW[id as FireAirId] ? [false, true] : [false]) {
        if (wall && !again && foe !== 'earth') continue
        const r = gale(id, foe, wall && !again ? 2.4 : from, { again })
        const name = `${id}${again ? '+' : ''} on ${foe} at ${from.toFixed(1)} m`
        assert.ok(r.hits > 0, `${name} lands`)
        assert.ok(r.max - r.hp >= 7, `${name} hurts: ${(r.max - r.hp).toFixed(1)}`)
        // (what bowls them over again and again does so to a foe who does nothing about it)
        if (id !== 'air-scooter' && !wall) assert.ok(r.max - r.hp < r.max, `${name} is not the end of a whole round: ${(r.max - r.hp).toFixed(1)}`)
      }
    }
    // nothing goes through them on a slow phone
    for (const step of [1 / 30, DUEL_START.most]) assert.ok(gale(id, 'earth', wall ? 2.4 : from, { step }).hits > 0, `${id} at ${Math.round(1 / step)} frames a second`)
  }
  // thrown up by the blow before, they are caught by a landing all the same: that passed below them, and took nothing
  for (const id of ['air-leap', 'air-glide'] as const) {
    const d = id === 'air-leap' ? 5 : 1.8
    assert.equal(gale(id, 'earth', d, { up: 1.2, wide: 1 }).hits, 0)
    assert.ok(gale(id, 'earth', d, { up: 1.2 }).hits > 0, id)
  }
  // wider, and nothing else about them is different
  const arc = FIRE_AIR['air-vacuum'].acts.b1![0]
  assert.equal(wider(arc, 1), arc)
  const more = wider(arc, 1.3)
  assert.ok(arc.do === 'arc' && more.do === 'arc' && more.half > arc.half && more.reach === arc.reach && more.damage === arc.damage)
}
{
  // the four side by side: how many ordinary blows of 10 each foe takes from each player's moves
  const need = (me: ElementId, foe: ElementId): number => {
    const s = resist(foe, strikeFor(me, 10 * DUEL_ELEMENT[me].power, false))
    return duelHealth(foe, ELEMENTS[foe].playerHp, ELEMENTS[foe].playerHp) / (s.damage + Math.min(s.burn, 2) * s.burnDps)
  }
  for (const foe of ELS) {
    const all = ELS.filter((e) => e !== foe).map((e) => need(e, foe))
    assert.ok(Math.max(...all) / Math.min(...all) < 1.6, `${foe}: ${all.map((n) => n.toFixed(1)).join(' ')}`)
    assert.ok(need('air', foe) <= Math.max(...all) + 1e-9 && need('air', foe) < 13, `Gale against ${foe}`)
  }
  const hp = ELS.map((e) => duelHealth(e, 100, 100) )
  assert.ok(Math.max(...hp) / Math.min(...hp) < 1.1)
  // a class still counts
  assert.equal(duelHealth('air', 120, 100), Math.round(DUEL_ELEMENT.air.health * 1.2))
}

// ---- (b) the foe: a grace, cool-downs, rests, and everything shown first --------------------------------------------

interface Went { t: number; kind: AttackKind }
/** A foe who attacks the very moment it may, for `sec` seconds: when each attack began. `idle`: before the fight. */
function greedy(p: FoePace, sec: number, seed: number, idle = 0): Went[] {
  const rnd = rng(seed)
  const out: Went[] = []
  let busy = 0
  let blows = 0
  let next = 0
  for (let t = -idle; t < sec; t += DT) {
    busy = Math.max(0, busy - DT)
    stepFoePace(p, DT, { held: t < 0, busy: busy > 0, stunned: false }, rnd())
    if (p.tell === 0) {
      attackBegan(p, 'element')
      out.push({ t, kind: 'element' })
      continue
    }
    if (blows > 0 && t >= next && mayChain(p)) {
      attackBegan(p, 'chain')
      blows--
      busy = 0.6
      next = t + 0.45
      continue
    }
    for (const kind of ['charge', 'heavy', 'element', 'chain'] as const) {
      if (!mayAttack(p, kind)) continue
      if (kind === 'element') showElement(p)
      else {
        attackBegan(p, kind)
        out.push({ t, kind })
        busy = 0.6
        blows = kind === 'chain' ? 2 : 0
        next = t + 0.45
      }
      break
    }
  }
  return out
}
{
  for (const el of ELS) for (const skill of SKILLS) {
    const p = newFoePace(el, skill)
    // frame 1: nothing at all
    for (const k of ['chain', 'heavy', 'element', 'charge'] as const) assert.ok(!mayAttack(p, k))
    const went = greedy(p, 60, 7, 2.2)
    assert.ok(went[0].t >= DUEL_PACE.grace - DT * 1.5, `${el} ${skill} waits: ${went[0].t.toFixed(2)}`)
    const rest = DUEL_PACE.rest[skill] * DUEL_PACE.restOf[el] * (1 - DUEL_PACE.jitter)
    for (let i = 1; i < went.length; i++) assert.ok(went[i].t - went[i - 1].t >= rest, `${el} ${skill} rests: ${(went[i].t - went[i - 1].t).toFixed(2)}`)
    for (const k of ['chain', 'heavy', 'element', 'charge'] as const) {
      const at = went.filter((w) => w.kind === k).map((w) => w.t)
      const cool = coolFor(p, k)
      for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= cool - DT, `${el} ${skill}: ${k} every ${(at[i] - at[i - 1]).toFixed(2)} s`)
      assert.ok(at.length > 1, `${el} ${skill} still uses ${k}`)
    }
  }
  assert.equal(DUEL_PACE.grace, 1.2)
  // Stone hits hardest and comes least often; and the better they are, the more there is to do
  const count = (el: ElementId, skill: Difficulty): number => greedy(newFoePace(el, skill), 120, 3).length
  for (const s of SKILLS) for (const el of ELS) if (el !== 'earth') assert.ok(count('earth', s) < count(el, s), `${s}: Stone against ${el}`)
  for (const el of ELS) for (let i = 1; i < SKILLS.length; i++) assert.ok(count(el, SKILLS[i]) > count(el, SKILLS[i - 1]), el)
  assert.ok(count('earth', 'samurai') / 120 < 0.5, 'Stone on Medium: an attack every two seconds at most')
  assert.ok(restFor(newFoePace('earth', 'samurai'), 0.5) > restFor(newFoePace('air', 'samurai'), 0.5))
}
{
  // each round anew, and the grace waits for a standoff to be over
  const p = newFoePace('earth', 'master')
  greedy(p, 9, 5)
  openRound(p)
  assert.ok(!mayAttack(p, 'chain') && p.grace === DUEL_PACE.grace && p.live === null && p.rest === 0)
  for (let t = 0; t < 5; t += DT) stepFoePace(p, DT, { held: true, busy: false, stunned: false }, 0.5)
  assert.equal(p.grace, DUEL_PACE.grace)
  // walls wait for it as well (touching one hurts); whoever is no Duel's foe is not held back
  assert.ok(!graceOver(p) && graceOver(null))

  // a chain goes on without a rest, but not after a pause
  for (let t = 0; t < 1.3; t += DT) stepFoePace(p, DT, { held: false, busy: false, stunned: false }, 0.5)
  assert.ok(graceOver(p))
  attackBegan(p, 'chain')
  stepFoePace(p, 0.4, { held: false, busy: true, stunned: false }, 0.5)
  assert.ok(mayChain(p) && !mayAttack(p, 'chain') && !mayAttack(p, 'heavy'))
  stepFoePace(p, DUEL_PACE.chainGap, { held: false, busy: true, stunned: false }, 0.5)
  assert.ok(!mayChain(p))

  // an element move is drawn up in sight; a blow meanwhile knocks it out of them
  openRound(p)
  for (let t = 0; t < 2; t += DT) stepFoePace(p, DT, { held: false, busy: false, stunned: false }, 0.5)
  assert.ok(mayAttack(p, 'element'))
  assert.ok(showElement(p) >= 0.3)
  assert.ok(!mayAttack(p, 'chain'))
  stepFoePace(p, DT, { held: false, busy: false, stunned: true }, 0.5)
  assert.ok(p.tell < 0 && p.rest > 0)

  // and every blow long enough to be seen: longer for the first, and the easier the foe
  for (const s of SKILLS) {
    const q = newFoePace('earth', s)
    assert.ok(blowLead(q, 0.12, true) >= 0.27 && blowLead(q, 0.12, false) >= 0.2 && blowLead(q, 0.12, true) > blowLead(q, 0.12, false))
    assert.equal(blowLead(q, 0.9, true), 0.9, 'never sooner than its clip')
  }
  answered(p)
  assert.ok(p.wary > 0)
}
{
  // four elements, four rhythms, and the same floor under all of them
  const ready = (el: ElementId, s: Difficulty): FoePace => {
    const p = newFoePace(el, s)
    p.grace = 0
    return p
  }
  for (const s of SKILLS) {
    const shown = (f: (p: FoePace) => number): ElementId[] => [...ELS].sort((a, b) => f(ready(b, s)) - f(ready(a, s)))
    for (const el of ELS) {
      const p = ready(el, s)
      assert.ok(blowLead(p, 0.1, true) >= DUEL_PACE.least.open && blowLead(p, 0.1, false) >= DUEL_PACE.least.next, `${el} ${s}`)
      assert.ok(blowLead(p, 0.1, true) > blowLead(p, 0.1, false), `${el} ${s}: the first blow is the plainest`)
      assert.ok(showElement(p) >= DUEL_PACE.least.element)
    }
    assert.equal(shown((p) => blowLead(p, 0.1, true))[0], 'earth', 'Stone draws back the longest')
    assert.equal(shown((p) => showElement(p))[0], 'earth')
    assert.equal(shown((p) => coolFor(p, 'charge'))[3], 'fire', 'Flame rushes in the most often')
    // (each against its own usual pace: Stone is the slowest at everything, but it is a heavy hitter)
    const own = (el: ElementId): number => coolFor(ready(el, s), 'heavy') / coolFor(ready(el, s), 'chain')
    for (const el of ELS) if (el !== 'earth') assert.ok(own('earth') < own(el), `Stone's heavies against ${el}`)
  }
  // a move turned away is answered sooner, never at once, and never later than it would have been
  for (const el of ELS) for (const rest of [0, 0.2, 1, 2]) {
    const p = ready(el, 'master')
    p.rest = rest
    answered(p)
    assert.ok(p.rest <= rest && p.rest >= Math.min(rest, DUEL_PACE.least.counter), `${el}: ${rest} -> ${p.rest}`)
  }
}

// ---- the player is never held for long, however fast the blows come ---------------------------------------------------
{
  /** Blows every `gap` s, each a stun of `len`: the longest the player is held, their share of the time, and how free they are at least between two. */
  const under = (gap: number, len: number, sec = 40): { most: number; share: number; free: number } => {
    const m = newMercy()
    let stun = 0
    let safe = 0
    let run = 0
    let most = 0
    let held = 0
    let free = 99
    let loose = 99
    let to = 0
    for (let t = 0; t < sec; t += DT) {
      if ((to -= DT) <= 0) {
        to = gap
        if (safe <= 0) stun = Math.max(stun, len)
      }
      const now = stepMercy(m, Math.max(0, stun - DT), false, DT)
      stun = now.stun
      safe = Math.max(now.safe, safe - DT)
      if (stun > 0) {
        if (loose < 90 && run === 0) free = Math.min(free, loose)
        run += DT
        loose = 0
        held += DT
      } else {
        run = 0
        loose += DT
      }
      most = Math.max(most, run)
    }
    return { most, share: held / sec, free }
  }
  for (const [gap, len] of [[0.05, 0.22], [0.3, 0.22], [0.5, 1.05], [0.1, 2.5], [1, 0.9]]) {
    const r = under(gap, len)
    assert.ok(r.most <= MERCY.most + DT, `a stun of ${len} every ${gap} s holds them ${r.most.toFixed(2)} s`)
    assert.ok(r.share < 0.4, `... and ${(r.share * 100).toFixed(0)}% of the time`)
    assert.ok(r.free >= MERCY.firmSmall - DT * 2, `... with ${r.free.toFixed(2)} s to answer in`)
  }
  // on the ground: they get up as they always did, then the same
  const m = newMercy()
  let t = 0
  for (; t < 1.5; t += DT) assert.ok(stepMercy(m, 1, true, DT).stun === 1)
  const up = stepMercy(m, 0, false, DT)
  assert.ok(up.stun === 0 && up.safe === MERCY.safe && m.firm === MERCY.firm)
  assert.equal(stepMercy(m, 0.8, false, DT).stun, 0)
  // nothing happened: nothing is given
  assert.deepEqual(stepMercy(newMercy(), 0, false, DT), { stun: 0, safe: 0 })
}

// ---- (c) a clean start -------------------------------------------------------------------------------------------------
{
  // the clock: no jump on the first frames, however long the browser was away
  for (const raw of [0.004, 1 / 120, 1 / 60, 0.4, 7]) {
    assert.ok(startStep(raw, 0) <= DUEL_START.step && startStep(raw, 0) <= raw && startStep(raw, 0) > 0)
    assert.ok(startStep(raw, 500) <= DUEL_START.most)
  }
  for (const bad of [0, -1, NaN]) assert.equal(startStep(bad, 0), 0)
  // a slow load, then a screen that runs steadily: every step is one refresh, from the first on
  const p = newPacer()
  for (const [i, raw] of [3.1, ...Array.from({ length: 60 }, (_, k) => 1 / 60 + (k % 2 ? 0.0009 : -0.0009))].entries()) {
    const dt = startStep(paceFrame(p, raw), i)
    assert.ok(dt > 0.014 && dt <= DUEL_START.step, `frame ${i}: ${dt}`)
  }

  // the marks: face to face, `apart` from each other, inside the ring and well out of a blow's reach
  const [a, b] = duelMarks(DUEL.start, DUEL.apart)
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - DUEL.apart) < 1e-9)
  for (const [me, to] of [[a, b], [b, a]]) {
    assert.ok(Math.abs(Math.sin(me.yaw) * DUEL.apart - (to.x - me.x)) < 1e-9 && Math.abs(Math.cos(me.yaw)) < 1e-9, 'each looks at the other')
    assert.ok(Math.hypot(me.x - DUEL.centre.x, me.z - DUEL.centre.z) < DUEL.ring)
  }

  // whatever was going on, a fighter on its mark stands still and is about to do nothing
  const f: Carried = {
    x: 9, z: -4, yaw: 2, drawYaw: 1, animYaw: 0, prevYaw: 3, kx: 12, kz: -7, stepVx: 3, stepVz: 3, stepT: 0.2, swing: 0.1, swingStep: 3, hits: [1], cooldown: 2, bendCd: 4, techCd: 5,
    kitCd: 6, chargeCd: 2, bendThinkT: 1, stunT: 0.8, downT: 0.4, burnT: 3, slowT: 2, soakT: 2, frostT: 1, guard: 1.8, hitT: 0, castFaceT: 1, cast: 'Kata_Palm',
  }
  putOnMark(f, a)
  assert.deepEqual(f, {
    x: a.x, z: a.z, yaw: a.yaw, drawYaw: a.yaw, animYaw: a.yaw, prevYaw: a.yaw, kx: 0, kz: 0, stepVx: 0, stepVz: 0, stepT: 0, swing: -1, swingStep: 0, hits: [], cooldown: 0, bendCd: 0, techCd: 0,
    kitCd: 0, chargeCd: 0, bendThinkT: 0, stunT: 0, downT: -1, burnT: 0, slowT: 0, soakT: 0, frostT: 0, guard: 0, hitT: 9, castFaceT: 0, cast: '',
  })

  // a standoff brings them together on foot: no step longer than a run's, and they do arrive
  let x = b.x
  for (let i = 0; i < 90; i++) {
    const to = walkIn(x, 0.5, DT)
    assert.ok(Math.abs(to - x) <= DUEL_START.closing * DT + 1e-9)
    x = to
  }
  assert.equal(x, 0.5)
}

console.log('duel pace: every Gale move hurts, the foe waits its turn, nobody is held for long, and a round starts clean')
