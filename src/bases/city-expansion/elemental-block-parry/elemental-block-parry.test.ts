// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning <this file>
import assert from 'node:assert/strict'
import { GUARD } from '../../../game/guard.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { COUNTER, GuardParryController, type CounterBurst, type DefenderInput, type IncomingAttack, type Stagger } from './guardParryController.ts'
import { COUNTER_KEY, GUARDS, GuardStance, STANCE, makeGuardPose, sweepAt } from './guardStance.ts'
import { BURST, BURST_TIERS, icePlate, makePiece, stoneChip, stoneSlab, whirlAt, type VfxTier } from './parryCounterLook.ts'

const DT = 1 / 60
const at = (held: boolean, p: Partial<DefenderInput> = {}): DefenderInput => ({ held, x: 0, y: 0, z: 0, yaw: 0, ...p })
const fist = (p: Partial<IncomingAttack> = {}): IncomingAttack => ({ kind: 'melee', attacker: 'foe', fromX: 0, fromZ: 1.5, damage: 20, knock: 5, ...p })
const shot = (p: Partial<IncomingAttack> = {}): IncomingAttack => ({ kind: 'projectile', attacker: 'archer', fromX: 0.1, fromZ: 0.6, vx: 0, vz: -20, damage: 20, ...p })

function setup(element = FACTION_IDS[0]) {
  const staggers: [string | number, Stagger][] = []
  const bursts: CounterBurst[] = []
  let told = 0
  const c = new GuardParryController(element, { onStagger: (a, s) => staggers.push([a, s]), onCounter: (b) => bursts.push(b), onDefence: () => told++ })
  /** Block pressed `s` seconds ago. */
  const press = (s: number, p: Partial<DefenderInput> = {}): void => {
    // (let go, and long enough ago that it is no mashing)
    c.step(DT, at(false, p))
    c.step(1, at(false, p))
    c.step(DT, at(true, p))
    if (s > 0) c.step(s, at(true, p))
  }
  return { c, staggers, bursts, press, told: () => told }
}

// Timing: perfect, then a plain parry, then a block; no guard, no luck.
for (const f of FACTION_IDS) {
  const { c, staggers, bursts, press, told } = setup(f)
  assert.equal(c.receive(fist()).kind, 'hit')
  press(0.03)
  assert.equal(c.window, 'perfect')
  let r = c.receive(fist())
  assert.deepEqual([r.kind, r.damage, r.knock], ['perfect', 0, 0])
  assert.equal(bursts.length, 1)
  assert.equal(bursts[0].element, f)
  assert.equal(staggers[0][0], 'foe')
  assert.equal(staggers[0][1].seconds, GUARD.perfectStagger)
  assert.ok(staggers[0][1].dirZ > 0.99, 'pushed away from the defender')
  assert.ok(c.countering)

  press(0.12)
  assert.equal(c.window, 'parry')
  r = c.receive(fist())
  assert.equal(r.kind, 'parried')
  assert.equal(bursts.length, 1, 'only a perfect parry bursts')
  assert.equal(staggers[1][1].seconds, GUARD.parryStagger)

  press(0.4)
  assert.equal(c.window, 'block')
  r = c.receive(fist())
  assert.deepEqual([r.kind, r.damage, r.knock], ['blocked', 20 * GUARD.blockDamage, 5 * GUARD.blockKnock])
  assert.equal(staggers.length, 2, 'a block staggers nobody')
  assert.equal(told(), 4)
}

// From behind, and what cannot be blocked, gets through, whichever way the defender faces.
{
  const { c, press } = setup()
  press(0.03)
  assert.equal(c.receive(fist({ fromZ: -1.5 })).kind, 'hit')
  press(0.03, { yaw: Math.PI })
  assert.equal(c.receive(fist({ fromZ: -1.5 })).kind, 'perfect')
  press(0.03)
  assert.equal(c.receive(fist({ unblockable: true })).kind, 'hit')
}

// Shots fly off to the side, never on through the defender; the shooter is not staggered.
{
  const { c, press, staggers, bursts } = setup('gale')
  for (const [wait, kind] of [[0.03, 'perfect'], [0.12, 'parried'], [0.4, 'blocked']] as const) {
    for (const vx of [-9, 0, 9]) {
      press(wait)
      const r = c.receive(shot({ vx }))
      assert.equal(r.kind, kind)
      const d = r.deflect!
      assert.ok(d.vz > 0 && Math.abs(d.vx) > 1 && d.life > 0, `sent off: ${d.vx} ${d.vz}`)
      if (vx) assert.equal(Math.sign(d.vx), Math.sign(vx), 'keeps its own run')
      if (kind !== 'blocked') assert.equal(c.sweep, Math.sign(d.vx), 'the hand goes with it')
    }
  }
  assert.equal(staggers.length, 0)
  assert.equal(bursts.length, 3)
  // one that struck dead centre came from where it flew from
  press(0.03)
  assert.equal(c.receive(shot({ fromX: 0, fromZ: 0 })).kind, 'perfect')
  assert.equal(c.receive(shot({ fromX: 0, fromZ: 0, vz: 20 })).kind, 'hit')
}

// Two at once: both parried and both reeled, one burst.
{
  const { c, press, staggers, bursts } = setup()
  press(0.02)
  c.receive(fist({ attacker: 1 }))
  c.receive(fist({ attacker: 2, fromX: 0.5 }))
  assert.equal(staggers.length, 2)
  assert.equal(bursts.length, 1)
}

