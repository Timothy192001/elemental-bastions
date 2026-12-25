// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/base-growth-and-army-camp/base-growth-and-army-camp.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { StreetPropLibrary } from '../../bases/city-details/street-props/index.ts'
import { addTroops, newRoster, TROOP_ROLES, TROOP_TIERS } from '../../bases/army/roster/index.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { buildShapes, inside, pushOut, type BaseCollider } from '../../bases/walker/index.ts'
import { ArmyCamp, RISE } from './camp.ts'
import {
  ARMY, cornersOf, countsOf, growthOf, isFree, KINDS, LOOP_LENGTH, loopOf, MARCH, marchAt, patrolOf, placesOf, rankOf, solidOf, standing, STARTER,
  type Growth, type Quality,
} from './rules.ts'
import { readGrowth } from './state.ts'

const box = (x: number, z: number, w: number, d: number, height = 2): BaseCollider =>
  ({ kind: 'box', minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, height })
const at = (tier: 1 | 2 | 3, victories: number, army: number): Growth => ({ tier, victories, army })
const total = (g: Growth): number => Object.values(countsOf(g)).reduce((a, b) => a + b, 0)
const FULL = at(3, 20, 60)
const plans = Object.fromEntries(FACTION_IDS.map((f) => [f, planCityDetails(f)])) as Record<string, ReturnType<typeof planCityDetails>>

// ---- how far the base has come
assert.deepEqual(STARTER, at(1, 0, 20), 'a new base: tier 1, no victory, the garrison of 20')
assert.deepEqual([1, 3, 4, 7, 8, 10].map((level) => growthOf(level, 0, 0).tier), [1, 1, 2, 2, 3, 3])
assert.deepEqual([0, 7, 25, 40, 900].map((n) => growthOf(1, 0, n).army), [20, 27, 45, 60, 60], 'the army goes from 20 to 60 and no further')
for (const junk of [undefined, null, NaN, -4, 'x', {}]) assert.deepEqual(growthOf(junk, junk, junk), STARTER)
assert.equal(growthOf(1, Infinity, Infinity).army, ARMY.most)
assert.deepEqual([0, 20, 29, 30, 40, 50, 59, 60, 99].map(rankOf), [0, 0, 0, 1, 2, 3, 3, 4, 4])
{
  const read = (v: unknown): Growth => readGrowth({ hook: <T>() => v as T }, 'tide')
  const levels = { 'citadel-vault': 8, 'training-ground': 2 }
  const roster = newRoster(40)
  assert.deepEqual(read({ profile: { levels, rosters: { tide: roster } } }), at(3, 0, 20), 'nobody trained yet: the garrison')
  const { roster: more } = addTroops(roster, { role: TROOP_ROLES[0], tier: TROOP_TIERS[0], count: 13 })
  assert.deepEqual(read({ profile: { levels, rosters: { tide: more } } }), at(3, 0, 33), 'and with 13 trained')
  for (const none of [null, undefined, {}, { profile: null }, { profile: { levels: null, rosters: 4 } }]) assert.deepEqual(read(none), STARTER)
  assert.deepEqual(readGrowth({ hook: () => { throw new Error('no') } }, 'stone'), STARTER, 'never throws')
}

// ---- how much of what
assert.deepEqual(countsOf(STARTER), { banner: 0, rack: 1, shields: 1, tent: 1, stores: 1, fire: 0 })
assert.deepEqual(countsOf(FULL), { banner: 8, rack: 6, shields: 5, tent: 5, stores: 5, fire: 1 })
assert.deepEqual([1, 2, 3].map((t) => total(at(t as 1, 0, 20))), [4, 8, 11], 'more in the yard with each tier')
assert.deepEqual([0, 1, 2, 3, 6, 10, 15, 20, 500].map((v) => countsOf(at(1, v, 20)).banner), [0, 1, 1, 2, 3, 4, 5, 6, 6], 'banners for victories')
assert.deepEqual([20, 30, 40, 50, 60].map((a) => countsOf(at(1, 0, a)).tent), [1, 2, 3, 4, 5], 'a tent for every ten soldiers more')
assert.deepEqual([20, 30, 40, 50, 60].map((a) => patrolOf(a, 'high')), [2, 3, 4, 5, 6])
assert.deepEqual([20, 30, 40, 50, 60].map((a) => patrolOf(a, 'low')), [2, 2, 3, 3, 4], 'fewer on phones, never none')
for (const tier of [1, 2, 3] as const) for (let army = 20; army < 60; army += 5) for (const v of [0, 2, 9, 30]) for (const k of KINDS) {
  const now = countsOf(at(tier, v, army))[k]
  assert.ok(countsOf(at(tier, v, army + 5))[k] >= now && countsOf(at(tier, v + 1, army))[k] >= now && (tier === 3 || countsOf(at((tier + 1) as 2, v, army))[k] >= now), 'growing takes nothing away')
}

