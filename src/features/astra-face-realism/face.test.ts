import assert from 'node:assert/strict'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { keepParts, markParts } from '../../game/body-parts.ts'
import { CaptainLod, makeCaptainState } from '../../game/captain.ts'
import { sculptHero } from '../../game/hero-face.ts'
import { lightFace } from '../../game/hero-skin.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../types.ts'
import { closure, Eyes } from './motion.ts'
import plugin from './register.ts'

assert.equal(closure(0), 0)
assert.equal(closure(0.06), 1)
assert.equal(closure(0.14), 0)
const idle = makeCaptainState()
const clock = new FaceClock(481)
const quiet = new Eyes(9, 'air')
clock.step(0.1, idle)
quiet.step(clock, 0.1, true)
assert.equal(clock.weights.pitch, 0)
assert.equal(clock.weights.yaw, 0)

const a = new FaceClock(13), b = new FaceClock(14)
const left = new Eyes(13, 'fire'), right = new Eyes(14, 'air')
let last = 0, doubles = 0, blink = false, offset = false, yaw = 0
for (let i = 0; i < 24000; i++) {
  const seconds = i/120
  const w = a.step(1/120, idle)
  const other = b.step(1/120, idle)
  left.step(a, 1/120, false)
  right.step(b, 1/120, false)
  if (w.lid > 0.99 && !blink) {
    const gap = seconds-last
    if (gap < 0.4) doubles++
    else if (last) assert.ok(gap >= 3 && gap <= 6, 'natural blink interval ' + gap)
    last = seconds
  }
  blink = w.lid > 0.99
  if (blink && other.lid < 0.5) offset = true
  assert.ok(Math.abs(yaw-w.yaw) < 0.01 && w.lid <= 1 && w.lid >= 0)
  yaw = w.yaw
}
assert.ok(doubles > 0 && doubles < 18 && offset)
idle.alive = false
for (let i = 0; i < 120; i++) {
  a.step(1/60, idle)
  left.step(a, 1/60, false)
}
assert.ok(a.weights.lid > 0.99)
idle.alive = true

// Sample the visible atlas through the posed skin. The pupil spans ±0.4
// iris radii and the larger sky reflection is centred at (-0.29, -0.10).
function framing(id: string, skin: THREE.BufferGeometry, eyes: THREE.BufferGeometry) {
  const lids = new MeshBVH(skin.clone()), corneas = new MeshBVH(eyes.clone())
  const box = eyes.boundingBox!
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1))
  for (const side of [-1, 1]) {
    let top = Infinity, bottom = -Infinity, glint = false
    for (let x = -4; x <= 4; x += 0.25) for (let y = -8; y <= 8; y += 0.25) {
      ray.origin.set(side * (box.max.x - 0.013) + x / 1000, (box.min.y + box.max.y) / 2 + y / 1000, 0.2)
      const hit = corneas.raycastFirst(ray, THREE.DoubleSide)
      if (!hit?.uv || hit.distance >= (lids.raycastFirst(ray, THREE.DoubleSide)?.distance ?? Infinity)) continue
      const u = (hit.uv.x - 0.5) * 4.74, v = (hit.uv.y - 0.5) * 4.74
      if (Math.abs(u + 0.29) < 0.05 && Math.abs(v + 0.1) < 0.05) glint = true
      if (Math.abs(u) > 0.08 || Math.abs(v) > 1.5) continue
      top = Math.min(top, v)
      bottom = Math.max(bottom, v)
    }
    assert.ok(glint && top < -0.4 && top > -0.75 && bottom > 0.7 && bottom < 0.94,
      `${id} side ${side} iris from ${top} to ${bottom}, reflection visible ${glint}`)
  }
}

const find = HeroFace.find, step = FaceClock.prototype.step, set = CaptainLod.prototype.set
const ctx = { mode: 'city', paused: false } as FeatureContext
const stop = plugin.mount!(ctx) as () => void

