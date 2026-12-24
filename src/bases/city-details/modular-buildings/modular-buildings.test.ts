import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { distanceToPolygon, inPolygon } from '../../layout/geometry.ts'
import { shapesInUse } from './building.ts'
import { clipLine, edgeAt, outline } from './openings.ts'
import { resolveSpec, specKey } from './spec.ts'
import { paintSurface, paintWindows, type SurfaceId } from './surfaces.ts'
import {
  BUILDING_THEMES, PREFABS, PREFAB_IDS, VARIANTS, createBuilding, createDistrict, disposeBuildingAssets, solidsAt,
  type DistrictLot, type ModularBuilding, type PrefabId,
} from './index.ts'

const meshes = (o: THREE.Object3D): THREE.Mesh[] => {
  const l: THREE.Mesh[] = []
  o.traverse((c) => c instanceof THREE.Mesh && l.push(c))
  return l
}

/** A plain sum of a building's points, colours and faces: equal only for the same building. */
function print(b: ModularBuilding): string {
  return meshes(b).map((m) => {
    let h = 0
    for (const name of ['position', 'color']) {
      const { array } = m.geometry.getAttribute(name)
      for (let i = 0; i < array.length; i++) h = (Math.imul(h, 31) + Math.round(array[i] * 1000)) | 0
    }
    return `${m.name}:${h}`
  }).join()
}

// ---------- asking ----------
assert.equal(PREFAB_IDS.length, 6)
assert.deepEqual(Object.keys(BUILDING_THEMES).sort(), [...FACTION_IDS].sort())
const spec = resolveSpec('merchant-house', { faction: 'tide', floors: 99, variant: -1, scale: 0, seed: 7.4 })
assert.equal(spec.floors, PREFABS['merchant-house'].floors.max, 'floors held to the most it can carry')
assert.equal(spec.variant, VARIANTS - 1, 'variants go round')
assert.equal(spec.scale, 0.25)
assert.equal(spec.seed, 7)
assert.equal(resolveSpec('merchant-house', { faction: 'tide', floors: NaN, scale: NaN }).scale, 1)
assert.throws(() => resolveSpec('castle' as PrefabId, { faction: 'tide' }))
assert.throws(() => resolveSpec('tavern-hall', { faction: 'mist' as FactionId }))
assert.equal(specKey(spec), specKey({ ...spec, scale: 2 }), 'size does not make another shape')
assert.notEqual(specKey(spec), specKey({ ...spec, theme: { ...spec.theme, roof: 1 } }))

// ---------- window outlines ----------
for (const shape of ['rect', 'arch', 'octagon', 'round'] as const) {
  const o = outline(shape, 1.2, 1.6)
  assert.ok(o.every(([x, y]) => Math.abs(x) < 0.6001 && Math.abs(y) < 0.8001), `${shape} keeps to its hole`)
  assert.ok(Math.abs(edgeAt(shape, 1.2, 1.6, 0) - 0.6) < 1e-6)
  const line = clipLine(shape, 1.2, 1.6, 0, 0, 0, 1)
  assert.ok(line && Math.abs(line[1][1] - 0.8) < 1e-3 && Math.abs(line[0][1] + 0.8) < 1e-3)
  assert.equal(clipLine(shape, 1.2, 1.6, 5, 0, 0, 1), null)
}

// ---------- surfaces: they tile, and they are not flat colours ----------
for (const id of ['ashlar', 'rubble', 'plaster', 'wood', 'barrel', 'scale', 'cloth', 'metal'] as SurfaceId[]) {
  const s = paintSurface(id, 64)
  const row = (x: number): number[] => Array.from({ length: 64 }, (_, y) => s.albedo[(y * 64 + x) * 4])
  const step = (a: number, b: number): number => row(a).reduce((n, v, y) => n + Math.abs(v - row(b)[y]), 0) / 64
  const inner = Math.max(...Array.from({ length: 63 }, (_, x) => step(x, x + 1)))
  assert.ok(step(63, 0) <= inner * 1.35 + 4, `${id} has no seam`)
  assert.ok(new Set(s.normal).size > 12, `${id} has relief`)
  assert.ok(new Set(s.albedo).size > 8, `${id} has tone`)
}
const w = paintWindows(32)
const cellLight = (c: number): number => {
  let n = 0
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) n += w.lit[((y + 32 * (c >> 2)) * w.width + x + 32 * (c % 4)) * 4]
  return n / 1024
}
assert.ok(cellLight(0) > cellLight(6) * 5, 'an empty room stays dark')

