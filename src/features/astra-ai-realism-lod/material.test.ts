// node --experimental-transform-types src/features/astra-ai-realism-lod/material.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { makeFigure } from '../../game/samurai.ts'
import { FACTION_COLORS, FACTION_IDS, toElement } from '../../bases/core/index.ts'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import { citizenMaterial } from '../../bases/city-details/living-citizens/material.ts'
import { match } from './match.ts'
import { city } from './city.ts'
import { Finishes, close, crowd, partOf, surface } from './finish.ts'
import plugin from './register.ts'

function compile(m: THREE.MeshStandardMaterial) {
  const s = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(s, {} as THREE.WebGLRenderer)
  return s
}

assert.deepEqual(surface, {
  skin: [.54,0], eyes: [.14,0], hair: [.46,0],
  cloth: [.84,0], leather: [.49,.02], metal: [.31,.81],
})
assert.deepEqual(['face_skin','eyes','hair','coat','leather','trim'].map(partOf), Object.keys(surface))
const finish = new Finishes()
const scene = new THREE.Scene()
const army = new THREE.Group()
army.name = 'crowd'
scene.add(army)
const stop = match(scene, finish)
const player = makeFigure('water', true)
scene.add(player.root)
const skin = () => Object.assign(new THREE.MeshStandardMaterial(), { name: 'face_skin' })
const own = skin()
player.twist.add(new THREE.Mesh(undefined, own))
assert.equal(own.version, 0)
const leave = city(finish)
const accents = new Set<number>()
for (const f of FACTION_IDS) {
  const rival = makeFigure(toElement(f), true)
  scene.add(rival.root)
  const m = skin()
  rival.twist.add(new THREE.Mesh(undefined, m))
  const s = compile(m)
  const tint = s.uniforms.aiAccent.value.getHex()
  assert.equal(tint, FACTION_COLORS[f].accent)
  accents.add(tint)
  assert.match(s.fragmentShader, /totalEmissiveRadiance \+= diffuseColor.rgb/)
  const g = new GarrisonVisuals(f, 60)
  const count = g.group.children.length
  g.update([], 0, 0)
  const body = g['body'].material as THREE.MeshStandardMaterial
  assert.equal(compile(body).uniforms.aiAccent.value.getHex(), tint)
  assert.equal(g.group.children.length, count)
  assert.ok(g.group.children.every(o => (o as THREE.Mesh).material === body))
  const soldiers = Array.from({ length: 60 }, (_, id) => ({
    id, role: 'guard' as const, x: id, y: 0, z: 0, yaw: 0, vx: 0, vz: 1,
    hp: 1, stride: 0, since: 1, arrived: false, post: null,
  }))
  const version = body.version
  const firstObject = new THREE.Object3D().id
  const firstMaterial = new THREE.Material().id
  const firstGeometry = new THREE.BufferGeometry().id
  for (let tick = 0; tick < 120; tick++) {
    g.update(soldiers, 1 / 60, tick / 60)
  }
  // Three assigns consecutive IDs, including to transient resources.
  assert.equal(new THREE.BufferGeometry().id, firstGeometry + 1)
  assert.equal(new THREE.Material().id, firstMaterial + 1)
  assert.equal(new THREE.Object3D().id, firstObject + 1)
  assert.equal(g['body'].count, 60)
  assert.equal(g.group.children.length, count)
  assert.equal(body.version, version)
  g.dispose()
  scene.remove(rival.root)
}
assert.equal(accents.size, 4)
const cloth = citizenMaterial(new THREE.Texture(), new THREE.Texture())
finish.apply(new THREE.Mesh(undefined, cloth), 'gale', 'town')
const town = compile(cloth)
assert.ok(town.uniforms.uCrew)
assert.match(town.vertexShader, /aiLocal = vec4\(position, aPart.x\)/)
assert.match(town.fragmentShader, /indirectDiffuse \*= mix/)

const metal = new THREE.MeshStandardMaterial()
metal.name = 'trim'
const original = metal.onBeforeCompile
for (const tier of ['near','far']) {
  const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), metal, 60)
  mesh.name = 'crowd-fire-' + tier + '-trim'
  army.add(mesh)
}
assert.equal(army.children.length, 2)
assert.equal(metal.version, 1)
assert.equal(plugin.update, undefined)
const shader = compile(metal)
assert.ok(shader.fragmentShader.includes('1. - smoothstep(16., 144., dot(vViewPosition,vViewPosition))'))
assert.equal(THREE.MathUtils.smoothstep(4, close ** 2, crowd ** 2), 0)
assert.equal(THREE.MathUtils.smoothstep(144, close ** 2, crowd ** 2), 1)
assert.equal(shader.uniforms.aiAccent.value.getHex(), FACTION_COLORS.flame.accent)
assert.ok(army.children.every(o => (o as THREE.Mesh).material === metal))
leave()
stop()
finish.dispose()
assert.equal(metal.onBeforeCompile, original)
console.log('AI materials, factions, player isolation, LOD, shared batches and cleanup passed')
