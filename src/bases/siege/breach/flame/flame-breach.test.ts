import assert from 'node:assert/strict'
import {
  FLAME_BREACH, douseFlame, fireOn, flameLook, inFlameReach, makeFlameBreach, pickFlameTarget, stepFlameBreach,
  type FlameEvent, type FlamePart, type FlameSquad, type Material,
} from './index.ts'

type TestPart = { -readonly [K in keyof FlamePart]: FlamePart[K] }

/** A part 10 m wide and 3 m deep, its left end at `x`. */
const part = (id: string, x: number, material: Material, hp = 2000): TestPart => ({
  id, kind: 'wall', box: { minX: x, maxX: x + 10, minZ: 0, maxZ: 3 }, maxHp: hp, hp, material,
})
const squad = (target: string | null, x = 5, soldiers = 6): FlameSquad => ({ x, z: 8, soldiers, target })

function setup(parts: TestPart[]) {
  const breach = makeFlameBreach(parts)
  const hurt = (id: string, damage: number): void => {
    const p = parts.find((q) => q.id === id)!
    p.hp = Math.max(0, p.hp - damage)
  }
  /** Runs for `seconds`; every event with the time it came. */
  const run = (seconds: number, squads: FlameSquad[], dt = 0.05): (FlameEvent & { t: number })[] => {
    const log: (FlameEvent & { t: number })[] = []
    for (let i = 1; i <= Math.round(seconds / dt); i++)
      for (const e of stepFlameBreach(breach, dt, squads, hurt)) log.push({ ...e, t: i * dt })
    return log
  }
  return { breach, run }
}
const types = (log: FlameEvent[]) => log.map((e) => `${e.type} ${e.id}`)

// A channelled part catches, loses health bit by bit, and falls.
function timeToFall(material: Material, soldiers = 6, dt = 0.05): number {
  const p = part('a', 0, material)
  const { run } = setup([p])
  assert.deepEqual(types(run(1, [squad('a', 5, soldiers)], dt)), [])
  assert.equal(p.hp, p.maxHp, 'nothing is lost before it catches')
  let last = p.hp
  for (let s = 1; s < 400; s++) {
    const log = run(1, [squad('a', 5, soldiers)], dt)
    assert.ok(last - p.hp < p.maxHp * 0.15, 'over time, not at a blow')
    last = p.hp
    const end = log.find((e) => e.type === 'burnt-through')
    if (end) return s + end.t
  }
  return Infinity
}
const wood = timeToFall('wood')
const stone = timeToFall('stone')
assert.ok(wood > 20 && wood < 40, `timber falls in ${wood} s`)
assert.ok(stone > wood * 1.7 && stone < 90, `stone holds longer: ${stone} s`)
assert.ok(timeToFall('wood', 3) > wood * 1.7, 'half a squad is slower')
assert.ok(timeToFall('wood', 12) < wood * 0.6, 'two squads are faster')
assert.equal(timeToFall('wood', 60), timeToFall('wood', 12), 'more than two squads add nothing')
for (const dt of [1 / 60, 1 / 30, 0.1]) assert.ok(Math.abs(timeToFall('wood', 6, dt) - wood) <= 0.11, `the same at ${dt} s a frame`)

// Gates are timber and walls are stone unless a part says otherwise.
{
  const gate: FlamePart = { id: 'g', kind: 'gate', box: part('g', 0, 'wood').box, maxHp: 1, hp: 1 }
  const b = makeFlameBreach([gate, { ...gate, id: 'w', kind: 'wall' }])
  assert.deepEqual(b.fires.map((f) => f.material), ['wood', 'stone'])
}

// Nothing happens out of reach, without soldiers, without a target or with an unknown one.
for (const s of [{ ...squad('a'), z: 3 + FLAME_BREACH.reach + 0.1 }, squad('a', 5, 0), squad(null), squad('nowhere')]) {
  const p = part('a', 0, 'wood')
  const { run, breach } = setup([p])
  assert.deepEqual(run(10, [s]), [])
  assert.equal(p.hp, p.maxHp)
  assert.equal(breach.fires[0].heat, 0)
}

// Let go of too soon, a part cools again.
{
  const { run, breach } = setup([part('a', 0, 'wood')])
  run(2, [squad('a')])
  assert.ok(breach.fires[0].heat > 0.5)
  assert.deepEqual(run(10, []), [])
  assert.equal(breach.fires[0].heat, 0)
}

// Left alone, timber burns on for a while; stone goes out soon.
for (const m of ['wood', 'stone'] as const) {
  const p = part('a', 0, m)
  const { run } = setup([p])
  run(FLAME_BREACH.ignite[m] + 0.25, [squad('a')])
  const before = p.hp
  const log = run(30, [])
  assert.deepEqual(types(log), ['out a'])
  assert.ok(Math.abs(log[0].t - FLAME_BREACH.linger[m]) <= 0.3)
  assert.ok(p.hp < before && p.hp > 0)
}