// ---------- every building ----------
const free = (solids: ReturnType<typeof solidsAt>, x: number, z: number): boolean =>
  solids.every((s) => !inPolygon(s.area, x, z) && distanceToPolygon(s.area, x, z) >= 0.4)

function check(b: ModularBuilding, name: string): void {
  const m = b.meta
  assert.equal(b.userData.building, m)
  const real = new THREE.Box3().setFromObject(b)
  assert.ok(real.min.distanceTo(m.bounds.min) < 1e-3 && real.max.distanceTo(m.bounds.max) < 1e-3, `${name}: bounds are true`)
  assert.ok(m.bounds.min.y < -0.05 && m.bounds.min.y >= -0.6 * m.scale, `${name}: founded in the ground`)
  assert.ok(m.bounds.max.y > (3 + m.floors * 2) * m.scale, `${name}: as tall as its ${m.floors} floors`)
  assert.equal(m.drawCalls, meshes(b).length)
  assert.ok(m.smoke.length > 0)
  // The door: seen from its foot, up a few steps, inside the walls' outline.
  const { position: p, threshold: t } = m.door
  assert.ok(Math.abs(p.y) < 1e-6 && t.y > 0.2 && p.z > t.z && Math.abs(p.x - t.x) < 1e-6, `${name}: steps lead to the door`)
  b.updateMatrixWorld(true)
  assert.ok(b.doorAnchor.getWorldPosition(new THREE.Vector3()).distanceTo(b.localToWorld(p.clone())) < 1e-4)
  const looks = b.doorAnchor.getWorldDirection(new THREE.Vector3())
  assert.ok(looks.z < -0.99, `${name}: the anchor faces the door`)
}

/** Whether somebody 0.8 m wide can walk from the street in front to the door. */
function reachable(m: ModularBuilding['meta']): boolean {
  const solids = solidsAt(m, 0, 0)
  const cell = 0.3
  const goal = [Math.round(m.door.position.x / cell), Math.round(m.door.position.z / cell)]
  const start = [0, Math.round((m.bounds.max.z + 1.5) / cell)]
  const seen = new Set([start.join()])
  const queue = [start]
  while (queue.length) {
    const [x, z] = queue.shift() as number[]
    if (Math.abs(x - goal[0]) < 2 && Math.abs(z - goal[1]) < 2) return true
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = [x + dx, z + dz]
      if (Math.abs(n[0]) > 50 || Math.abs(n[1]) > 50 || seen.has(n.join()) || !free(solids, n[0] * cell, n[1] * cell)) continue
      seen.add(n.join())
      queue.push(n)
    }
  }
  return false
}

/** Every face must look the way its light says, or it is drawn inside out. */
function insideOut(b: ModularBuilding): number {
  let bad = 0
  const [p0, p1, p2] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const n = new THREE.Vector3()
  for (const m of meshes(b)) {
    if (m.name === 'cloth') continue
    const pos = m.geometry.getAttribute('position')
    const nor = m.geometry.getAttribute('normal')
    const idx = m.geometry.getIndex() as THREE.BufferAttribute
    for (let i = 0; i < idx.count; i += 3) {
      const [a, c, d] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
      p0.fromBufferAttribute(pos, a)
      p1.fromBufferAttribute(pos, c).sub(p0)
      p2.fromBufferAttribute(pos, d).sub(p0)
      p1.cross(p2)
      if (p1.length() < 1e-6) continue
      n.fromBufferAttribute(nor, a).add(p0.fromBufferAttribute(nor, c)).add(p0.fromBufferAttribute(nor, d))
      if (p1.normalize().dot(n) < -0.1) bad++
    }
  }
  return bad
}