// Measure the work added by this plugin separately from the shared clock.
function allocations(): void {
  const { process: node, gc } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } }; gc?: () => void }
  const gaze = new Eyes(31, 'air')
  const sample = new FaceClock(31)
  const w = sample.weights
  function frame(i: number) {
    plugin.update!(ctx, 1/60)
    if (i % 240 === 0) sample.blinks++
    w.lid = 0.1
    w.lower = 0
    w.pitch = 0.012
    w.yaw = (i % 120 < 60) ? -0.02 : 0.02
    gaze.step(sample, 1/60, false)
  }
  for (let i = 0; i < 30000; i++) frame(i)
  let best = Infinity
  for (let pass = 0; pass < 6; pass++) {
    gc?.()
    const start = node.memoryUsage().heapUsed
    for (let i = 0; i < 8000; i++) frame(i)
    const bytes = (node.memoryUsage().heapUsed - start) / 8000
    if (bytes >= 0) best = Math.min(bytes, best)
  }
  console.log(`Face tick: ${best.toFixed(2)} bytes per frame`)
  assert.ok(best < 8, 'no per-frame objects or boxed numbers')
}

function compile(m: THREE.Material) {
  const sh = { ...THREE.ShaderLib.physical, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}
const { readFileSync } = await import('node:fs' as string) as { readFileSync(path: URL): Uint8Array }
const globals = globalThis as unknown as Record<string, unknown>
const self = globals.self, bitmap = globals.createImageBitmap
globals.self = globals
globals.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
let tile: THREE.Texture | undefined
const originals = new Map<THREE.Material, THREE.Material['onBeforeCompile']>()
try {
  allocations()
  for (const id of ['earth', 'stone', 'water', 'fire', 'air']) {
    const bytes = readFileSync(new URL('../../../public/models/forge/fighters/' + id + '.glb', import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length) as ArrayBuffer, '')
    sculptHero(scene)
    const get = (name: string) => scene.getObjectByName(name) as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
    const skin = get('Skin'), eyes = get('Eyes'), hair = get('Hair')
    for (const mesh of [skin,eyes,hair]) {
      lightFace(mesh.material)
      originals.set(mesh.material, mesh.material.onBeforeCompile)
    }
    const lod = new CaptainLod(new THREE.Group())
    Object.assign(lod, { meshes: [skin,eyes,hair].map(mesh => ({ mesh, geos: [mesh.geometry] })) })
    lod.set(0)
    lod.parts()
    const sh = compile(skin.material)
    const map = sh.uniforms.uPores.value as THREE.Texture
    tile ??= map
    assert.equal(map, tile)
    assert.equal(map.image.width, 512)
    assert.ok(sh.vertexShader.includes('vComplexion') && sh.fragmentShader.includes('float faceDot'))
    const eyeShader = compile(eyes.material).fragmentShader
    assert.equal(eyeShader.split('float limbus').length, 2)
    assert.ok(eyeShader.includes('totalEmissiveRadiance += vec3(0.18,0.21,0.24)*windowLight'))
    assert.ok(compile(hair.material).fragmentShader.includes('float fibres'))
    assert.equal(get('Brows').material, hair.material)
    assert.equal(lod.stats().calls, 3)
    keepParts(scene, markParts([skin, eyes, get('Brows'), get('Lashes')]))
    const face = HeroFace.find(scene, 71)!
    face.update(1/60, idle)
    assert.ok(eyes.material.clearcoat > 0.8 && eyes.material.clearcoatRoughness < 0.1)
    framing(id, skin.geometry, eyes.geometry)
    for (let i = 0; i < 190 && !face.clock.blinks; i++) face.clock.step(1/30, idle)
    assert.equal(face.clock.blinks, 1)
    face.update(2/30, idle)
    assert.equal(face.clock.weights.lid, 1)
    face.update(0.08, idle)
    assert.ok(face.clock.weights.lid < 0.25)
    face.dispose()
  }
} finally {
  globals.self = self
  globals.createImageBitmap = bitmap
  stop()
}
for (const [m, original] of originals) assert.equal(m.onBeforeCompile, original)
assert.equal(HeroFace.find, find)
assert.equal(FaceClock.prototype.step, step)
assert.equal(CaptainLod.prototype.set, set)
console.log('Face detail, shared tile and blink timing passed on five rigs')
