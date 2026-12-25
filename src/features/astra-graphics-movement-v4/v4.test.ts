import assert from 'node:assert/strict'
import * as T from 'three'
import { citizenMaterial } from '../../bases/city-details/living-citizens/material.ts'
import { addArenaLight, surfacesOf } from '../../game/arena-light.ts'
import { strideArms } from '../../game/motion-gait.ts'
import { ramp } from '../../game/motion-math.ts'
import { lightScene } from './light.ts'
import { CitySurfaces } from './surfaces.ts'

function compile(m: T.Material) {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

for (const city of [true, false]) {
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xffe8d8, 3)
  const hemi = new T.HemisphereLight(0xabcdef, 0xaa7733, 1)
  const rim = new T.DirectionalLight(0xffffff, 1)
  sun.name = 'city-sun'
  hemi.name = 'city-sky'
  rim.name = 'city-rim'
  const root = city ? new T.Group() : scene
  if (city) scene.add(root)
  root.name = 'city-atmosphere'
  root.add(sun, hemi, rim)
  scene.fog = new T.FogExp2(0xffffff, 0.01)
  const renderer = { toneMappingExposure: 1 } as T.WebGLRenderer
  const args = [renderer, scene, new T.Camera(), new T.BufferGeometry(), new T.Material(), new T.Group()] as const
  const key = sun.color.clone()
  const stop = lightScene(scene, city, () => true)
  for (let i = 0; i < 120; i++) {
    scene.onBeforeRender(...args)
    assert.ok(sun.intensity > 3 && hemi.intensity < 1)
    assert.ok(!city || rim.intensity > 1 && renderer.toneMappingExposure < 1)
    scene.onAfterRender(...args)
    assert.deepEqual([sun.intensity, hemi.intensity, rim.intensity, scene.fog.density, renderer.toneMappingExposure], [3,1,1,0.01,1])
    assert.deepEqual(sun.color, key)
  }
  stop()
  assert.equal(Object.hasOwn(scene, 'onBeforeRender'), false)
}

const surfaces = new CitySurfaces()
const wall = new T.MeshStandardMaterial({ name: 'fort-masonry' })
const yard = new T.MeshStandardMaterial({ name: 'courtyard-earth' })
yard.onBeforeCompile = sh => { sh.fragmentShader = 'float ocPress;\n' + sh.fragmentShader }
const npc = citizenMaterial(new T.Texture(), new T.Texture())
for (const [m, marker] of [[wall,'float wash'], [yard,'float rut'], [npc,'ebL == 5']] as const) {
  const orig = m.onBeforeCompile
  const mesh = new T.Mesh(new T.BoxGeometry(), m)
  surfaces.visit(mesh)
  surfaces.visit(mesh)
  const src = compile(m).fragmentShader
  assert.equal(src.split(marker).length, 2)
  assert.ok(src.indexOf(marker) < src.indexOf('#include <lights_physical_fragment>'))
  m.dispose()
  assert.equal(m.onBeforeCompile, orig)
}
surfaces.dispose()
const cloth = new T.MeshStandardMaterial({ name: 'coat' })
addArenaLight(cloth, { value: 0 }, surfacesOf(cloth.name))
assert.equal(compile(cloth).uniforms.uFinish.value.x, 1)

// Sample the whole speed range, including the walk-to-jog transition.
const arms = new Float64Array(12)
let prev = 0
for (let i = 0; i <= 600; i++) {
  strideArms(arms, 0.5, 0, ramp(i / 100, 1.45, 3.65))
  const angle = Math.acos(arms[0]*arms[3]+arms[1]*arms[4]+arms[2]*arms[5])
  assert.ok(angle >= prev && (!i || angle - prev < 0.011))
  assert.ok(arms[2] > arms[8])
  if (i === 100) assert.ok(angle < 0.45)
  prev = angle
}
assert.ok(prev > 1.5 && prev < 1.75)
console.log('Courtyard, arena and arm transitions passed')
