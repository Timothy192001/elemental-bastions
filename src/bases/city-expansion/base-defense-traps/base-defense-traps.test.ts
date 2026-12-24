import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import { trapLimit } from '../../siege/defense/traps/index.ts'
import { DEFENSE_TRAPS, DEFENSE_TRAP_KINDS, inTrapArea, trapRefund, type DefenseTrapKind, type PlacedTrap } from './trapCatalog.ts'
import { TrapYard, snapTrap, trapSite, trapSolids, trapsIn, type BuildProblem } from './trapPlacement.ts'
import { TrapSystem, readiness, type TrapBody, type TrapEvent } from './trapTriggerSystem.ts'

const near = (a: number, b: number, what: string, by = 1e-6): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- the catalogue: one trap a faction, and numbers that hang together
assert.deepEqual(DEFENSE_TRAP_KINDS.map((k) => DEFENSE_TRAPS[k].faction).sort(), [...FACTION_IDS].sort())
for (const kind of DEFENSE_TRAP_KINDS) {
  const s = DEFENSE_TRAPS[kind]
  for (const v of [s.cost.gold, s.cost.essence]) assert.ok(Number.isInteger(v) && v > 0, `${kind} price`)
  const back = trapRefund(kind)
  assert.ok(back.gold < s.cost.gold && back.essence < s.cost.essence, `${kind}: taking it down never pays`)
  assert.ok(s.trigger.hx + s.trigger.r <= s.reach.hx + s.reach.r && s.trigger.hz + s.trigger.r <= s.reach.hz + s.reach.r, `${kind} hits whoever sets it off`)
  if (s.every) near((s.active / s.every) % 1, 0, `${kind} beats fit its time`)
}

// ---- areas turn with the trap
const quarter = { x: 10, z: 5, yaw: Math.PI / 2 }
assert.ok(inTrapArea(quarter, { hx: 2, hz: 0.5, r: 0 }, 10, 6.9))
assert.ok(!inTrapArea(quarter, { hx: 2, hz: 0.5, r: 0 }, 11.9, 5))
assert.ok(inTrapArea(quarter, { hx: 2, hz: 0.5, r: 0 }, 10.9, 5, 0.5))

// ---- building
const why = (y: TrapYard, k: DefenseTrapKind, x: number, z: number, yaw = 0): BuildProblem | null => y.problem(k, x, z, yaw)
for (const faction of FACTION_IDS) {
  const yard = new TrapYard(trapSite(starterBaseLayout(faction, 1)), 10)
  assert.equal(why(yard, 'frost-slick', 0, 52), null, 'the gate road')
  assert.equal(why(yard, 'ember-pit', 0, 20), null, 'the avenue')
  assert.equal(why(yard, 'gust-vent', 0, 30), null, 'the gate court')
  assert.equal(why(yard, 'spike-barricade', 5, 50), null)
  assert.equal(why(yard, 'gust-vent', 0, 42), 'gate')
  assert.equal(why(yard, 'gust-vent', 0, 37), 'gate')
  assert.equal(why(yard, 'gust-vent', 25, 0), 'off-ground')
  assert.equal(why(yard, 'gust-vent', 20, 43), 'off-ground', 'in the wall')
  assert.equal(why(yard, 'gust-vent', 0, 90), 'off-ground')
  assert.equal(why(yard, 'gust-vent', 7.5, 33.5), 'blocked', 'a gate tower')
  assert.equal(why(yard, 'gust-vent', 5, 31.5), 'people', 'a gate guard')
  assert.equal(why(yard, 'spike-barricade', 0, 50), 'closes-way')
  assert.equal(why(yard, 'spike-barricade', 3.5, 50), 'closes-way')
}
const rock = trapSite(starterBaseLayout('stone', 1), [[{ x: -9, z: 54 }, { x: -7, z: 54 }, { x: -7, z: 56 }, { x: -9, z: 56 }]])
assert.equal(why(new TrapYard(rock, 5), 'gust-vent', -8, 55), 'blocked')