// ---- where
/** Other features' own ground (base-tier-upgrades keeps the same list): a place and how far round it. */
const OTHERS = [
  [-14, 0, 4], [12.5, -4.5, 3.6], [23.6, -15.4, 2.4], [7, 16.6, 1], [-8.5, -7, 1.2], [13.6, 1.2, 1.2], [7.5, -8, 0.8], [9, 32.4, 0.8], [-9, 32.4, 0.8],
  [-15.2, 12.6, 0.8], [15.4, 12.5, 0.8], [5.6, 21, 0.9], [-5.6, 21, 0.9], [16.5, -21.5, 0.6], [-16.5, -21.5, 0.6], [16.8, 25.5, 0.6], [-16.8, 25.5, 0.6],
  [6.5, 25, 0.5], [-6.5, 25, 0.5], [12.5, 25, 0.5], [-12.5, 25, 0.5], [9, -11, 0.5], [-9, -11, 0.5], [4.4, 28.2, 0.6], [-4.4, 28.2, 0.6],
] as const

for (const f of FACTION_IDS) {
  const { layout, waypoints, points } = plans[f]
  const places = placesOf(layout)
  const all = standing(places, FULL, [])
  for (const k of KINDS) {
    assert.equal(all.filter((i) => places[i].kind === k).length, countsOf(FULL)[k], `${f}: every ${k} finds its place`)
    assert.ok(places.filter((p) => p.kind === k).length >= countsOf(FULL)[k])
  }
  const { inner } = layout.walls
  for (const p of places) {
    const what = `${f}: ${p.shape} at ${p.x}, ${p.z}`
    const [solid] = buildShapes([solidOf(p)])
    for (const [x, z] of cornersOf(p)) assert.ok(x > inner.minX && x < inner.maxX && z > inner.minZ && z < inner.maxZ, `${what} is inside the walls`)
    for (let a = 0; a < 1; a += 0.05) for (const w of layout.paths) {
      const [x, z] = [w.start.x + (w.end.x - w.start.x) * a, w.start.z + (w.end.z - w.start.z) * a]
      const o = pushOut([solid], x, z, w.width / 2)
      assert.ok(Math.hypot(o.x - x, o.z - z) < 1e-6, `${what} is off ${w.id}`)
    }
    const clear = (x: number, z: number, r: number, of: string): void => {
      const o = pushOut([solid], x, z, r)
      assert.ok(!inside(solid, x, z) && Math.hypot(o.x - x, o.z - z) < 1e-6, `${what} is clear of ${of}`)
    }
    for (const q of plots) clear(q.x, q.z, 3.6, 'the building plots')
    for (const q of [...points, ...layout.interactions]) clear(q.x, q.z, 1.8, 'the doors')
    for (const q of waypoints) clear(q.x, q.z, 0.6, `${q.id}`)
    for (const [x, z, r] of OTHERS) clear(x, z, r, `what stands at ${x}, ${z}`)
  }
  // one can walk between any two of them
  for (const [i, p] of places.entries()) for (const q of places.slice(i + 1)) {
    const [solid] = buildShapes([solidOf(q)])
    for (const [x, z] of cornersOf(p)) {
      const o = pushOut([solid], x, z, 0.8)
      assert.ok(Math.hypot(o.x - x, o.z - z) < 1e-6, `${f}: ${p.shape} (${p.x}, ${p.z}) and ${q.shape} (${q.x}, ${q.z}) leave a way through`)
    }
  }
  // what stood there stays there: growth only adds
  let was: number[] = []
  for (const g of [STARTER, at(1, 1, 24), at(1, 3, 33), at(2, 6, 41), at(3, 12, 55), FULL]) {
    const now = standing(places, g, [])
    assert.ok(was.every((i) => now.includes(i)) && now.length > was.length, `${f}: ${was.length} -> ${now.length}`)
    was = now
  }
  // the marching file's way
  const loop = loopOf(layout, [])!
  const p = { x: 0, z: 0, yaw: 0 }
  const q = { x: 0, z: 0, yaw: 0 }
  for (let s = 0; s < LOOP_LENGTH * 1.2; s += 0.1) {
    marchAt(loop, s, p)
    marchAt(loop, s + 0.1, q)
    assert.ok(Math.abs(Math.hypot(q.x - p.x, q.z - p.z) - 0.1) < 2e-3, 'evenly round, over the seams too')
    assert.ok((q.x - p.x) * Math.sin(p.yaw) + (q.z - p.z) * Math.cos(p.yaw) > 0.099, 'and facing where they go')
    assert.ok(Math.abs(p.x) > MARCH.open, 'the middle stays open')
    for (const w of layout.paths.filter((w) => w.id.startsWith('avenue'))) assert.ok(distanceToSegment(w.start, w.end, p.x, p.z) > w.width / 2 + 0.5)
  }
}
{
  const { layout } = plans.stone
  const places = placesOf(layout)
  const [first, second] = places.filter((p) => p.kind === 'rack')
  const taken = buildShapes([box(first.x + 0.5, first.z, 0.4, 0.4)])
  assert.ok(!isFree(first, taken) && isFree(second, taken))
  assert.ok(!isFree(first, buildShapes([box(first.x, first.z, 9, 9)])), 'not in the middle of a house')
  assert.equal(places[standing(places, STARTER, taken).find((i) => places[i].kind === 'rack')!], second, 'a taken place is passed over')
  assert.equal(standing(places, FULL, buildShapes([box(0, 0, 90, 90)])).length, 0)
  const l = loopOf(layout, [])!
  const other = loopOf(layout, buildShapes([box(l.x, l.z + MARCH.turn, 1, 1)]))
  assert.ok(other && other.x * l.x < 0, 'something built in their way: they march on the other side')
  assert.equal(loopOf(layout, buildShapes([box(0, 0, 90, 90)])), null)
}

