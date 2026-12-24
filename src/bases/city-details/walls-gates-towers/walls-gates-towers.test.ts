// Run: node --experimental-strip-types src/bases/city-details/walls-gates-towers/walls-gates-towers.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { inPolygon, isWalkable, polygonsOverlap, rectPolygon, starterBaseLayout } from '../../layout/index.ts'
import {
  buildCityPerimeter,
  createFortressWallSegment,
  createFrontWarGate,
  createWatchtower,
  DAMAGE_TIERS,
  disposeFortressMaterials,
  perimeterFromLayout,
  planPerimeter,
  walkerBoxes,
  type FortressModule,
  type PerimeterOptions,
} from './index.ts'

// small textures: the paint is the same, the test quicker
const textureSize = 64

const meshes = (m: FortressModule): THREE.Mesh[] => {
  const list: THREE.Mesh[] = []
  m.group.traverse((o) => {
    if (o instanceof THREE.Mesh) list.push(o)
  })
  return list
}

/** Everything about a module's shape boiled down to one number. */
function print(m: FortressModule): number {
  let h = 2166136261
  const eat = (a: ArrayLike<number>): void => {
    for (let i = 0; i < a.length; i++) h = Math.imul(h ^ Math.round(a[i] * 1000), 16777619)
  }
  for (const o of meshes(m)) {
    eat(o.geometry.getAttribute('position').array)
    if (o instanceof THREE.InstancedMesh) eat(o.instanceMatrix.array)
  }
  return h
}

/** Numbers are sound, indices in range, and every triangle's winding agrees with its normals. */
function checkMeshes(m: FortressModule, what: string): void {
  let triangles = 0
  const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (const o of meshes(m)) {
    const pos = o.geometry.getAttribute('position')
    const nor = o.geometry.getAttribute('normal')
    const idx = o.geometry.index!
    let bad = 0
    for (let i = 0; i < pos.count; i++) if (!Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))) bad++
    assert.equal(bad, 0, `${what} ${o.name}: every point is a number`)
    let turned = 0
    for (let i = 0; i < idx.count; i += 3) {
      const [i0, i1, i2] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
      if (Math.max(i0, i1, i2) >= pos.count) turned++
      a.fromBufferAttribute(pos, i0)
      b.fromBufferAttribute(pos, i1).sub(a)
      c.fromBufferAttribute(pos, i2).sub(a)
      n.fromBufferAttribute(nor, i0)
      const cross = b.cross(c)
      if (cross.length() > 1e-6 && cross.normalize().dot(n) < 0.1) turned++
    }
    assert.equal(turned, 0, `${what} ${o.name}: ${turned} triangles face the wrong way`)
    triangles += (idx.count / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1)
  }
  assert.equal(m.stats.triangles, triangles, `${what}: triangle count`)
  assert.equal(m.stats.drawCalls, meshes(m).length, `${what}: draw calls`)
}

// ---------- single modules, every faction and tier ----------

for (const faction of FACTION_IDS) {
  for (const damageTier of DAMAGE_TIERS) {
    const what = `${faction} ${damageTier}`
    const wall = createFortressWallSegment({ faction, damageTier, wallLength: 12, stairs: 'start', textureSize })
    checkMeshes(wall, `${what} wall`)
    // snaps: the stone ends exactly where the next wall begins
    const body = wall.colliders.find((c) => c.kind === 'wall')!
    assert.deepEqual(wall.snaps.map((s) => s.x), [body.min.x, body.max.x])
    const box = new THREE.Box3()
    for (const o of meshes(wall)) if (o.name.startsWith('fort:masonry')) box.union(o.geometry.boundingBox!)
    assert.ok(Math.abs(box.min.x + 6) < 1e-4 && Math.abs(box.max.x - 6) < 1e-4, `${what}: wall is as long as asked`)
    assert.ok(wall.walkways.some((w) => w.kind === 'stair' && w.to.y === 7) && wall.colliders.some((c) => c.kind === 'stair'))
    const tower = createWatchtower({ faction, damageTier, walkHeight: 7, textureSize })
    checkMeshes(tower, `${what} tower`)
    const gate = createFrontWarGate({ faction, damageTier, textureSize })
    checkMeshes(gate, `${what} gate`)
    for (const m of [wall, tower, gate]) {
      for (const c of m.colliders) assert.ok(c.min.x < c.max.x && c.min.y < c.max.y && c.min.z < c.max.z, `${what} ${c.id} has a size`)
      m.dispose()
    }
  }
}

