import assert from 'node:assert/strict'
import { BoxGeometry, Mesh } from 'three'
import type { FactionId } from '../../core/index.ts'
import {
  COUNTER_FIRE, blastTurrets, damageTo, drainEvents, focusTurret, heroBlast, makeCounterFire, makeMeshSight, pickTurret,
  shotAt, stepCounterFire, type CounterEvent, type CounterFire, type CounterField, type CounterSquad, type Sight,
} from './index.ts'

// A stand-in for the siege turrets, with the same fields and the same `damage` rule.
interface TestTurret {
  id: string; kind: FactionId; x: number; y: number; z: number; hp: number; phase: string; target: string | null; fired: number
}
const turret = (id: string, x: number, z: number, hp = 650, kind: FactionId = 'flame'): TestTurret =>
  ({ id, kind, x, y: 8, z, hp, phase: 'ready', target: null, fired: 0 })
const open: Sight = () => true
const fieldOf = (turrets: TestTurret[], sees: Sight = open): CounterField => ({
  turrets,
  sees,
  damage: (id, amount) => {
    const t = turrets.find((q) => q.id === id)!
    t.hp = Math.max(0, t.hp - amount)
    if (t.hp === 0) t.phase = 'destroyed'
  },
})
// Flame against Flame: no element advantage either way.
const squad = (id: string, x: number, z: number, more: Partial<CounterSquad> = {}): CounterSquad =>
  ({ id, faction: 'flame', x, y: 0, z, hp: 100, ranged: 6, ...more })
const drain = (s: CounterFire): CounterEvent[] => {
  const out: CounterEvent[] = []
  drainEvents(s, (e) => out.push(e))
  return out
}
const run = (s: CounterFire, f: CounterField, squads: CounterSquad[], time: number, dt = 1 / 60): void => {
  for (let i = Math.round(time / dt); i > 0; i--) stepCounterFire(s, f, squads, dt)
}
const near = (a: number, b: number, why: string, by = 1e-6): void => assert.ok(Math.abs(a - b) <= by, `${why}: ${a}, not ${b}`)

// Soldiers destroy a turret, and it stops firing.
{
  const t = turret('a', 0, 15)
  const f = fieldOf([t])
  const s = makeCounterFire()
  const squads = [squad('q', 0, 0)]
  let downAt = 0
  let firedAtDown = 0
  for (let i = 1; i <= 60 * 60; i++) {
    if (t.phase !== 'destroyed') t.fired++
    stepCounterFire(s, f, squads, 1 / 60)
    if (!downAt && t.phase === 'destroyed') {
      downAt = i / 60
      firedAtDown = t.fired
    }
  }
  assert.ok(downAt > 10 && downAt < 30, `one squad needs a fair while: ${downAt} s`)
  assert.equal(t.fired, firedAtDown, 'no shot after it fell')
  const events = drain(s)
  assert.equal(events.filter((e) => e.type === 'turret-down').length, 1)
  near(events.reduce((n, e) => n + (e.type === 'hit' ? e.dealt : 0), 0), 650, 'never more than its health', 1e-6)
  assert.equal(s.shots.length, 0, 'nobody shoots at a wreck')
  assert.equal(pickTurret(s, f, squads[0]), null)
}

// Focus Turrets: everyone turns on the chosen turret, and each hit does more.
{
  const setup = () => {
    const turrets = [turret('close', 0, 10, 1e5), turret('far', 6, 20, 1e5)]
    return { turrets, f: fieldOf(turrets), s: makeCounterFire(), squads: [squad('q', 0, 0), squad('r', 3, 0)] }
  }
  const plain = setup()
  assert.equal(pickTurret(plain.s, plain.f, plain.squads[0])!.id, 'close')
  run(plain.s, plain.f, plain.squads, 20)
  assert.equal(plain.turrets[1].hp, 1e5)
  const focus = setup()
  assert.equal(focusTurret(focus.s, focus.f, 'far'), true)
  run(focus.s, focus.f, focus.squads, 20)
  assert.equal(focus.turrets[0].hp, 1e5, 'only the chosen one is shot at')
  const perHit = (s: CounterFire): number[] => drain(s).flatMap((e) => (e.type === 'hit' ? [e.dealt] : []))
  const a = perHit(plain.s)
  const b = perHit(focus.s)
  assert.ok(a.length > 15 && b.length > 15)
  near(b[0] / a[0], COUNTER_FIRE.focusDamage, 'focused hits')
  assert.ok(COUNTER_FIRE.focusDamage > 1)

  // The hero's blasts gain from it as well.
  near(damageTo(focus.s, focus.turrets[1], 'flame', 60), 60 * COUNTER_FIRE.focusDamage, 'hero on the focus')
  near(damageTo(focus.s, focus.turrets[0], 'flame', 60), 60, 'hero on another')

  // Called off, or impossible.
  assert.equal(focusTurret(focus.s, focus.f, 'nobody'), false)
  assert.equal(focus.s.focus, 'far', 'a wrong order changes nothing')
  assert.equal(focusTurret(focus.s, focus.f, null), true)
  assert.equal(pickTurret(focus.s, focus.f, focus.squads[0])!.id, 'close')
}

