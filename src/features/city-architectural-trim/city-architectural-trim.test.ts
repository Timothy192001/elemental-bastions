// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/city-architectural-trim/city-architectural-trim.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { createBuilding, createDistrict, PREFAB_IDS, type DistrictLot } from '../../bases/city-details/modular-buildings/index.ts'
import { resolveSpec } from '../../bases/city-details/modular-buildings/spec.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { architectureTheme } from '../../bases/integration/city-details/faction-architecture.ts'
import type { FeatureContext } from '../types.ts'
import { BUDGET, PIECES, SURFACES } from './looks.ts'
import { place } from './placing.ts'
import { drawPiece } from './shapes.ts'
import { paintPixels, type Pixels, type SurfaceKind } from './surfaces.ts'
import { survey } from './survey.ts'
import { CityTrim, paintTrim, type World } from './trim.ts'
import plugin from './register.ts'

// the survey hears the real builder: every prefab, faction and variant has its parts, and they lie on the building
const all = FACTION_IDS.flatMap((faction) => PREFAB_IDS.flatMap((prefab) => [0, 1, 2].map((variant) => ({ faction, prefab, variant }))))
for (const { faction, prefab, variant } of all) {
  const { houses: theme } = architectureTheme(faction, 1)
  const what = `${faction} ${prefab} ${variant}`
  const found = survey(resolveSpec(prefab, { faction, seed: 1, variant, theme }))
  const building = createBuilding(prefab, { faction, seed: 1, variant, theme })
  const box = building.meta.bounds.clone().expandByScalar(0.05)
  building.dispose()
  assert.ok(found.eaves.length >= 2 && found.ridges.length >= 1, `${what}: a roof`)
  assert.ok(found.heads.length >= 4 && found.openings.length >= 4 && found.aprons.length >= 2, `${what}: walls`)
  assert.ok(found.barges.length >= 4 || found.corners.length >= 4, `${what}: gables or hips`)
  const runs = [...found.eaves, ...found.ridges, ...found.barges, ...found.heads]
  const points = [...runs.flatMap((r) => r.points), ...[...found.corners, ...found.openings, ...found.aprons].map((s) => s.at)]
  for (const p of points) assert.ok(box.containsPoint(new THREE.Vector3(...p)), `${what}: ${p} off the building`)
  for (const { out } of [...runs, ...found.corners, ...found.openings, ...found.aprons]) {
    assert.ok(Math.abs(Math.hypot(...out) - 1) < 1e-6 && out[1] === 0, `${what}: faces ${out}`)
  }
  for (const look of PIECES[faction]) {
    for (const m of place(found, look, 1)) {
      const e = m.elements
      assert.ok(e.every(Number.isFinite), `${what} ${look.shape}`)
      assert.ok(m.determinant() > 0, `${what} ${look.shape}: turned inside out`)
      assert.ok(e[5] > 0, `${what} ${look.shape}: upside down`)
      const wide = Math.hypot(e[0], e[1], e[2])
      assert.ok(wide > 0.5 && wide < 1.7, `${what} ${look.shape}: stretched ${wide}`)
    }
  }
}

// the same spec twice gives the same places
{
  const spec = resolveSpec('tavern-hall', { faction: 'tide', seed: 3 })
  assert.deepEqual(place(survey(spec), PIECES.tide[0], 3), place(survey(spec), PIECES.tide[0], 3))
}

// pieces: light enough, all lit, no triangle without area (white-hot under the bloom)
for (const f of FACTION_IDS) for (const { shape } of PIECES[f]) {
  const g = drawPiece(shape)
  const at = g.getAttribute('position')
  const index = g.index!
  assert.ok(g.hasAttribute('normal') && g.hasAttribute('uv') && g.hasAttribute('color'), shape)
  assert.ok(index.count / 3 <= 320, `${shape}: ${index.count / 3} triangles`)
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < index.count; i += 3) {
    ;[a, b, c].forEach((v, k) => v.fromBufferAttribute(at, index.getX(i + k)))
    assert.ok(b.sub(a).cross(c.sub(a)).length() > 1e-7, `${shape}: a flat triangle`)
  }
  g.dispose()
}

// surfaces: the same every time, with relief, and rough or smooth as they should be
const N = 64
const mean = (d: Uint8Array, channel: number): number => {
  let sum = 0
  for (let i = channel; i < d.length; i += 4) sum += d[i]
  return sum / (d.length / 4)
}
const painted = {} as Record<SurfaceKind, Pixels>
for (const kind of Object.keys(SURFACES) as SurfaceKind[]) {
  const p = (painted[kind] = await paintPixels(kind, N))
  let lean = 0
  for (let i = 0; i < p.normal.length; i += 4) lean = Math.max(lean, Math.abs(p.normal[i] - 128))
  assert.ok(lean > 12, `${kind}: flat`)
  assert.ok(mean(p.normal, 2) > 200, `${kind}: too steep`)
}
assert.deepEqual((await paintPixels('iron', N)).normal, painted.iron.normal)
assert.ok(mean(painted.ice.surface, 1) + 60 < mean(painted.sandstone.surface, 1), 'ice is smoother than sandstone')
assert.ok(mean(painted.iron.surface, 2) > 80 && mean(painted.cedar.surface, 2) === 0, 'only iron is metal')