// ---- a whole camp, without a picture
for (const f of FACTION_IDS) {
  const quality: Quality = f === 'flame' ? 'high' : f === 'gale' ? 'medium' : 'low'
  const plan = planCityDetails(f)
  const library = new StreetPropLibrary({ theme: f, seed: 5 })
  const scene = new THREE.Scene()
  const guard = { kind: 'citizen' as const, x: 0, z: 0, radius: 0.32 }
  const colliders = [box(0, -33, 14, 8, 9)]
  const calls = { colliders: 0, updates: 0, disposed: 0, ended: 0, rim: 0 }
  // (a city's own ways are its class's: they must be found again afterwards)
  class City {
    plan = plan; quality = quality; view = 'outpost'; scene = scene; library = library
    onColliders = (): void => { calls.colliders++ }
    colliders(): BaseCollider[] { return colliders }
    people(): unknown[] { return [guard] }
    rim(): void { calls.rim++ }
    switchView(v: string): void { this.view = v }
    update(): void { calls.updates++ }
    dispose(): void { calls.disposed++ }
  }
  const fake = new City()
  const world = fake as unknown as ConstructorParameters<typeof ArmyCamp>[0]
  const ways = plan.waypoints.length
  let growth: Growth = STARTER
  const camp = new ArmyCamp(world, { growth, seen: null, quality, calm: false, read: () => growth, ended: () => calls.ended++ })
  assert.deepEqual(camp.info().kinds, { rack: 1, shields: 1, tent: 1, stores: 1 })
  assert.equal(camp.info().marching, 2)
  assert.ok(!camp.info().rising, 'the first time it all simply stands there')
  assert.equal(calls.rim, 1)
  assert.equal(world.colliders().length, 1 + camp.now.length)
  assert.equal(world.people().length, 1 + 2)
  assert.ok(plan.waypoints.length > ways, 'the way they march is spoken for')
  const camera = new THREE.PerspectiveCamera()
  const player = { x: 0, z: 15 }
  const go = (seconds: number, dt = 1 / 30): void => {
    for (let t = 0; t < seconds; t += dt) world.update(dt, player as never, camera, null as never)
  }
  go(0.1)
  assert.ok(calls.updates > 0, 'the city goes on')

  // growth: the same buffers, the same material, not one thing more in the scene
  const meshes = (): THREE.Mesh[] => {
    const out: THREE.Mesh[] = []
    scene.traverse((o) => { if (o instanceof THREE.Mesh) out.push(o) })
    return out
  }
  const before = meshes()
  const buffers = before.map((m) => [m.geometry, m.geometry.index?.array, m.geometry.attributes.position.array])
  const [stood, fresh] = ['army-camp', 'army-camp-new'].map((n) => before.find((m) => m.name === n)!)
  assert.equal(stood.material, library.material, 'drawn with the props\' own material')
  assert.equal(stood.geometry.attributes.position, fresh.geometry.attributes.position, 'one set of buffers for both')
  assert.ok(stood.castShadow === (quality !== 'low'), 'no shadow pass on phones')
  const solid = { calls: calls.colliders, count: world.colliders().length }
  growth = at(3, 11, 52)
  camp.grow(growth)
  assert.equal(calls.colliders, solid.calls + 1, 'the walker hears of it, once')
  assert.ok(world.colliders().length > solid.count)
  assert.ok(camp.info().rising && fresh.visible && stood.visible)
  assert.ok(fresh.position.y === -RISE.deep, 'what is new starts under the ground')
  assert.equal(camp.info().marching, patrolOf(52, quality))
  let y = fresh.position.y
  for (let t = 0; t < RISE.wait + RISE.time - 0.1; t += 1 / 30) {
    go(1 / 40, 1 / 30)
    assert.ok(fresh.position.y >= y && fresh.position.y <= 0, 'and only ever comes up')
    y = fresh.position.y
  }
  go(0.3)
  assert.ok(!camp.info().rising && !fresh.visible, 'then one draw call has it all')
  const grown = camp.info()
  assert.ok(grown.draws <= 3, `${f} ${quality}: ${grown.draws} draw calls`)
  if (quality === 'low') assert.ok(grown.triangles < 22000, `${f}: ${grown.triangles} triangles on a phone`)
  assert.deepEqual(meshes().map((m) => [m.geometry, m.geometry.index?.array, m.geometry.attributes.position.array]), buffers, 'nothing was made for it')
  assert.deepEqual(meshes(), before)
  camp.grow({ ...growth })
  assert.equal(calls.colliders, solid.calls + 1, 'the same again changes nothing')

  // the triangles shown lie where their places are
  {
    const g = stood.geometry
    const pos = g.attributes.position
    const near = camp.now.map((i) => camp.places[i])
    const hit = new Set<number>()
    for (let i = 0; i < g.drawRange.count; i++) {
      const v = g.index!.getX(i)
      const [x, h, z] = [pos.getX(v), pos.getY(v), pos.getZ(v)]
      const k = near.findIndex((p) => Math.hypot(p.x - x, p.z - z) < 2.3)
      assert.ok(k >= 0 && h > -0.16 && h < 5, `${x.toFixed(1)}, ${h.toFixed(1)}, ${z.toFixed(1)}`)
      hit.add(k)
    }
    assert.ok(hit.size >= near.length * 0.8)
    // each stays on the ground that is kept for it
    for (const [i, p] of camp.places.entries()) {
      const { start, count } = rangeOf(camp, i)
      const [solidShape] = buildShapes([{ kind: 'poly', points: cornersOf(p, 0.35), height: 1 }])
      const list = allOf(camp)
      let lowest = 9
      for (let j = start; j < start + count; j++) {
        const v = list[j]
        if (pos.getY(v) < 2.3) assert.ok(inside(solidShape, pos.getX(v), pos.getZ(v)), `${f}: ${p.shape} stays on its ground`)
        lowest = Math.min(lowest, pos.getY(v))
      }
      assert.ok(Math.abs(lowest) < 0.16, `${f}: ${p.shape} stands on the ground (${lowest.toFixed(2)})`)
    }
  }

  // the file marches, one behind the other, and stops for the player
  const file = camp.patrol!
  const s0 = file.places
  go(4)
  assert.ok(file.speed > 1 && Math.hypot(file.places[0].x - s0[0].x, file.places[0].z - s0[0].z) > 0.5)
  for (let i = 1; i < file.size; i++) {
    const [a, b] = [file.places[i - 1], file.places[i]]
    const d = Math.hypot(a.x - b.x, a.z - b.z)
    assert.ok(d > 1.2 && d <= MARCH.gap + 1e-6, `${d.toFixed(2)} m apart`)
    assert.ok(Math.hypot(file.rings[i].x - b.x, file.rings[i].z - b.z) < 1e-6)
  }
  go(1)
  const [lead] = file.places
  const was = { ...lead }
  go(1 / 30)
  const next = file.places[0]
  const n = Math.hypot(next.x - was.x, next.z - was.z)
  Object.assign(player, { x: next.x + ((next.x - was.x) / n) * 0.9, z: next.z + ((next.z - was.z) / n) * 0.9 })
  go(1)
  assert.ok(file.speed === 0 && Math.hypot(player.x - file.places[0].x, player.z - file.places[0].z) > 0.6, 'nobody walks into the player')
  Object.assign(player, { x: 0, z: 15 })
  go(2)
  assert.ok(file.speed > 1, 'and on they go')

  // the other views have none of it; back from a held raid the yard has grown
  world.switchView('city' as never, player as never)
  assert.ok(!camp.group.visible && world.colliders().length === 1 && world.people().length === 1)
  growth = FULL
  camp.grow(growth)
  assert.equal(camp.growth.victories, 11, 'not while nobody sees it')
  world.switchView('outpost' as never, player as never)
  assert.ok(camp.group.visible && camp.growth.victories === 20 && camp.info().rising)
  assert.equal(camp.info().marching, patrolOf(60, quality))
  // soldiers were lost: fewer tents, and nothing comes up
  growth = at(3, 20, 31)
  camp.grow(growth)
  assert.ok(!camp.info().rising && camp.info().kinds.tent === 2 && camp.info().kinds.banner === 8)

  // and gone without a trace
  camp.dispose()
  camp.dispose()
  assert.equal(calls.ended, 1)
  assert.ok(!scene.children.length && plan.waypoints.length === ways)
  for (const k of ['colliders', 'people', 'update', 'switchView', 'dispose']) assert.ok(!Object.hasOwn(fake, k), `${k} is the city's own again`)
  assert.equal(calls.disposed, 0)
  assert.equal(world.colliders().length, 1)
}