// ---------- the same again, or a different one ----------

const wallOf = (faction: FactionId, seed: number): number => print(createFortressWallSegment({ faction, seed, wallLength: 10, damageTier: 'scuffed', textureSize }))
assert.equal(wallOf('stone', 5), wallOf('stone', 5), 'same seed, same wall')
assert.notEqual(wallOf('stone', 5), wallOf('stone', 6), 'another seed, another wall')
assert.equal(new Set(FACTION_IDS.map((f) => wallOf(f, 5))).size, 4, 'each faction builds its own way')

// a theme change re-skins without code
const plain = createWatchtower({ faction: 'gale', textureSize })
const square = createWatchtower({ faction: 'gale', theme: { towerShape: 'octagonal', roofShape: 'swept', roof: 0x334455 }, textureSize })
assert.notEqual(print(plain), print(square))
assert.notEqual(meshes(plain)[0].material, meshes(square)[0].material)

// ---------- the gate moves, and its colliders with it ----------

const gate = createFrontWarGate({ faction: 'flame', textureSize })
const solid = (id: string): boolean => gate.colliders.find((c) => c.id === id)!.solid
const blocksRoad = (): boolean => walkerBoxes(gate.colliders).some((b) => b.minX < 1 && b.maxX > -1)
assert.ok(solid('doors') && !solid('leaf-left') && !solid('portcullis') && blocksRoad(), 'stands shut, portcullis raised')
gate.setOpen(1)
assert.ok(!solid('doors') && solid('leaf-left') && solid('leaf-right') && !blocksRoad(), 'open: a clear road between the leaves')
const leaf = new THREE.Box3().setFromObject(gate.group.getObjectByName('war-gate-leaf-left')!)
const leafBox = gate.colliders.find((c) => c.id === 'leaf-left')!
assert.ok(leaf.min.z < -4 && Math.abs(leaf.min.z - leafBox.min.z) < 0.3, 'the leaf swings into the yard, where its collider is')
gate.setPortcullis(1)
assert.ok(solid('portcullis') && blocksRoad() && gate.colliders.find((c) => c.id === 'portcullis')!.min.y === 0)
gate.setPortcullis(0)
gate.setOpen(0)
assert.ok(solid('doors') && !solid('portcullis') && !solid('leaf-left'))

// ---------- the whole perimeter ----------