const yard = new TrapYard(trapSite(starterBaseLayout('stone', 1)), 1)
const one = yard.place('frost-slick', 0.2, 52.1, 0.3)
assert.ok(one.ok)
if (!one.ok) throw new Error()
assert.deepEqual(one.trap, { id: 1, kind: 'frost-slick', x: 0, z: 52, yaw: 0 })
assert.deepEqual(yard.place('frost-slick', 10, 52, 0), { ok: false, problem: 'kind-limit' })
assert.deepEqual(yard.place('gust-vent', 3, 52, 0), { ok: false, problem: 'crowded' })
assert.ok(yard.place('gust-vent', 6, 52, 0).ok)
assert.equal(yard.traps.length, trapLimit(1).total)
assert.deepEqual(yard.place('ember-pit', -8, 52, 0), { ok: false, problem: 'limit' })
const before = yard.traps
assert.ok(yard.move(1, 0.5, 52, 0)?.ok, 'its own old place is not in its way')
assert.equal(before[0].x, 0, 'an old list stays as it was')
assert.deepEqual(yard.move(1, 5, 52, 0), { ok: false, problem: 'crowded' })
assert.equal(yard.move(99, 0, 52, 0), null)
assert.equal(yard.remove(1)?.kind, 'frost-slick')
assert.equal(yard.remove(1), null)
assert.deepEqual(snapTrap(-0.1, 1.3, -Math.PI / 4), { x: 0, z: 1.5, yaw: (7 * Math.PI) / 4 })
assert.equal(snapTrap(0, 0, Math.PI * 2 - 0.01).yaw, 0)

// a save comes back as it was; what no longer fits is told, rubbish is passed over
const big = new TrapYard(yard.site, 10)
for (const [k, x, z, yaw] of [['spike-barricade', 5, 50, 0], ['spike-barricade', -5, 50, 0], ['ember-pit', 0, 58, 0], ['gust-vent', 0, 30, Math.PI / 4]] as const)
  assert.ok(big.place(k, x, z, yaw).ok, `${k} at ${x},${z}`)
assert.equal(trapSolids(big.traps).length, 2)
const saved: unknown = JSON.parse(JSON.stringify(big.pack()))
const again = new TrapYard(yard.site, 10)
assert.deepEqual(again.load(saved), [])
assert.deepEqual(again.traps, big.traps)
assert.deepEqual(new TrapYard(yard.site, 1).load(saved), ['spike-barricade', 'gust-vent'], 'a smaller base holds fewer, and no two alike')
for (const bad of [null, 3, 'x', {}, { version: 2, traps: [] }, { version: 1, traps: 4 }, { version: 1, traps: [null, 7, { kind: 'constructor', x: 0, z: 52, yaw: 0 }] }])
  assert.deepEqual(again.load(bad), [])
assert.deepEqual(again.load({ version: 1, traps: [{ kind: 'ember-pit', x: 'a', z: 1, yaw: 0 }] }), ['ember-pit'])

const turned = trapsIn([{ id: 1, kind: 'gust-vent', x: 3, z: 50, yaw: 0 }], { x: 0, z: 0, yaw: Math.PI })[0]
near(turned.x, -3, 'turned x')
near(turned.z, -50, 'turned z')
near(turned.yaw, Math.PI, 'turned yaw')

// ---- waves
type Man = TrapBody & { foe?: boolean }
const man = (id: number, x: number, z: number, more: Partial<Man> = {}): Man => ({ id, x, z, radius: 0.4, hp: 100, foe: true, ...more })
const at = (kind: DefenseTrapKind, yaw = 0): PlacedTrap => ({ id: 1, kind, x: 0, z: 0, yaw })
const system = (kind: DefenseTrapKind, yaw = 0): TrapSystem<number, Man> => {
  const s = new TrapSystem<number, Man>([at(kind, yaw)], (b) => b.foe === true)
  s.beginWave()
  return s
}
const run = (s: TrapSystem<number, Man>, men: Man[], time: number, dt = 1 / 60): TrapEvent[] => {
  const all: TrapEvent[] = []
  for (let i = 0; i < Math.round(time / dt); i++) all.push(...s.update(dt, men))
  return all
}
const hits = (e: TrapEvent[]) => e.filter((o) => o.type === 'hit')

// nothing happens in peace, to friends, to the fallen, or to somebody in the air
const peace = new TrapSystem<number, Man>([at('ember-pit')], () => true)
assert.equal(run(peace, [man(1, 0, 0)], 5).length, 0)
for (const m of [man(1, 0, 0, { foe: false }), man(1, 0, 0, { hp: 0 }), man(1, 0, 0, { lift: 1 }), man(1, 9, 0)])
  assert.equal(run(system('ember-pit'), [m], 3).length, 0)

