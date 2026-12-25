import assert from 'node:assert/strict'
import * as T from 'three'
import { addArenaLight, surfacesOf } from '../../game/arena-light.ts'
import { RIM } from '../../game/captain.ts'
import { chargeNow, CHARGE_ELEMENTS } from '../../game/hold-charge.ts'
import type { FeatureContext } from '../types.ts'
import { accents, finishes, finishFighter } from './materials.ts'
import plugin from './register.ts'

const samples = {
  skin: 'face_skin', cloth: 'coat', leather: 'gear_leather', armour: 'guard',
  trim: 'gear_metal', hair: 'hair', eyes: 'eyes',
} as const
const programs = new Set<string>()
for (const kind of Object.keys(samples) as (keyof typeof samples)[]) {
  const mat = new T.MeshStandardMaterial({ name: samples[kind] })
  const tint = mat.color.clone()
  addArenaLight(mat, { value: 0 }, surfacesOf(mat.name))
  const version = mat.version
  addArenaLight(mat, { value: 0 }, surfacesOf(mat.name))
  assert.equal(mat.version, version)
  assert.deepEqual([mat.roughness, mat.metalness], finishes[kind])
  assert.deepEqual(mat.color, tint)
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  mat.onBeforeCompile(sh, null as never)
  const weight = sh.uniforms.uFinish.value as T.Vector4
  assert.deepEqual(weight.toArray().slice(0, 3), ['cloth', 'trim', 'hair'].map(k => Number(kind === k)))
  assert.equal(sh.uniforms.uDryRoughness.value, finishes[kind][0])
  if (kind === 'eyes') assert.equal(weight.w, 1)
  if (kind === 'skin' || kind === 'leather' || kind === 'armour') assert.ok(weight.w > 0 && weight.w < 0.3)
  assert.ok(sh.fragmentShader.includes('float fibre = uFinish.z;'))
  assert.equal(sh.fragmentShader.split('float ebOpen =').length, 2)
  assert.ok(sh.vertexShader.includes('mat3(instanceMatrix) * transformed'))
  programs.add(mat.customProgramCacheKey())
}
assert.equal(programs.size, 1)
const map = new T.Texture()
const mapped = new T.MeshStandardMaterial({ name: 'trim', roughnessMap: map, metalnessMap: map, metalness: 1 })
finishFighter(mapped)
assert.deepEqual([mapped.roughness, mapped.metalness], [1, 1])
assert.equal(mapped.roughnessMap, map)
assert.equal(finishFighter(new T.MeshStandardMaterial({ name: 'glass' })), undefined)

const scene = new T.Scene()
const sun = new T.DirectionalLight(0xffbb88, 3)
const sky = new T.HemisphereLight(0xaaddff, 0x886655)
scene.add(sun, sky)
const ctx = { scene, phase: 'play', element: 'water' } as FeatureContext
const original = RIM.player
const release = plugin.mount!(ctx)
const args = [null as never, scene, new T.Camera(), new T.BufferGeometry(), new T.Material(), new T.Group()] as const
for (const el of CHARGE_ELEMENTS) {
  Object.assign(chargeNow.match, { on: true, el, level: 1 })
  plugin.update!(ctx, 1 / 60)
  assert.deepEqual(RIM.player, accents[el])
  assert.ok(RIM.playerK > 0.3 && RIM.playerK < RIM.flash)
  scene.onBeforeRender(...args)
  assert.notEqual(sun.color.getHex(), 0xffbb88)
  scene.onAfterRender(...args)
  assert.equal(sun.color.getHex(), 0xffbb88)
  assert.equal(sky.color.getHex(), 0xaaddff)
}
sun.color.setHex(0x7799ff)
scene.onBeforeRender(...args)
assert.equal(sun.color.getHex(), 0x7799ff)
scene.onAfterRender(...args)
chargeNow.match.on = false
plugin.update!(ctx, 0)
assert.deepEqual(RIM.player, accents.tide)
assert.equal(RIM.playerK, 0.16)
release?.()
assert.equal(RIM.player, original)
console.log('Visual unity material, shader, light and charge checks passed')
