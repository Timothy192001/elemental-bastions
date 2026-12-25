// The shimmer without a picture: where things drift, which surface is which, the shader's lines, real cities and match
// materials dressed and put back.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { MAP_DEFS } from '../../game/map-defs.ts'
import { useMap } from '../../game/maps.ts'
import { CityShimmer } from './city.ts'
import { FieldShimmer, fieldOf } from './field.ts'
import { LINES, shimmerShader } from './glsl.ts'
import { BUDGET, CARD_NAMES, fieldKind, type SurfaceKind } from './looks.ts'
import { citySpots, fieldSpots, type Spot } from './places.ts'
import plugin from './register.ts'

const kinds = (list: readonly Spot[]): string => [...new Set(list.map((s) => s.card))].sort().join(' ')
const sound = (list: readonly Spot[], what: string): void => {
  for (const s of list) {
    assert.ok([s.x, s.y, s.z, s.wide, s.long].every(Number.isFinite), what)
    assert.ok(s.wide > 0 && s.long >= s.wide && CARD_NAMES.includes(s.card), what)
  }
}

// ---- the plugin's own shape: the folder's name, no page of its own
assert.equal(plugin.id, 'faction-surface-shimmer')
assert.ok(plugin.label && plugin.mount && plugin.update)

// ---- where it drifts: seeded, within what is drawn, mixed so that fewer still show everything
const OWN: Record<FactionId, string> = { flame: 'ember haze', tide: 'spray', stone: 'dust', gale: 'mist stream' }
for (const f of FACTION_IDS) {
  const all = citySpots(f, 7, BUDGET.high)
  assert.equal(all.length, BUDGET.high)
  assert.deepEqual(all, citySpots(f, 7, BUDGET.high))
  assert.notEqual(JSON.stringify(all), JSON.stringify(citySpots(f, 8, BUDGET.high)))
  assert.equal(kinds(all), OWN[f])
  assert.equal(kinds(all.slice(0, 24)), OWN[f])
  sound(all, f)
  // the outpost has something as well
  assert.ok(all.filter((s) => !s.giant).length > BUDGET.high * 0.4, f)
  for (const s of all) assert.ok(Math.abs(s.x) < 56 && Math.abs(s.z) < 62, `${f}: ${s.x} ${s.z}`)
}
// the terraces' mist lies beyond the walls or low at their foot, never in the streets
for (const s of citySpots('gale', 3, 140)) if (s.card === 'mist') assert.ok(Math.abs(s.x) > 42 || s.z < -45 || (s.y < 0.5 && (Math.abs(s.x) >= 34 || s.z <= -37)))

const has: Record<string, string> = {}
for (const { id } of MAP_DEFS) {
  useMap(id)
  const f = fieldOf()
  const list = fieldSpots(f, 3, BUDGET.high)
  assert.deepEqual(list, fieldSpots(f, 3, BUDGET.high))
  sound(list, id)
  has[id] = kinds(list)
  // over what it belongs to
  for (const s of list) {
    if (s.card === 'ember' || s.card === 'haze') assert.ok(f.hazards.some((h) => h.kind === 'lava' && Math.hypot(h.x - s.x, h.z - s.z) < h.r), id)
    if (s.card === 'dust') assert.ok(f.court && Math.hypot(f.court.x - s.x, f.court.z - s.z) <= f.court.r, id)
    if (s.card === 'mist') assert.ok(f.heights && Math.hypot(f.heights.x - s.x, f.heights.z - s.z) > 40, id)
  }
}
useMap('bastions')
assert.ok(has.bastions.includes('ember') && has.bastions.includes('mist') && has.bastions.includes('spray'), has.bastions)
assert.ok(has['ruined-plain'].includes('dust'), has['ruined-plain'])