for (const id of PREFAB_IDS) {
  const { min, max } = PREFABS[id].floors
  const prints = new Set<string>()
  let solids = ''
  for (const faction of FACTION_IDS) {
    const b = createBuilding(id, { faction, seed: 11 })
    check(b, `${faction} ${id}`)
    assert.equal(insideOut(b), 0, `${faction} ${id}: no face inside out`)
    assert.ok(b.meta.triangles > 9000 && b.meta.triangles < 38000, `${faction} ${id}: ${b.meta.triangles} triangles`)
    assert.ok(b.meta.drawCalls <= 7)
    prints.add(print(b))
    // The same plan under every skin, so a district made for one faction fits all four.
    const s = JSON.stringify(b.meta.solids)
    if (solids) assert.equal(s, solids, `${faction} ${id}: the same ground plan`)
    solids = s
    b.dispose()
  }
  assert.equal(prints.size, 4, `${id}: four looks`)
  for (let variant = 0; variant < VARIANTS; variant++) {
    let last = 0
    for (let floors = min; floors <= max; floors++) {
      const b = createBuilding(id, { faction: 'flame', floors, variant, detail: 'mid', scale: variant ? 1 : 1.5 })
      check(b, `${id} v${variant} f${floors}`)
      assert.ok(b.meta.bounds.max.y > last + 1, `${id}: another floor makes it taller`)
      last = b.meta.bounds.max.y
      assert.ok(b.meta.triangles < 20000, `${id} mid: ${b.meta.triangles} triangles`)
      if (floors === min) assert.ok(reachable(b.meta), `${id} v${variant}: a way to the door`)
      b.dispose()
    }
  }
  const far = createBuilding(id, { faction: 'gale', detail: 'far' })
  check(far, `${id} far`)
  assert.ok(far.meta.drawCalls === 2 && far.meta.triangles < 4500, `${id} far: ${far.meta.triangles} triangles`)
  far.dispose()
}
assert.equal(shapesInUse(), 0, 'nothing kept')

// ---------- repeatable, shared, let go ----------
const a = createBuilding('tavern-hall', { faction: 'stone', seed: 5 })
const first = print(a)
a.dispose()
a.dispose()
assert.equal(shapesInUse(), 0)
const b = createBuilding('tavern-hall', { faction: 'stone', seed: 5 })
assert.equal(print(b), first, 'one seed, one building')
const other = createBuilding('tavern-hall', { faction: 'stone', seed: 6 })
assert.notEqual(print(other), first)
other.dispose()
b.position.set(4, 0, 2)
b.setNight(true)
const twin = b.clone()
const big = createBuilding('tavern-hall', { faction: 'stone', seed: 5, scale: 2 })
assert.equal(shapesInUse(), 1, 'copies share their geometry, whatever their size')
assert.equal(meshes(twin)[0].geometry, meshes(b)[0].geometry)
assert.equal(twin.position.x, 4)
const light = (o: THREE.Object3D): number => (meshes(o).find((m) => m.name === 'glow')?.material as THREE.MeshStandardMaterial).emissiveIntensity
assert.equal(light(twin), light(b))
assert.ok(light(b) > light(big) * 10, 'lit alone')
b.setNight(0)
assert.equal(light(b), light(big))
assert.ok(light(twin) > light(b))
let freed = 0
meshes(b)[0].geometry.addEventListener('dispose', () => freed++)
b.dispose()
big.dispose()
assert.equal(freed, 0, 'still in use')
twin.dispose()
assert.equal(freed, 1)

