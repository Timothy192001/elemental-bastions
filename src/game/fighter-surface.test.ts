// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/fighter-surface.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { GRAIN, NEAR, addSurface, eyesOf, grainBytes, surfaceBody, surfaceOf, type Grain, type Surface } from './fighter-surface.ts'

// ---- names: character-forge's, the samurai captains', gear.ts's; and the ones the exported files really hold ----
const NAMES: Record<string, Surface | null> = {
  skin: 'skin', fire_face_skin: 'skin', eyes: 'eyes', hair: 'hair', fire_brow: 'hair', coat: 'cloth', under: 'cloth', wrap: 'cloth',
  water_fabric: 'cloth', earth_torso_cloth: 'cloth', leather: 'leather', trim: 'trim', metal: 'metal', armour: 'metal', guard: 'metal',
  air_gold: 'metal', fire_torso_lacquer: 'lacquer', gear_plate: 'lacquer', gear_metal: 'metal', gear_cloth: 'cloth', hand_nail: null, V68: null,
}
for (const [name, is] of Object.entries(NAMES)) assert.equal(surfaceOf(name), is, name)
{
  interface Fs { readFileSync(p: URL): Uint8Array; readdirSync(p: URL): string[]; existsSync(p: URL): boolean }
  const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs')
  const at = new URL('../../public/models/forge/fighters/', import.meta.url)
  for (const n of fs.existsSync(at) ? fs.readdirSync(at).filter((f) => f.endsWith('.glb')) : []) {
    const b = fs.readFileSync(new URL(n, at))
    const size = new DataView(b.buffer, b.byteOffset).getUint32(12, true)
    const json = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + size))) as { materials: { name: string }[] }
    for (const m of json.materials) assert.ok(surfaceOf(m.name), `${n}: nobody knows what ${m.name} is made of`)
  }
}

// ---- the grain's pictures ----
const SIZE = 256
for (const kind of ['pores', 'weave', 'hammered'] as Grain['picture'][]) {
  const a = grainBytes(kind)
  assert.deepEqual(a.slice(0, 4096), grainBytes(kind).slice(0, 4096), `${kind}: always the same`)
  const mean = [0, 0, 0, 0]
  for (let i = 0; i < a.length; i++) mean[i % 4] += a[i] / (SIZE * SIZE)
  assert.ok(Math.abs(mean[0] - 127.5) < 2 && Math.abs(mean[1] - 127.5) < 2, `${kind}: from far off it is flat`)
  assert.ok(mean[2] > 70 && mean[2] < 210, `${kind}: neither all down nor all up (${mean[2].toFixed(0)})`)
  // the step over the picture's edge is like any other step in it
  const step = (x: number): number => {
    let s = 0
    for (let y = 0; y < SIZE; y++) s += Math.abs(a[(y * SIZE + x) * 4 + 2] - a[(y * SIZE + ((x + 1) % SIZE)) * 4 + 2])
    return s / SIZE
  }
  let inside = 0
  for (let x = 0; x < SIZE - 1; x++) inside = Math.max(inside, step(x))
  assert.ok(step(SIZE - 1) <= inside * 1.05, `${kind}: no seam`)
}
for (const g of Object.values(GRAIN)) assert.ok(g.least < 1 && g.rough + g.patches < 0.6 && g.depth + g.tone < 0.45, 'a surface varies, it does not turn into another one')
assert.ok(NEAR.from < NEAR.to)

// ---- the layer on three.js's own shaders ----
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]
const build = (m: THREE.MeshStandardMaterial): Shader => {
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader } as unknown as Shader
  m.onBeforeCompile(s, null as never)
  return s
}
const named = (name: string, more: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial => {
  const m = new THREE.MeshPhysicalMaterial(more)
  m.name = name
  return m
}
{
  const seen = new Set<string>()
  for (const name of ['skin', 'eyes', 'hair', 'coat', 'leather', 'trim', 'armour', 'fire_torso_lacquer']) {
    const m = named(name, { alphaTest: name === 'hair' ? 0.5 : 0 })
    const was = m.color.clone()
    assert.ok(addSurface(m, { eye: [1.6, 0.013] }), name)
    assert.ok(!addSurface(m), `${name}: once only`)
    const s = build(m)
    assert.ok(s.fragmentShader.includes('uFlRim') && s.fragmentShader.includes('EB_FIGHTER_LIGHT'), `${name}: lit as a fighter`)
    // (crowd.ts, the marks and the rim put their own after it: three.js's lines have to be there still)
    for (const c of ['beginnormal_vertex', 'begin_vertex', 'skinning_vertex']) assert.ok(s.vertexShader.includes(`#include <${c}>`), `${name}: ${c}`)
    for (const c of ['clipping_planes_fragment', 'emissivemap_fragment', 'lights_fragment_end']) assert.ok(s.fragmentShader.includes(`#include <${c}>`), `${name}: ${c}`)
    assert.equal(s.fragmentShader.includes('RE_Direct_Skin'), name === 'skin', `${name}: only skin lets light in`)
    assert.equal(m.alphaToCoverage, name === 'hair')
    if (name !== 'eyes') assert.ok(m.color.equals(was), `${name}: the colour is the file's`)
    seen.add(m.customProgramCacheKey())
  }
  assert.ok(seen.size <= 4, `few programs (${[...seen].join(' ')})`)
}
{
  // what was there before still runs, first; a samurai's own look is not changed
  const m = named('fire_fabric', { sheen: 0, roughness: 0.4 })
  let ran = 0
  m.onBeforeCompile = () => void ran++
  addSurface(m, {}, true)
  build(m)
  assert.equal(ran, 1)
  assert.equal(m.sheen, 0)
  assert.equal(m.clearcoat, 0)
  const own = named('fire_face_skin')
  addSurface(own, {}, true)
  assert.ok(!build(own).fragmentShader.includes('RE_Direct_Skin'), 'it has a skin of its own')
}
{
  // a body: the eyes are found, everything shares one flow
  const root = new THREE.Group()
  const eyes = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 12).translate(0.03, 1.6, 0.1), named('eyes'))
  const coat = new THREE.Mesh(new THREE.BoxGeometry(), named('coat'))
  root.add(eyes, coat)
  const at = eyesOf(root)!
  assert.ok(Math.abs(at[0] - 1.6) < 1e-3 && Math.abs(at[1] - 0.012) < 1e-3)
  surfaceBody(root, [eyes.material as THREE.MeshPhysicalMaterial, coat.material as THREE.MeshPhysicalMaterial])
  const s = build(coat.material as THREE.MeshPhysicalMaterial)
  assert.ok((s.uniforms as Record<string, unknown>).uClothFlow === root.userData.flowU, 'the folds of one body travel together')
  assert.equal(eyesOf(new THREE.Group()), undefined)
}
console.log('fighter-surface: ok')