// ---- the lines go in once, into three.js's own places, and every name they use is declared
for (const kind of Object.keys(LINES) as SurfaceKind[]) {
  const { vertexShader, fragmentShader } = kind === 'gutter' ? THREE.ShaderLib.basic : THREE.ShaderLib.standard
  for (const lite of [true, false]) {
    const s = { vertexShader, fragmentShader }
    shimmerShader(s, kind, lite)
    const { surface = '', light = '' } = LINES[kind]
    assert.ok(surface || light, kind)
    for (const part of [surface, light]) if (part) assert.equal(s.fragmentShader.split(part).length, 2, kind)
    assert.equal(s.fragmentShader.includes('#define FS_LITE'), lite)
    assert.ok(s.vertexShader.includes('vFsW = vec4('), kind)
    for (const call of new Set((surface + light).match(/\bfs[A-Z]\w*(?=\()/g))) {
      assert.match(s.fragmentShader, new RegExp(`(float|vec3) ${call}\\(`), `${kind}: ${call}`)
    }
    for (const v of ['fsHome', 'fsRims', 'vFsEdge', 'vFsUv']) if ((surface + light).includes(v)) assert.match(s.fragmentShader, new RegExp(`(uniform|varying) vec\\d ${v}`), `${kind}: ${v}`)
  }
}

// ---- a real city of each faction: its surfaces are found, one mesh is added, and all of it is put back
const FINDS: Record<FactionId, SurfaceKind[]> = {
  tide: ['floor-tide', 'pool', 'rill'], flame: ['floor-flame', 'channel'], stone: ['floor-stone'], gale: ['floor-gale'],
}
const materials = (root: THREE.Object3D): Map<THREE.Material, [unknown, string]> => {
  const all = new Map<THREE.Material, [unknown, string]>()
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) all.set(m, [m.onBeforeCompile, m.customProgramCacheKey()])
  })
  return all
}
await Promise.all(FACTION_IDS.map(async (f) => {
  const city = new CityWorld({ faction: f, seed: 3, quality: 'low', time: 'goldenHour' })
  assert.ok(await city.build(async () => undefined))
  // (the sky it mirrors needs a real renderer)
  city.update = () => undefined
  const { update, dispose } = city
  const before = materials(city.scene)
  const meshes = city.scene.children.length
  const share = { k: 1 }
  const look = new CityShimmer(city, { quality: 'medium', calm: false, share: () => share.k })
  const found = new Set(look.surfaces.dressed.values())
  for (const kind of FINDS[f]) assert.ok(found.has(kind), `${f}: no ${kind} in ${[...found].join(' ')}`)
  for (const kind of found) assert.ok(FINDS[f].includes(kind), `${f}: ${kind}`)
  assert.equal(city.scene.children.length, meshes + 1)
  assert.equal(look.air.count, BUDGET.medium)
  // dressed once, however often it is looked at
  const some = [...look.surfaces.dressed.keys()][0]
  const hook = some.onBeforeCompile
  look.surfaces.dress(city.scene)
  assert.equal(some.onBeforeCompile, hook)
  // every changed material has a program of its own
  for (const [m, kind] of look.surfaces.dressed) assert.ok(m.customProgramCacheKey().endsWith(`|surface-shimmer-${kind}`))
  // the drift goes on with the city's clock and yields to the settings
  const { fsTime } = look.surfaces.uniforms
  const cam = new THREE.PerspectiveCamera()
  city.update(0.05, { x: 0, z: 0 }, cam, {} as THREE.WebGLRenderer)
  assert.ok(Math.abs(fsTime.value - 0.05) < 1e-9)
  share.k = 0.35
  city.update(0.05, { x: 0, z: 0 }, cam, {} as THREE.WebGLRenderer)
  assert.equal(look.air.count, Math.round(BUDGET.medium * 0.35))
  let freed = 0
  look.air.mesh.geometry.addEventListener('dispose', () => freed++)
  look.air.mesh.material.addEventListener('dispose', () => freed++)
  look.dispose()
  look.dispose()
  assert.equal(freed, 2)
  assert.equal(city.scene.children.length, meshes)
  assert.equal(city.update, update)
  assert.equal(city.dispose, dispose)
  for (const [m, [compile, key]] of before) {
    assert.equal(m.onBeforeCompile, compile, m.name)
    assert.equal(m.customProgramCacheKey(), key)
  }
  city.scene.traverse((o) => { if (o instanceof THREE.Mesh) assert.ok(!o.geometry.hasAttribute('fsEdge')) })
  // and it goes with its city, less of everything with Reduce motion
  const again = new CityShimmer(city, { quality: 'high', calm: true, share: () => 1 })
  assert.ok(again.air.count < BUDGET.high / 2)
  city.update(0.1, { x: 0, z: 0 }, cam, {} as THREE.WebGLRenderer)
  assert.ok(again.surfaces.uniforms.fsTime.value < 0.05)
  city.dispose()
  assert.ok(again.over && !again.surfaces.dressed.size)
}))

// ---- the match field: a map's surfaces are met as they come, also in a group that is filled after it was added
{
  const scene = new THREE.Scene()
  const look = new FieldShimmer(scene, { lite: false, calm: false })
  assert.equal(scene.children.length, 1)
  const named = (key: string): THREE.Mesh => {
    const m = new THREE.MeshStandardMaterial()
    m.customProgramCacheKey = () => key
    return new THREE.Mesh(new THREE.PlaneGeometry(), m)
  }
  const lava = named('eb-lava')
  scene.add(lava)
  assert.equal(look.surfaces.dressed.get(lava.material as THREE.Material), 'lava')
  const city = new THREE.Group()
  scene.add(city)
  const canal = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: 0x2f86b8, vertexColors: true }))
  const gutter = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: 0xff8a2b, vertexColors: true }))
  const plain = named('eb-rock')
  city.add(canal, gutter, plain)
  assert.equal(fieldKind(gutter), 'gutter')
  scene.add(named('eb-rock'))
  assert.equal(look.surfaces.dressed.get(canal.material), 'canal')
  const late = named('eb-ice')
  city.add(late)
  look.update(0.02, 'high', 1)
  assert.deepEqual([...look.surfaces.dressed.values()].sort(), ['canal', 'gutter', 'ice', 'lava'])
  assert.equal(look.air.count, BUDGET.high)
  look.update(0.02, 'low', 1)
  assert.equal(look.air.count, BUDGET.low)
  // paused, nothing moves
  const t = look.surfaces.uniforms.fsTime.value
  look.update(0, 'low', 1)
  assert.equal(look.surfaces.uniforms.fsTime.value, t)
  // another map: the old field is let go, and the pool is filled again, not made again
  const { geometry } = look.air.mesh
  scene.remove(lava, city)
  assert.equal(look.surfaces.dressed.size, 0)
  useMap('hollow-citadel')
  scene.add(new THREE.Group())
  look.update(0.02, 'high', 1)
  assert.equal(look.air.count, 0)
  useMap('ruined-plain')
  scene.add(new THREE.Group())
  look.update(0.02, 'high', 1)
  assert.equal(look.air.count, BUDGET.high)
  assert.equal(look.air.mesh.geometry, geometry)
  assert.equal(look.surfaces.uniforms.fsHome.value.w, 1)
  look.dispose()
  assert.ok(!scene.children.includes(look.air.mesh))
  scene.add(named('eb-lava'))
  assert.equal(look.surfaces.dressed.size, 0)
  useMap('bastions')
}

console.log('faction surface shimmer: ok')
