// node --experimental-transform-types src/features/astra-battlefield-fx-v6/battlefield.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { setImpacts, type ImpactVisuals } from '../../game/impact-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { Field, capacity, ranks, lifetime } from './pool.ts'
import plugin from './register.ts'

const field = new Field()
const { mesh, data } = field
const stream = mesh.geometry.getAttribute('anchor')
assert.equal(mesh.material.depthWrite, false)
assert.equal(mesh.material.depthTest, true)
assert.equal(mesh.castShadow, false)
assert.match(mesh.material.vertexShader, /modelViewMatrix/)
assert.match(mesh.material.fragmentShader, /fwidth/)
assert.ok(!/sampler|while\s*\(|for\s*\(/.test(mesh.material.fragmentShader))
assert.ok(data.byteLength < 6000)
for (const f of FACTION_IDS) field.hit(f, FACTION_IDS.indexOf(f)*2, 0, 0, 1)
field.flush(.01)
assert.equal(mesh.geometry.instanceCount, 20)
assert.deepEqual([data[5],data[45],data[85],data[125]], [2,0,3,1])
for (let i = 0; i < 5; i++) assert.equal(data[8*i+6], i)
console.log('ok - four shader variants and particle attributes')

for (let frame = 0; frame < 3600; frame++) {
  for (let i = 0; i < 60; i++) {
    field.rank('stone', i, 0, 0, 1)
    field.hit('tide', i, 0, frame%12, 1)
  }
  field.flush(1/60)
  assert.equal(mesh.geometry.getAttribute('anchor'), stream)
  assert.equal(field.data, data)
  assert.ok(mesh.geometry.instanceCount <= ranks + capacity*5)
}
assert.equal(mesh.geometry.instanceCount, 150)
assert.ok(data.every(Number.isFinite))
field.flush(lifetime)
field.flush(.01)
assert.equal(mesh.visible, false)
field.calm = true
field.hit('gale', 1, 0, 2, 1)
field.hit('gale', 1.1, 0, 2, 1)
field.flush(.01)
assert.equal(mesh.geometry.instanceCount, 1)
field.clear()
assert.equal(mesh.visible, false)
field.dispose()
console.log('ok - 216,000 hit attempts, fixed 4,800-byte stream, expiry, coalescing and reduced motion')

let warmed = 0, calls = 0, reads = 0
const original = () => { calls++ }
const bus = { blast: original } as unknown as ImpactVisuals
setImpacts(bus)
const scene = new THREE.Scene()
const city = new THREE.Scene()
const soldier = { hitsN: 0 }
const troops = [{ key: 1, soldier, alive: true, side: 'attacker', x: 0, z: 0, scale: 1, lift: 0 }]
const raider = { id: 4, x: 0, y: 0, z: 0, hp: 24 }
const guard = { ...raider, x: 4 }
const hooks = {
  siegeMatch: { figures() { reads++; return troops }, o: { attacker: 'flame', defender: 'stone' } },
  cityRaid: { group: { parent: city }, raid: { raiders: [raider] }, walls: { garrison: { soldiers: [guard] }, space: { floorAt: () => 0 } } },
  cityInfo: { faction: 'tide' },
}
const host = {
  scene, mode: 'duel', phase: 'play', paused: false,
  renderer: { compile() { warmed++ } },
  hook(name: keyof typeof hooks) { return hooks[name] },
}
const ctx = host as unknown as FeatureContext
const cleanup = plugin.mount!(ctx)
const tick = () => plugin.update!(ctx,.016)
const count = (parent: THREE.Scene) => (parent.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry.instanceCount
assert.equal(warmed, 1)
tick()
bus.blast('air',0,surfaceAt(0,0)+4,0,1)
tick()
assert.equal(count(scene),0)
bus.blast('water',0,surfaceAt(0,0),0,1)
tick()
assert.equal(count(scene),5)
assert.equal(calls,2)
host.mode = 'siege'
plugin.onModeChange!(ctx,host.mode)
tick()
assert.equal(count(scene),1)
soldier.hitsN++
tick()
assert.equal(count(scene),6)
assert.equal(reads,1)
host.mode = 'city'
plugin.onModeChange!(ctx,host.mode)
tick()
tick()
guard.hp--
raider.hp--
tick()
assert.equal(count(city),12)
assert.equal(scene.children.length,0)
if (cleanup) cleanup()
assert.equal(city.children.length,0)
assert.equal(bus.blast,original)
setImpacts(null)
console.log('ok - warmup, Duel height filter, siege and raid damage, mode changes and cleanup')
