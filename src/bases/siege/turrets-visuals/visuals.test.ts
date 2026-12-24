// The drawing itself, without a screen: pools, slots and what a tick costs with 40 shots in the air.
// Run with --experimental-transform-types: the game's effect classes use parameter properties, which node's plain
// type stripping does not take (see README.md).
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { StandIn } from './lab/stand-in.ts'
import { LIMITS, SHOTS } from './rules.ts'

// A picture never arrives in node: the loader only needs something to hang its listeners on.
Object.assign(globalThis, { document: { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) } })
const { SiegeTurretVisuals } = await import('./index.ts')
const { setPlumes } = await import('../../../game/plumes.ts')
const { Plumes } = await import('../../../game/plume-visuals.ts')

// ---- the whole of it, on a stand-in for the simulation ----
const flat = (): number => 0
const scene = new THREE.Scene()
const cards = new Plumes(scene)
const vis = new SiegeTurretVisuals(scene, { ground: flat, surface: (_x, _y, z, out) => (z > 90 ? (out.set(0, 0, -1), true) : false) })
const root = scene.getObjectByName('siege-turrets')!
const mesh = (n: number): THREE.InstancedMesh => root.children[n] as THREE.InstancedMesh
const DT = 1 / 60

{
  const sim = new StandIn()
  FACTION_IDS.forEach((k, i) => sim.add(k, i * 10, 11, 0, i * 10, 0, 20))
  for (let t = 0; t < 9; t += DT) {
    sim.step(DT)
    vis.update(sim.turrets, sim.shots, sim.events, DT)
    assert.equal(vis.info().flying, sim.shots.length, 'every shot in the air is drawn, and none that has landed')
    for (const o of root.children) if (o instanceof THREE.InstancedMesh) for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(o.instanceMatrix.array[i])) assert.ok(false, 'a copy with no place')
  }
  const i = vis.info()
  assert.equal(i.turrets, 4)
  assert.ok(i.fired > 14 && i.marks > 10 && i.dropped === 0, JSON.stringify(i))

  // a wreck stops, loses its crew and stays
  sim.turrets[0].phase = 'destroyed'
  vis.update(sim.turrets, [], [], DT)
  assert.equal(vis.info().turrets, 4)
  // a turret taken off the field goes
  vis.update(sim.turrets.slice(1), [], [], DT)
  assert.equal(vis.info().turrets, 3)
  // a shot that is gone with no impact (a spent bolt) fades out by itself
  vis.clear()
  assert.deepEqual([vis.info().turrets, vis.info().trails, vis.info().pieces], [0, 0, 0])
}

{
  // a bolt that is shot and strikes in one and the same tick still leaves its line
  const sim = new StandIn()
  const t = sim.add('gale', 0, 11, 0, 0, 1, 20)
  vis.update([t], [], [], DT)
  vis.update([t], [], [{ type: 'fired', turret: t.id, kind: 'gale', shot: 9 }, { type: 'impact', kind: 'gale', shot: 9, x: 0, y: 1, z: 20, radius: 0 }], DT)
  assert.equal(vis.info().trails, 1)
  for (let s = 0; s < SHOTS.gale.linger + 0.05; s += DT) vis.update([t], [], [], DT)
  assert.equal(vis.info().trails, 0)
  // other events pass by
  vis.update([t], [], [{ type: 'hit', kind: 'gale' }, { type: 'squad-down' }], DT)
  // a blow on a wall, and one high in the air that marks nothing
  const before = vis.info().marks
  vis.impact('stone', 0, 3, 95)
  vis.impact('gale', 0, 6, 20)
  assert.equal(vis.info().marks, before + 1)
  vis.clear()
}

// ---- 40 shots at once: enough room, no new objects, little time ----
{
  const memory = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const clock = (globalThis as unknown as { performance: { now(): number } }).performance
  const sim = new StandIn()
  const lobs: FactionId[] = ['flame', 'stone', 'tide']
  for (let i = 0; i < 8; i++) sim.add(FACTION_IDS[i % 4], i * 8 - 28, 11, 0, i * 8 - 28, 0, 20, i * 0.2)
  const throwers = sim.turrets.filter((t) => lobs.includes(t.kind))
  let shot = 0
  const fill = (): void => {
    while (sim.shots.length < 40) {
      const t = throwers[shot % throwers.length]
      sim.shoot(t, ((shot * 7.3) % 50) - 25, 0, 8 + ((shot * 5.1) % 20))
      shot++
    }
  }
  const objects = (): number => {
    let n = 0
    scene.traverse(() => n++)
    return n
  }
  const tick = (): void => {
    fill()
    sim.step(DT)
    fill()
    vis.update(sim.turrets, sim.shots, sim.events, DT)
  }
  for (let i = 0; i < 1200; i++) tick() // (compiled by now)
  const made = objects(), arrays = root.children.map((_, i) => mesh(i).instanceMatrix?.array)
  const shotsBefore = shot
  let spent = 0, worst = 0, heap = 0, least = Infinity, counted = 0
  for (let i = 0; i < 1800; i++) {
    fill()
    sim.step(DT)
    fill()
    // the memory the drawing takes, less what asking takes
    const m0 = memory.memoryUsage().heapUsed, m1 = memory.memoryUsage().heapUsed
    const at = clock.now()
    vis.update(sim.turrets, sim.shots, sim.events, DT)
    const ms = clock.now() - at
    const grown = memory.memoryUsage().heapUsed - m1 - (m1 - m0)
    if (grown > -4096 && m1 >= m0) { // (not where the collector ran)
      heap += grown
      counted++
    }
    spent += ms
    worst = Math.max(worst, ms)
    least = Math.min(least, vis.info().flying)
  }
  const shots = shot - shotsBefore
  assert.ok(least >= 40, `40 in the air all the while (${least})`)
  assert.equal(vis.info().dropped, 0)
  assert.equal(objects(), made, 'a shot makes no objects')
  arrays.forEach((a, i) => assert.ok(mesh(i).instanceMatrix?.array === a, 'the pools never grow'))
  assert.ok(counted > 900)
  const perTick = heap / counted
  // (what is left is the engine boxing numbers on their way into three.js and the soft cards; an object a shot would show)
  assert.ok(perTick < 16384, `${perTick.toFixed(0)} bytes a tick with 40 shots up`)
  assert.ok(spent / 1800 < 4, `${(spent / 1800).toFixed(2)} ms a tick`)
  console.log(`turrets-visuals: ${shots} shots, 40+ in the air: ${(spent / 1800).toFixed(3)} ms a tick (worst ${worst.toFixed(2)}), ${perTick.toFixed(0)} bytes a tick`)
}

// ---- more than there is room for: the oldest trail goes, a flying shot never does ----
{
  vis.clear()
  const many = Array.from({ length: LIMITS.shots + 5 }, (_, i) => ({ id: 1e6 + i, kind: 'tide' as const, turret: 'x', x: i, y: 5, z: 0, vx: 0, vy: 0, vz: 5 }))
  vis.update([], many, [], DT)
  assert.equal(vis.info().flying, LIMITS.shots)
  assert.equal(vis.info().dropped, 5)
}
cards.clear()
setPlumes(null)
vis.dispose()
assert.equal(scene.getObjectByName('siege-turrets'), undefined)
console.log('turrets-visuals ok')