// The counter: once, in time, and lost by being struck or thrown off balance.
{
  const { c, press } = setup('flame')
  const parry = (): void => { press(0.02); c.receive(fist()) }
  parry()
  assert.deepEqual(c.takeCounter(), { damage: COUNTER.damage, balance: COUNTER.balance, element: 'flame' })
  assert.equal(c.takeCounter(), null)
  parry()
  c.step(COUNTER.time + DT, at(false))
  assert.equal(c.takeCounter(), null)
  parry()
  c.receive(fist({ fromZ: -1 }))
  assert.ok(!c.countering)
  parry()
  c.step(DT, at(true, { able: false }))
  assert.ok(!c.countering && !c.guarding && c.window === 'none')
  c.step(DT, at(true))
  assert.equal(c.window, 'block', 'held through a stagger: a block, no free parry')
}

// Mashing Block narrows the window.
{
  const { c } = setup()
  for (let i = 0; i < 6; i++) {
    c.step(DT, at(true))
    c.step(DT, at(false))
  }
  c.step(DT, at(true))
  c.step(0.05, at(true))
  assert.equal(c.receive(fist()).kind, 'blocked')
}

// The body: up at once, at any frame rate; no hand further than an arm; a press and a sweep that come back.
for (const f of FACTION_IDS) {
  const after = (dt: number, s: number): number => {
    const g = new GuardStance(f)
    for (let i = 0; i < Math.round(s / dt); i++) g.step(dt, true, false)
    return g.weight
  }
  assert.ok(after(1 / 60, 0.1) > 0.9, 'up within a tenth of a second')
  assert.ok(Math.abs(after(1 / 30, 0.1) - after(1 / 120, 0.1)) < 1e-6)
  for (const key of [GUARDS[f], COUNTER_KEY]) for (const h of [key.lead, key.rear]) assert.ok(Math.hypot(...h) < 1.1)

  const g = new GuardStance(f)
  const rest = makeGuardPose(), now = makeGuardPose()
  const run = (s: number, guard = true, counter = false): void => { for (let t = 0; t < s; t += DT) g.step(DT, guard, counter) }
  run(1)
  g.read(rest)
  g.blocked(1)
  run(0.04)
  g.read(now)
  assert.ok(now.lead[2] < rest.lead[2] - 0.1 && now.drop > rest.drop, 'pressed in')
  run(0.6)
  g.parried(1)
  run(STANCE.parry.peak)
  assert.ok(g.read(now).lead[0] > rest.lead[0] + 0.25, 'swept to the left')
  run(0.6, false, true)
  assert.ok(g.weight > 0.99, 'the counter-stance stands without Block')
  assert.ok(Math.abs(g.read(now).rear[1] - COUNTER_KEY.rear[1]) < 0.03, 'fist at the hip')
  run(0.8, false, false)
  assert.equal(g.weight, 0)
}
assert.equal(sweepAt(0), 0)
assert.ok(Math.abs(sweepAt(STANCE.parry.peak) - 1) < 1e-9)
assert.equal(sweepAt(STANCE.parry.time), 0)

// The bursts: every piece starts and ends unseen, stays over the ground, and nothing jumps from tick to tick.
const p = makePiece(), q = makePiece()
for (const tier of ['low', 'medium', 'high'] as VfxTier[]) {
  const T = BURST_TIERS[tier]
  const plates = T.columns * T.rows
  for (const seed of [0.13, 0.7]) {
    const kinds = [
      { n: plates, life: BURST.life.tide, f: (o: typeof p, i: number, t: number) => icePlate(o, i, T.columns, T.rows, seed, t), ground: true },
      { n: T.slabs, life: BURST.life.stone, f: (o: typeof p, i: number, t: number) => stoneSlab(o, i, T.slabs, seed, t), ground: false },
      { n: T.chips, life: BURST.life.stone, f: (o: typeof p, i: number, t: number) => stoneChip(o, i, seed, t), ground: true },
    ]
    for (const k of kinds) for (let i = 0; i < k.n; i++) {
      assert.ok(k.f(p, i, 0).sx < 0.02, 'nothing at the start')
      assert.ok(k.f(p, i, k.life).sx < 0.001, 'nothing at the end')
      for (let t = DT; t < k.life; t += DT) {
        k.f(p, i, t - DT)
        k.f(q, i, t)
        if (k.ground) assert.ok(q.y >= 0)
        if (p.sx > 0 && q.sx > 0) assert.ok(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 0.55, 'no jump')
      }
    }
    // the wall stands whole before the guard, then is flung outward
    const T0 = BURST.tide
    for (let i = 0; i < plates; i++) {
      icePlate(p, i, T.columns, T.rows, seed, T0.hold)
      icePlate(q, i, T.columns, T.rows, seed, 0.6)
      assert.ok(Math.abs(Math.hypot(p.x, p.z) - T0.r) < 0.01 && p.z > 0)
      assert.ok(Math.hypot(q.x, q.z) > T0.r + 0.3)
    }
  }
}
assert.ok(whirlAt(0).k === 0 && whirlAt(BURST.life.gale).k === 0 && whirlAt(0.2).k > 0.9)

console.log('elemental block parry: ok')