const painted = createBuilding('merchant-house', { faction: 'gale', theme: { roof: 0x203040, window: 'rect', lattice: 'grid' } })
assert.equal(resolveSpec('merchant-house', { faction: 'gale', theme: { roof: 5 } }).theme.pitch, BUILDING_THEMES.gale.pitch)
painted.dispose()

// ---------- turned solids agree with three.js ----------
const t = createBuilding('watch-gate-annex', { faction: 'tide', detail: 'far' })
const yaw = 0.7
t.position.set(10, 0, -4)
t.rotation.y = yaw
t.updateMatrixWorld(true)
solidsAt(t.meta, 10, -4, yaw).forEach((s, i) => {
  const box = t.meta.solids[i]
  const p = t.localToWorld(new THREE.Vector3(box.minX, 0, box.minZ))
  assert.ok(s.area.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1e-5))
})
t.dispose()

// ---------- no invisible walls ----------
// Whatever stops a walker is filled, near the ground, by something that is really drawn there.
for (const faction of FACTION_IDS) for (const prefab of PREFAB_IDS) for (const variant of [0, 1]) {
  const b = createBuilding(prefab, { faction, seed: 3, variant })
  b.updateMatrixWorld(true)
  const v = new THREE.Vector3()
  const low: [number, number][] = []
  for (const m of meshes(b)) {
    const a = m.geometry.getAttribute('position')
    for (let i = 0; i < a.count; i++) if (v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).y < 1.3 && v.y > -0.2) low.push([v.x, v.z])
  }
  for (const s of b.meta.solids) {
    const within = low.filter(([x, z]) => x > s.minX - 0.12 && x < s.maxX + 0.12 && z > s.minZ - 0.12 && z < s.maxZ + 0.12)
    const xs = within.map((q) => q[0]), zs = within.map((q) => q[1])
    const gap = Math.max(Math.min(...xs) - s.minX, s.maxX - Math.max(...xs), Math.min(...zs) - s.minZ, s.maxZ - Math.max(...zs))
    assert.ok(gap < 0.3, `${faction} ${prefab} ${variant}: a solid at ${s.minX.toFixed(1)}..${s.maxX.toFixed(1)}, ${s.minZ.toFixed(1)}..${s.maxZ.toFixed(1)} stands ${gap.toFixed(2)} m past what is drawn`)
  }
  b.dispose()
}

// ---------- a district ----------
const lots: DistrictLot[] = [
  { prefab: 'merchant-house', x: 0, z: 0 },
  { prefab: 'merchant-house', x: 14, z: 0, yaw: Math.PI / 2 },
  { prefab: 'merchant-house', x: 0, z: 200, scale: 1.2 },
  { prefab: 'courtyard-shrine', x: 200, z: 0 },
]
for (const faction of FACTION_IDS) {
  const d = createDistrict({ faction, seed: 3, lots })
  assert.equal(d.buildings.length, 4)
  assert.equal(shapesInUse(), 6, 'two shapes, three levels each')
  assert.ok(d.drawCalls <= 14)
  const door = d.buildings[1].door
  assert.ok(door.position.x > 14 + 4 && Math.abs(door.position.z) < 2, 'the turned house has its door to the +X side')
  const shown = (part: RegExp): number => meshes(d).filter((m) => part.test(m.name)).reduce((n, m) => n + (m as THREE.InstancedMesh).count, 0)
  assert.equal(shown(/house:far/), 0)
  d.update(new THREE.Vector3(0, 2, 5))
  assert.equal(shown(/house:far/), 1, 'the distant house')
  assert.equal(shown(/shrine:far/), 1)
  assert.equal(shown(/house:wood/), 2, 'the two near ones')
  // Standing on the line does not flicker.
  d.update(new THREE.Vector3(0, 2, 142))
  assert.equal(shown(/house:far/), 3)
  d.setNight(1)
  d.dispose()
  assert.equal(shapesInUse(), 0)
}
disposeBuildingAssets()

console.log('modular buildings: ok')