// ---- what is new since the last visit comes up; with Reduce Motion it stands there; the city's end ends it
for (const calm of [false, true]) {
  const plan = planCityDetails('stone')
  let ended = 0
  let disposed = 0
  const fake = {
    plan, quality: 'low', view: 'outpost', scene: new THREE.Scene(), library: new StreetPropLibrary({ theme: 'stone', seed: 5 }),
    colliders: () => [], people: () => [], rim: () => {}, switchView: () => {}, update: () => {}, dispose: () => { disposed++ },
  }
  const world = fake as unknown as ConstructorParameters<typeof ArmyCamp>[0]
  const camp = new ArmyCamp(world, { growth: at(1, 3, 40), seen: at(1, 2, 30), quality: 'low', calm, ended: () => ended++ })
  assert.equal(camp.info().rising, !calm)
  assert.equal(camp.info().kinds.banner, 2)
  world.dispose()
  assert.ok(ended === 1 && disposed === 1)
}

function allOf(camp: ArmyCamp): Uint32Array {
  return (camp as unknown as { stood: { all: { index: Uint32Array } } }).stood.all.index
}
function rangeOf(camp: ArmyCamp, i: number): { start: number; count: number } {
  return (camp as unknown as { stood: { all: { ranges: { start: number; count: number }[] } } }).stood.all.ranges[i]
}
console.log('base-growth-and-army-camp ok')