for (const faction of FACTION_IDS) {
  for (let seed = 0; seed < 40; seed += 13) {
    const layout = starterBaseLayout(faction, seed)
    const city = buildCityPerimeter(perimeterFromLayout(layout, { textureSize, damageTier: DAMAGE_TIERS[(seed / 13) % 3] }))
    if (seed === 0) checkMeshes(city, `${faction} city`)
    assert.ok(city.stats.drawCalls <= 40, `${city.stats.drawCalls} draw calls`)

    // nothing stands on a zone, a path or a building of the yard, but the two pylons the layout asks for
    const plans = walkerBoxes(city.colliders)
    for (const c of city.colliders) {
      if (c.kind === 'pylon' || !c.solid) continue
      const area = rectPolygon({ minX: c.min.x, maxX: c.max.x, minZ: c.min.z, maxZ: c.max.z })
      for (const z of layout.zones) assert.ok(!polygonsOverlap(area, z.area), `${faction} ${seed}: ${c.id} stands on ${z.id}`)
      for (const s of layout.solids) assert.ok(!polygonsOverlap(area, s.area), `${faction} ${seed}: ${c.id} stands in ${s.id}`)
    }
    const hits = (x: number, z: number): boolean => plans.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)
    for (let x = -36.5; x < 37; x++) for (let z = -39.5; z < 40; z++) if (isWalkable(layout, x, z)) assert.ok(!hits(x, z), `${faction} ${seed}: ${x}, ${z} is still open`)

    // no way out: the wall's own ground is covered all the way round
    const inner = rectPolygon(layout.walls.inner)
    for (let t = -38.5; t <= 38.5; t += 0.25) {
      for (const [x, z] of [[t, 41.5], [t, -41.5], [38.5, t], [-38.5, t]]) {
        const door = z === 41.5 && Math.abs(t) <= 5
        if (!door) assert.ok(hits(x, z), `${faction} ${seed}: a gap in the wall at ${x}, ${z}`)
        assert.ok(!inPolygon(inner, x, z))
      }
    }
    for (let x = -5; x <= 5; x += 0.25) assert.ok(plans.some((b) => x >= b.minX && x <= b.maxX && b.minZ > 39.9 && b.maxZ < 43), `the shut gate has a gap at ${x}`)
    city.setOpen(1)
    assert.ok(!walkerBoxes(city.colliders).some((b) => b.minX < 4.5 && b.maxX > -4.5 && b.minZ < 45 && b.maxZ > 39), 'open gate: the road is clear')
    const before = city.group.children.length
    assert.ok(before > 0)
    city.update(1.5)
    city.dispose()
  }
}

// upgrading one module leaves every other where it was
const base: PerimeterOptions = { faction: 'tide', seed: 9 }
const plan = planPerimeter(base)
const upgraded = planPerimeter({ ...base, tiers: { 'front-1': 'fortified' } })
assert.deepEqual(plan.map((m) => ({ ...m, tier: 0 })), upgraded.map((m) => ({ ...m, tier: 0 })))
assert.deepEqual(upgraded.filter((m) => m.tier !== 'intact').map((m) => m.id), ['front-1'])
assert.equal(new Set(plan.map((m) => m.id)).size, plan.length, 'ids are unique')
// other sizes, more towers
for (const [width, depth, watchtowers] of [[60, 50, 0], [140, 120, 3], [90, 200, 2]]) {
  const city = buildCityPerimeter({ faction: 'gale', width, depth, watchtowers, textureSize })
  assert.equal(city.modules.filter((m) => m.kind === 'watchtower').length, watchtowers * 3)
  city.dispose()
}

// phones get the light version
const full = buildCityPerimeter({ faction: 'stone', textureSize })
const lite = buildCityPerimeter({ faction: 'stone', detail: 'lite', textureSize })
checkMeshes(lite, 'lite city')
assert.ok(lite.stats.triangles < 100_000, `lite is ${lite.stats.triangles} triangles`)
assert.ok(lite.stats.triangles < full.stats.triangles * 0.6)
assert.deepEqual(lite.colliders, full.colliders, 'and stops people in the same places')

// ---------- what cannot be built says so ----------

assert.throws(() => createFortressWallSegment({ faction: 'stone', wallLength: 1 }))
assert.throws(() => createFortressWallSegment({ faction: 'stone', wallLength: Number.NaN }))
assert.throws(() => createFortressWallSegment({ faction: 'stone', wallLength: 6, stairs: 'end' }), 'no room for a stair')
assert.throws(() => createWatchtower({ faction: 'stone', radius: 0.5 }))
assert.throws(() => createFrontWarGate({ faction: 'stone', gateWidth: 2 }))
assert.throws(() => buildCityPerimeter({ faction: 'stone', width: 20, depth: 20 }))
assert.throws(() => createWatchtower({ faction: 'stone', textureSize: 100 }))

disposeFortressMaterials()
console.log('bases city walls, gates and towers: ok')