// The order ends with its turret, whoever destroys it; the squads go on to the next.
{
  const turrets = [turret('a', 0, 10, 50), turret('b', 0, 14, 1e5)]
  const f = fieldOf(turrets)
  const s = makeCounterFire()
  focusTurret(s, f, 'a')
  run(s, f, [squad('q', 0, 0)], 6)
  const down = drain(s).find((e) => e.type === 'turret-down')
  assert.deepEqual(down, { type: 'turret-down', turret: 'a', source: 'soldiers', by: 'q', wasFocus: true })
  assert.equal(s.focus, null)
  assert.ok(turrets[1].hp < 1e5)
  assert.equal(focusTurret(s, f, 'a'), false, 'a wreck cannot be chosen')
  focusTurret(s, f, 'b')
  turrets[1].phase = 'destroyed'
  stepCounterFire(s, f, [], 0.1)
  assert.equal(s.focus, null)
}

// Without an order a squad answers the turret that aims at it, and one it cannot reach does not stop it fighting.
{
  const turrets = [turret('close', 0, 10), turret('shooter', 0, 18), turret('away', 0, 60)]
  const f = fieldOf(turrets)
  const s = makeCounterFire()
  const q = squad('q', 0, 0)
  turrets[1].target = 'q'
  stepCounterFire(s, f, [q], 0.01)
  turrets[1].target = null
  assert.equal(pickTurret(s, f, q)!.id, 'shooter', 'remembered between its shots')
  focusTurret(s, f, 'away')
  assert.equal(pickTurret(s, f, q)!.id, 'shooter')
  focusTurret(s, f, 'close')
  assert.equal(pickTurret(s, f, q)!.id, 'close', 'the order comes first')
}

// Who does not shoot: the dead, squads without ranged soldiers, and those too far off. Fewer soldiers do less.
{
  const t = turret('a', 0, 15, 1e5)
  const f = fieldOf([t])
  const s = makeCounterFire()
  run(s, f, [squad('dead', 0, 0, { hp: 0 }), squad('shields', 0, 0, { ranged: 0 }), squad('far', 0, -8)], 5)
  assert.equal(t.hp, 1e5)
  const lost = (more: Partial<CounterSquad>): number => {
    const one = turret('a', 0, 15, 1e5)
    run(makeCounterFire(), fieldOf([one]), [squad('q', 0, 0, more)], 10)
    return 1e5 - one.hp
  }
  near(lost({ ranged: 2 }) * 3, lost({ ranged: 6 }), 'by the head', 1e-4)
  near(lost({ power: 1.5 }), lost({}) * 1.5, 'power', 1e-4)
  assert.ok(lost({ faction: 'tide' }) > lost({}) && lost({ faction: 'gale' }) < lost({}), 'the element advantage')
}

// The same at any frame rate.
{
  const at = (dt: number): number => {
    const t = turret('a', 0, 15, 1e5)
    run(makeCounterFire(), fieldOf([t]), [squad('q', 0, 0)], 30, dt)
    return 1e5 - t.hp
  }
  const one = COUNTER_FIRE.soldier.damage * 6
  for (const dt of [1 / 30, 1 / 120, 0.5]) near(at(dt), at(1 / 60), `dt ${dt}`, one + 1e-6)
}