/** A city's houses and nothing else. */
function town(faction: FactionId, quality: World['quality'], lots: DistrictLot[]) {
  const scene = new THREE.Scene()
  const houses = createDistrict({ faction, seed: 1, lots, theme: architectureTheme(faction, 1).houses })
  scene.add(houses)
  const calls = { update: 0, dispose: 0 }
  const world = {
    scene, quality, view: 'outpost', plan: { faction } as World['plan'],
    update: () => { calls.update++ }, dispose: () => { calls.dispose++ },
  } as unknown as World & { view: string }
  return { world, houses, calls }
}
const eyeAt = (x: number, z: number): THREE.Camera => {
  const c = new THREE.PerspectiveCamera()
  c.position.set(x, 2, z)
  return c
}
const none = null as unknown as THREE.WebGLRenderer
const LOTS: DistrictLot[] = [{ prefab: 'merchant-house', x: 0, z: 0 }, { prefab: 'barracks-lodge', x: 100, z: 0, yaw: Math.PI }]

for (const faction of FACTION_IDS) {
  const { world, houses, calls } = town(faction, 'medium', LOTS)
  const { update, dispose } = world
  let ended = 0
  const trim = new CityTrim(world, await paintTrim(world, async () => {}), () => ended++)
  const meshes = trim.group.children as THREE.InstancedMesh[]
  assert.equal(meshes.length, PIECES[faction].length)
  assert.equal(trim.info().calls, 0, 'nothing before the first look')

  world.update(0.016, { x: 0, z: 9 }, eyeAt(0, 9), none)
  assert.equal(calls.update, 1, 'the city goes on')
  const one = trim.info()
  assert.equal(one.near, 1)
  assert.ok(one.calls >= 2 && one.calls <= 4 && one.triangles > 2000 && one.triangles < 60000, `${faction}: ${JSON.stringify(one)}`)
  for (const m of meshes) assert.ok(m.count <= BUDGET.medium.most)
  // standing still uploads nothing
  const versions = meshes.map((m) => m.instanceMatrix.version)
  world.update(0.016, { x: 0, z: 9 }, eyeAt(0.2, 9), none)
  assert.deepEqual(meshes.map((m) => m.instanceMatrix.version), versions)
  // the other house, the same meshes
  world.update(0.016, { x: 100, z: 9 }, eyeAt(100, 9), none)
  assert.equal(trim.info().near, 1)
  assert.deepEqual(trim.group.children, meshes)
  assert.ok(meshes.some((m) => m.count && Math.abs(m.boundingSphere!.center.x - 100) < 5))
  // a view that is not shown is not dressed
  houses.visible = false
  world.update(0.016, { x: 100, z: 9 }, eyeAt(100, 9), none)
  assert.equal(trim.info().calls, 0)
  houses.visible = true
  // the yard of another view, met when it comes
  const more = createDistrict({ faction, seed: 1, lots: [{ prefab: 'merchant-house', x: 0, z: 200 }], theme: architectureTheme(faction, 1).houses })
  world.scene.add(more)
  world.view = 'defend'
  world.update(0.016, { x: 0, z: 200 }, eyeAt(0, 209), none)
  assert.equal(trim.info().houses, 3)
  assert.equal(trim.info().near, 1)

  // gone without a trace, every buffer and picture freed
  const freed = new Set<unknown>()
  const owned = new Set<{ addEventListener: (type: 'dispose', f: () => void) => void }>()
  for (const m of meshes) {
    const s = m.material as THREE.MeshStandardMaterial
    for (const o of [m, m.geometry, s, s.map!, s.normalMap!, s.roughnessMap!]) owned.add(o as never)
  }
  for (const o of owned) o.addEventListener('dispose', () => freed.add(o))
  world.dispose()
  assert.equal(freed.size, owned.size, `${faction}: ${owned.size - freed.size} not freed`)
  assert.equal(calls.dispose, 1)
  assert.equal(ended, 1)
  assert.ok(!world.scene.children.includes(trim.group))
  assert.ok(world.update === update && world.dispose === dispose, 'the city has its own methods back')
  trim.dispose()
  assert.equal(ended, 1)
  houses.dispose()
  more.dispose()
}

// a pool that is too small dresses the nearest house first, and never overflows
{
  const { world, houses } = town('tide', 'low', Array.from({ length: 5 }, (_, i): DistrictLot => ({ prefab: 'tavern-hall', x: i * 2, z: 0 })))
  const trim = new CityTrim(world, await paintTrim(world, async () => {}))
  trim.look({ x: 0, z: 0 })
  assert.ok(trim.info().near > 1)
  assert.equal(trim.info().pieces.icicles, BUDGET.low.most)
  const first = new THREE.Matrix4()
  ;(trim.group.children[0] as THREE.InstancedMesh).getMatrixAt(0, first)
  assert.ok(Math.abs(first.elements[12]) < 9)
  trim.dispose()
  houses.dispose()
}

// the plugin: met as a city is built, gone on a mode with no city and on unmount
{
  const proto = CityWorld.prototype
  const real = proto.build
  const { world, houses } = town('gale', 'low', LOTS)
  proto.build = async () => true
  const plain = proto.build
  const ctx = {} as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  assert.ok(proto.build !== plain)
  assert.equal(await proto.build.call(world as unknown as CityWorld, async () => {}), true)
  assert.ok(plugin.trim)
  plugin.onModeChange!(ctx, 'city')
  assert.ok(plugin.trim, 'stays in the city')
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(plugin.trim, null)
  assert.equal(world.scene.getObjectByName('city-trim'), undefined)
  await proto.build.call(world as unknown as CityWorld, async () => {})
  assert.ok(plugin.trim)
  off()
  assert.equal(plugin.trim, null)
  assert.equal(proto.build, plain)
  proto.build = real
  houses.dispose()
}

console.log('city-architectural-trim: ok')
