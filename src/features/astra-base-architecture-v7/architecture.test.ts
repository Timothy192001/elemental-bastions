// node --experimental-transform-types src/features/astra-base-architecture-v7/architecture.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeatureContext } from '../types.ts'
import plugin from './register.ts'
import { relief } from './surfaces.ts'

assert.equal(plugin.id, 'astra-base-architecture-v7')
assert.ok(plugin.label)
assert.equal(plugin.update, undefined)
const proto = CityWorld.prototype
const { build, dispose, update } = proto
let closed = 0
const stub = proto.build = async () => true
const close = proto.dispose = () => { closed++ }
const unmount = plugin.mount!({} as FeatureContext)
const scene = new THREE.Scene()
const world: CityWorld = Object.assign(Object.create(proto), { scene })
const geometry = new THREE.BoxGeometry()
function add(name: string, root: THREE.Object3D = scene) {
  const m = new THREE.MeshStandardMaterial({ name })
  const mesh = new THREE.Mesh(geometry, m)
  mesh.name = name
  root.add(mesh)
  return m
}
const earth = add('courtyard-earth')
earth.onBeforeCompile = s => {
  s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 ocD = vec4(0.0);')
}
const original = earth.onBeforeCompile, key = earth.customProgramCacheKey
const wall = add('fort-masonry')
scene.add(new THREE.Mesh(geometry, wall))
const sky = new THREE.Group()
sky.name = 'courtyard-skyline-west'
scene.add(sky)
const far = add('stone-masonry', sky)
const glass = add('courtyard-skyline-glass', sky)
const props = add('street-props')
const timber = add('fort-timber')
const dummy = add('tide-cloth')
const untouched = add('living-citizens')
const before = scene.children.length
await world.build(async () => {})
assert.equal(proto.update, update)
assert.equal(scene.children.length, before)
assert.equal(wall.version, 1)
assert.equal(untouched.version, 0)
assert.equal(glass.version, 0)
const market = new THREE.Group()
market.name = 'marketplace-stalls'
const canopy = add('stall-cloth', market)
scene.add(market)
scene.traverse(o => assert.ok(!(o instanceof THREE.Light)))

function compile(m: THREE.MeshStandardMaterial) {
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as Parameters<typeof m.onBeforeCompile>[0]
  m.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  assert.match(shader.vertexShader, /instanceMatrix \* av7Point/)
  assert.equal(shader.fragmentShader.split('texture2D(av7Tile').length, 2)
  return shader
}
const soil = compile(earth)
assert.match(soil.fragmentShader, /0.55, ocD.g/)
const tile = soil.uniforms.av7Tile.value as THREE.DataTexture
assert.ok(tile.image.data.byteLength <= 65536)
const other = relief()
assert.deepEqual(tile.image.data, other.image.data)
other.dispose()
for (const m of [wall, far, props, timber, dummy, canopy]) {
  const s = compile(m)
  assert.equal(s.uniforms.av7Tile.value, tile)
  assert.equal(s.fragmentShader.includes('av7Veil'), m === far)
}
assert.notEqual(wall.customProgramCacheKey(), far.customProgramCacheKey())
let freed = 0
tile.addEventListener('dispose', () => { freed++ })
world.dispose()
assert.equal(closed, 1)
assert.equal(earth.onBeforeCompile, original)
assert.equal(earth.customProgramCacheKey, key)
assert.equal(freed, 1)
const late = new THREE.Group()
late.name = market.name
const next = add('stall-solid', late)
scene.add(late)
assert.equal(next.version, 0)
if (unmount) unmount()
assert.equal(proto.build, stub)
assert.equal(proto.dispose, close)
assert.equal(freed, 1)
Object.assign(proto, { build, dispose })
console.log('Courtyard registration, shader composition, resource budgets and teardown passed')