// Fire spreads along touching timber, not to stone and not across a gap.
{
  const parts = [part('gate', 0, 'wood', 4000), part('b', 10, 'wood', 4000), part('c', 20, 'wood', 4000), part('stone', -10, 'stone'), part('far', 32, 'wood')]
  const { run } = setup(parts)
  const lit = run(25, [squad('gate')]).filter((e) => e.type === 'ignite')
  assert.deepEqual(types(lit), ['ignite gate', 'ignite b', 'ignite c'])
  assert.deepEqual(lit.map((e) => e.type === 'ignite' && e.spread), [false, true, true])
  const { after, time } = FLAME_BREACH.spread
  assert.ok(Math.abs(lit[1].t - lit[0].t - after - time) <= 0.5)
  assert.ok(parts[1].hp < 4000 && parts[2].hp < 4000)
  assert.equal(parts[3].hp, parts[3].maxHp)
  assert.equal(parts[4].hp, parts[4].maxHp)
}

// Two timbers do not relight each other for ever, but a squad can light a charred one again.
{
  const { run, breach } = setup([part('a', 0, 'wood', 1e6), part('b', 10, 'wood', 1e6)])
  run(3, [squad('a')])
  assert.deepEqual(types(run(120, [])), ['ignite b', 'out a', 'out b'])
  assert.ok(breach.fires.every((f) => !f.burning && f.charred))
  assert.deepEqual(types(run(3, [squad('a')])), ['ignite a'])
}

// Water puts it out; frost does too, and must be thawed first.
{
  const p = part('a', 0, 'wood')
  const { run, breach } = setup([p])
  run(5, [squad('a')])
  assert.equal(douseFlame(breach, 'a'), true)
  assert.equal(douseFlame(breach, 'a'), false)
  assert.equal(douseFlame(breach, 'nowhere'), false)
  const wet = p.hp
  assert.deepEqual(run(5, []), [])
  assert.equal(p.hp, wet)

  run(5, [squad('a')])
  p.frozenLeft = 6
  const frozen = p.hp
  assert.deepEqual(types(run(FLAME_BREACH.thaw.time - 0.5, [squad('a')])), ['out a'])
  assert.equal(p.hp, frozen, 'ice shields it')
  run(0.5, [squad('a')])
  assert.ok(Math.abs(frozen - p.hp - p.maxHp * FLAME_BREACH.thaw.blow) < 1e-6, 'one blow breaks the ice')
  p.frozenLeft = 0
  assert.deepEqual(types(run(3, [squad('a')])), ['ignite a'])
}

// Knocked down by somebody else, a burning part ends its fire once and stays quiet.
{
  const p = part('a', 0, 'wood')
  const { run } = setup([p])
  run(4, [squad('a')])
  p.hp = 0
  assert.deepEqual(types(run(10, [squad('a')])), ['burnt-through a'])
}

// Timber first, even when stone is nearer; then whatever stands.
{
  const parts = [part('stone', 0, 'stone'), part('gate', 10, 'wood')]
  for (const list of [parts, [...parts].reverse()]) {
    const { breach } = setup(list)
    assert.equal(pickFlameTarget(breach, 5, 8, 20), 'gate')
    assert.equal(pickFlameTarget(breach, 5, 8, 6), 'stone')
    assert.equal(pickFlameTarget(breach, 5, 80, 20), null)
  }
  parts[1].hp = 0
  assert.equal(pickFlameTarget(setup(parts).breach, 5, 8, 20), 'stone')
  assert.equal(inFlameReach(parts[1], 15, 5), false)
}

// The look: it reddens, catches, and glows more as it gives way.
{
  const { run, breach } = setup([part('a', 0, 'wood')])
  const f = fireOn(breach, 'a')!
  const out = { glow: 0, flame: 0 }
  assert.deepEqual(flameLook(f, out), { glow: 0, flame: 0 })
  run(1.5, [squad('a')])
  flameLook(f, out)
  assert.ok(out.glow > 0 && out.glow < 0.5 && out.flame === 0)
  run(5, [squad('a')])
  const early = flameLook(f, out).glow
  assert.equal(out.flame, 1)
  run(10, [squad('a')])
  assert.ok(flameLook(f, out).glow > early && out.glow <= 1)
}

// Time that is no time does nothing.
{
  const { breach } = setup([part('a', 0, 'wood')])
  for (const dt of [0, -1, NaN, Infinity]) assert.equal(stepFlameBreach(breach, dt, [squad('a')], () => {}).length, 0)
  assert.equal(breach.carry, 0)
}

console.log('flame-breach: ok')
