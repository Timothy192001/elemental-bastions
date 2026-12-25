import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { CANNON_SHELLS } from '../../bases/city-expansion/wall-defense/wallCannons.ts'
import { SiegeShots } from '../../bases/city-expansion/wall-defense/siegeShots.ts'
import { RampartVisuals } from '../../bases/city-expansion/wall-defense/rampartVisuals.ts'
import { planRamparts } from '../../bases/city-expansion/wall-defense/rampartWalkway.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import type { FeatureContext } from '../types.ts'
import { Glow } from './glow.ts'
import { carve } from './tiles.ts'
import { dressDistrict } from './materials.ts'
import plugin from './register.ts'

const camera = new THREE.PerspectiveCamera()
const colors = new Set<number>()
for (const f of FACTION_IDS) {
  const yard = await carve(f, true), road = await carve(f, false)
  const data = yard.map.image.data
  assert.notEqual(data[4], road.map.image.data[4])
  colors.add(data[0] * 256 + data[1])
  assert.equal(yard.map.colorSpace, THREE.SRGBColorSpace)
  assert.equal(road.normalMap.colorSpace, THREE.NoColorSpace)
  assert.equal(road.roughnessMap.image.data.some((v, i) => i % 4 === 0 && v > 128), f === 'flame')
  assert.ok(road.normalMap.image.data.some((v, i) => i % 4 === 2 && v < 240))
  if (f === 'tide') assert.ok(data.every((v, i) => i % 4 !== 0 || v <= data[i + 2]))
  // Browser-only paving in courtyard.ts. Simulate the baked path attribute.
  const g = new THREE.PlaneGeometry()
  g.setAttribute('aPaved', new THREE.Float32BufferAttribute([0, 0, 1, 1], 1))
  const m = new THREE.MeshStandardMaterial({ vertexColors: true })
  const before = m.onBeforeCompile
  const undo = dressDistrict(new THREE.Mesh(g, m), f, road, yard)
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof before>[0]
  m.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  assert.match(shader.fragmentShader, /texture2D\(streetN/)
  assert.equal(m.map, yard.map)
  undo()
  assert.equal(m.onBeforeCompile, before)
  assert.equal(m.map, null)
  m.dispose()
  g.dispose()
  for (const t of [...Object.values(yard), ...Object.values(road)]) t.dispose()

  const fx = new Glow(f, [], true)
  const shots = new SiegeShots({ foes: () => [], hit() {} }, () => 0)
  const p = { x: 3, y: 8, z: 14 }, v = { x: 1, y: 7, z: 34 }
  shots.fire({ ...CANNON_SHELLS[f], look: 'shard' }, p, v)
  shots.fire({ ...CANNON_SHELLS[f], source: 'troop' }, p, v)
  fx.draw(shots.flying, camera.position)
  assert.equal(fx.geometry.instanceCount, 0)
  shots.fire(CANNON_SHELLS[f], p, v)
  shots.step(0.12)
  fx.draw(shots.flying, camera.position)
  assert.ok(fx.muzzle.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) < 1e-6)
  assert.ok(Math.abs(fx.flash - 0.5) < 1e-6)
  const buffer = fx.geometry.attributes.aStart
  shots.step(0.14)
  fx.draw(shots.flying, camera.position)
  assert.equal(fx.flash, 0)
  assert.ok(fx.geometry.instanceCount > 1)
  assert.equal(fx.geometry.attributes.aStart, buffer)
  shots.clear()
  fx.draw(shots.flying, camera.position)
  assert.equal(fx.geometry.instanceCount, 0)
  fx.dispose()
}
assert.equal(colors.size, 4)

// Real city builders, including the late defense group and the city's own
// pooled lamps. The inherited observer can change after the city is loaded.
const world = new CityWorld({ faction: 'flame', seed: 1, quality: 'low', time: 'goldenHour' })
const { scene } = world
const group = new THREE.Group()
group.name = 'city-defense'
const shots = new SiegeShots({ foes: () => [], hit() {} }, () => 0)
const raid = { group, walls: { shots } } as CityDefense
const ctx = { mode: 'city', hook: () => raid } as unknown as FeatureContext
const build = CityWorld.prototype.build
const cleanup = plugin.mount!(ctx)
const proto = THREE.Scene.prototype
const original = Object.getOwnPropertyDescriptor(proto, 'onBeforeRender')
try {
  assert.ok(await world.build(async () => {}))
  const glow = scene.getObjectByName('astra-city-glow') as THREE.Mesh<THREE.InstancedBufferGeometry>
  const base = glow.geometry.instanceCount
  assert.ok(base > 0)
  const ramp = new RampartVisuals(planRamparts(world.plan.layout), 'flame')
  group.add(ramp.group)
  const wall = group.getObjectByName('wall-defense-stone') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  const map = wall.material.map
  scene.add(group)
  assert.ok(wall.material.emissiveMap)
  const lamps = scene.getObjectByName('city-atmosphere')!.children.filter(o => o instanceof THREE.PointLight)
  const fog = scene.fog as THREE.FogExp2
  const k = fog.density
  const initial = lamps.map(l => [l.intensity, l.color.getHex(), ...l.position.toArray()])
  let calls = 0
  proto.onBeforeRender = () => { calls++ }
  const args = [{}, scene, camera, null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
  shots.fire(CANNON_SHELLS.flame, { x: 1, y: 9, z: 42 }, { x: 0, y: 7, z: 33 })
  for (let i = 0; i < 3; i++) {
    scene.onBeforeRender(...args)
    assert.ok(lamps.some(l => l.intensity > 100 && l.position.z === 42))
    assert.ok(glow.geometry.instanceCount > base)
    assert.ok(fog.density < k)
    scene.onAfterRender(...args)
    assert.equal(fog.density, k)
    assert.deepEqual(lamps.map(l => [l.intensity, l.color.getHex(), ...l.position.toArray()]), initial)
  }
  assert.equal(calls, 3)
  group.removeFromParent()
  assert.equal(wall.material.map, map)
  scene.onBeforeRender(...args)
  scene.onAfterRender(...args)
  assert.equal(glow.geometry.instanceCount, base)
  ramp.dispose()
  // Another observer comes after us, as the existing visual upgrade does.
  // A faction change clears the scene before mode changes (if it ever does).
  scene.addEventListener('childremoved', e => assert.ok(e.child, 'preserve the outer removal event'))
  world.dispose()
  assert.ok(!Object.hasOwn(scene, 'onBeforeRender'))
  plugin.onModeChange!(ctx, 'menu')
  assert.equal(scene.getObjectByName('astra-city-glow'), undefined)
  assert.ok(!Object.hasOwn(scene, 'onBeforeRender') && !Object.hasOwn(scene, 'onAfterRender'))
} finally {
  cleanup?.()
  if (original) Object.defineProperty(proto, 'onBeforeRender', original)
  else delete (proto as Partial<THREE.Scene>).onBeforeRender
  world.dispose()
}
assert.equal(CityWorld.prototype.build, build)
console.log('City materials, cannon flight, pooled light and cleanup passed')