// each one's whole round: stepped on, off, out, armed again on time
for (const kind of DEFENSE_TRAP_KINDS) {
  const spec = DEFENSE_TRAPS[kind]
  const s = system(kind)
  const men = [man(1, 0.3, 0.2)]
  assert.equal(readiness(s.traps[0]), 1)
  const on = run(s, men, spec.fuse + spec.active + 0.1)
  assert.deepEqual(on.filter((e) => e.type !== 'hit').map((e) => e.type), ['triggered', 'fired', 'ended'], kind)
  assert.equal(hits(on).length, spec.every ? Math.round(spec.active / spec.every) : 1, `${kind} hits`)
  assert.equal(s.traps[0].phase, 'cooldown')
  assert.ok(readiness(s.traps[0]) < 0.1)
  men.length = 0
  assert.deepEqual(run(s, men, spec.cooldown - 0.3), [])
  assert.deepEqual(run(s, men, 0.4).map((e) => e.type), ['armed'], `${kind} arms again`)
}

// the same fight at any frame rate
const total = (dt: number): number => hits(run(system('ember-pit'), [man(1, 0, 0.5)], 40, dt)).length
assert.equal(total(1 / 60), total(1 / 30))
assert.ok(Math.abs(total(1 / 60) - total(1 / 5)) <= 1, 'a slow phone')
// (and one long frame does not skip the whole thing)
assert.equal(hits([...system('ember-pit').update(10, [man(1, 0, 0)])]).length, 10)

// the frost slows whoever is on it and a while after, and everybody else not at all
const frost = system('frost-slick')
const walkers = [man(1, 0, 0), man(2, 8, 0)]
run(frost, walkers, 1)
near(frost.speedOf(1), 0.4, 'on the ice')
assert.equal(frost.speedOf(2), 1)
walkers[0].x = 8
run(frost, walkers, 1)
near(frost.speedOf(1), 0.4, 'boots still iced')
run(frost, walkers, 0.4)
assert.equal(frost.speedOf(1), 1)
walkers[0].x = 0
run(frost, walkers, 0.5)
frost.endWave()
assert.equal(frost.speedOf(1), 1, 'the wave is over')
assert.equal(frost.traps[0].phase, 'armed')

// two slows do not add up: the strongest counts
const both = new TrapSystem<number, Man>([at('frost-slick'), { ...at('ember-pit'), id: 2 }], () => true)
both.beginWave()
run(both, [man(1, 0, 0)], 1)
near(both.speedOf(1), 0.4, 'the stronger one')

// the barricade slows even while its spikes are down
const spikes = system('spike-barricade')
run(spikes, [man(1, 1, 0)], 4)
assert.equal(spikes.traps[0].phase, 'cooldown')
near(spikes.speedOf(1), 0.6, 'climbing')

// the vent throws the way it faces; the spikes throw outward
const [gust] = hits(run(system('gust-vent', Math.PI / 2), [man(1, 0.8, 0.5)], 0.4))
if (gust.type !== 'hit') throw new Error()
near(gust.fromX, 0.8 - 1, 'from behind it')
near(gust.fromZ, 0.5, 'straight')
assert.ok(gust.knock >= 22, 'floored')
const [spike] = hits(run(system('spike-barricade'), [man(1, 0, 0.5)], 0.4))
if (spike.type !== 'hit') throw new Error()
assert.deepEqual([spike.fromX, spike.fromZ], [0, 0])

// built in the middle of a wave: it has to be set up first; a new wave finds everything ready
const late = system('gust-vent')
late.add({ id: 2, kind: 'ember-pit', x: 10, z: 0, yaw: 0 })
assert.equal(run(late, [man(1, 10, 0)], 4.5).length, 0)
assert.deepEqual(run(late, [man(1, 10, 0)], 0.6).map((e) => e.type).slice(0, 2), ['armed', 'triggered'])
late.beginWave(false)
assert.notEqual(late.traps[1].phase, 'armed')
late.beginWave()
assert.equal(late.traps[1].phase, 'armed')
assert.ok(late.remove(2) && !late.remove(2))
assert.equal(late.traps.length, 1)

console.log('base defense traps: ok')