// The hero's blast: goes for the turret aimed at, splashes, needs sight and reach.
{
  const turrets = [turret('a', 0, 20), turret('beside', 1.5, 20), turret('b', 15, 20)]
  const f = fieldOf(turrets)
  const s = makeCounterFire()
  const from = { faction: 'flame' as const, x: 0, y: 1.4, z: 0 }
  assert.equal(heroBlast(s, f, { ...from, dirX: 0, dirY: -0.5, dirZ: -1 }), null, 'aimed away')
  assert.equal(heroBlast(s, f, { ...from, dirX: 0, dirY: 0, dirZ: 0 }), null)
  assert.equal(s.shots.length, 0)
  assert.equal(heroBlast(s, f, { ...from, dirX: 0, dirY: 6.6, dirZ: 20 }), 'a')
  const p = { x: 9, y: 9, z: 9 }
  shotAt(s.shots[0], p)
  assert.deepEqual(p, { x: 0, y: 1.4, z: 0 })
  run(s, f, [], 1)
  near(turrets[0].hp, 650 - 60, 'the one aimed at')
  assert.ok(turrets[1].hp < 650 && turrets[1].hp > 650 - 60, 'the one beside it gets less')
  assert.equal(turrets[2].hp, 650)
  assert.equal(heroBlast(s, fieldOf(turrets, () => false), { ...from, dirX: 0, dirY: 6.6, dirZ: 20 }), null, 'behind a wall')
  assert.equal(heroBlast(s, f, { ...from, z: -20, dirX: 0, dirY: 6.6, dirZ: 40 }), null, 'too far')
  // A move the game flies itself; enough of them destroy a turret.
  drain(s)
  for (let i = 0; i < 20; i++) blastTurrets(s, f, 'flame', 15, 8, 20)
  assert.equal(turrets[2].phase, 'destroyed')
  assert.equal(drain(s).filter((e) => e.type === 'turret-down' && e.source === 'hero').length, 1)
}

// Line of sight on real meshes: cover hides, a fallen wall does not, the turret's own tower does not.
{
  const wall = new Mesh(new BoxGeometry(10, 12, 1))
  wall.position.set(0, 6, 7)
  const tower = new Mesh(new BoxGeometry(6, 10, 6))
  tower.position.set(0, 5, 20)
  for (const m of [wall, tower]) m.updateMatrixWorld()
  const sight = makeMeshSight()
  sight.add(tower)
  const see = (x: number): boolean => sight.sees(x, 1.4, 0, 0, 11, 20)
  assert.equal(see(0), true, 'over its own rim')
  sight.add(wall)
  assert.equal(see(0), false)
  assert.equal(see(20), true, 'round the side')
  wall.visible = false
  assert.equal(see(0), true)
  wall.visible = true

  // A squad behind the wall holds its fire, and begins once the wall is gone.
  const t = { ...turret('a', 0, 20, 1e5), y: 11 }
  const f = fieldOf([t], sight.sees)
  const s = makeCounterFire()
  const squads = [squad('q', 0, 0)]
  run(s, f, squads, 5)
  assert.equal(t.hp, 1e5)
  assert.equal(drain(s).length, 0)
  sight.remove(wall)
  run(s, f, squads, 5)
  assert.ok(t.hp < 1e5)

  // Given the bounds-tree library, it is the one that answers; a shared geometry gets one tree.
  let trees = 0
  let rays = 0
  const fast = makeMeshSight({
    MeshBVH: class { constructor() { trees++ } },
    acceleratedRaycast: (_ray, hits) => {
      rays++
      hits.push({ distance: 1 } as never)
    },
  })
  const g = new BoxGeometry()
  fast.add(new Mesh(g))
  fast.add(new Mesh(g))
  assert.equal(trees, 1)
  assert.equal(fast.sees(0, 0, 0, 0, 0, 20), false)
  assert.equal(rays, 1, 'one blocker is enough')
  fast.clear()
  assert.equal(fast.sees(0, 0, 0, 0, 0, 20), true)
}

// Sight checks stay few, and shots are used again.
{
  let rays = 0
  const turrets = Array.from({ length: 7 }, (_, i) => turret(`t${i}`, i * 2 - 6, 15, 1e6))
  const squads = Array.from({ length: 8 }, (_, i) => squad(`q${i}`, i - 4, 0))
  const s = makeCounterFire()
  run(s, fieldOf(turrets, () => { rays++; return false }), squads, 10)
  assert.ok(rays <= 7 * 8 * 4 * 10 + 56, `${rays} rays in 10 s, nobody in sight`)
  run(s, fieldOf(turrets), squads, 60)
  assert.ok(s.shots.length + s.spare.length <= 8, 'a pool the size of what flies at once')
}

console.log('bases siege counter-fire: ok')
