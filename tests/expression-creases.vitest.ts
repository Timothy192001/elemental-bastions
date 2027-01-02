import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Creases, FOLD_LEFT, FOLD_RIGHT, FROWN, RAISE, SQUINT } from '../src/features/expression-creases/rules.ts'
import plugin from '../src/features/expression-creases/register.ts'
import { FACE_UV, crease, on } from '../src/features/expression-creases/shading.ts'
import { measureFace, restWeights, sourceOf, type Weights } from '../src/features/hero-facial-expressions/face-shape.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { MOOD, type Mood } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { CaptainLod, makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { lightFace } from '../src/game/hero-skin.ts'

const face = (mood: Mood, more: Partial<Weights> = {}): Weights => ({ ...restWeights(), ...MOOD[mood], ...more })
const settle = (c: Creases, w: Weights, seconds = 1.5, hz = 60): Creases => {
  for (let i = 0; i < seconds * hz; i++) c.step(1 / hz, w)
  return c
}

describe('how deep the folds are', () => {
  it('leaves a face at rest and a beaten one smooth', () => {
    expect([...settle(new Creases(), face('calm')).depth]).toEqual([0, 0, 0, 0, 0])
    expect([...settle(new Creases(), face('out')).depth]).toEqual([0, 0, 0, 0, 0])
  })

  it('folds each part of the face by the muscle that moves it', () => {
    const fight = settle(new Creases(), face('focus')).depth
    expect(fight[FROWN]).toBeGreaterThan(0.5)
    expect(fight[RAISE] + fight[FOLD_LEFT] + fight[FOLD_RIGHT]).toBe(0)
    const pain = settle(new Creases(), face('flinch', { inner: 0.8, lower: 0.5 })).depth
    expect(Math.min(pain[RAISE], pain[SQUINT], pain[FOLD_LEFT], pain[FOLD_RIGHT])).toBeGreaterThan(0.6)
    // the smile is crooked, and so are its folds
    const smile = settle(new Creases(), face('smirk')).depth
    expect(smile[FOLD_RIGHT]).toBeGreaterThan(0.95)
    expect(smile[FOLD_LEFT]).toBeLessThan(0.3)
  })

  it('holds the corners of the eyes through a blink', () => {
    const c = settle(new Creases(), face('flinch', { lid: 0.2, lower: 0.72, inner: 0, stretch: 0 }))
    const before = c.depth[SQUINT]
    expect(before).toBeGreaterThan(0.8)
    for (const lid of [0.4, 0.7, 0.95, 1, 1, 0.95, 0.7, 0.4]) {
      c.step(1 / 60, face('calm', { lid, lower: 0.9 * (1 - lid) }))
      expect(c.depth[SQUINT]).toBeCloseTo(before, 1)
    }
  })

  it.each([24, 60, 120])('comes fast and goes slowly at %i Hz, and stands still in a hit-stop', (hz) => {
    const c = settle(new Creases(), face('focus', { knit: 1.3 }), 0.125, hz)
    expect(c.depth[FROWN]).toBeGreaterThan(0.95)
    const held = [...c.depth]
    c.step(0, face('calm'))
    expect([...c.depth]).toEqual(held)
    settle(c, face('calm'), 0.125, hz)
    expect(c.depth[FROWN]).toBeGreaterThan(0.4)
    expect(c.depth[FROWN]).toBeLessThan(0.55)
    settle(c, face('calm'), 2, hz)
    expect(c.depth[FROWN]).toBe(0)
  })
})

function compile(m: THREE.Material): THREE.WebGLProgramParametersWithUniforms {
  const sh = { ...THREE.ShaderLib.physical, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

describe('on the five heads', () => {
  const globals = globalThis as unknown as Record<string, unknown>
  const { self, createImageBitmap: bitmap } = globals
  const lod = CaptainLod.prototype
  const { parts, set } = lod
  const { update, dispose } = HeroFace.prototype
  let stop: () => void
  beforeAll(() => {
    globals.self = globals
    globals.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
    stop = plugin.mount!({} as FeatureContext) as () => void
  })
  afterAll(() => {
    globals.self = self
    globals.createImageBitmap = bitmap
  })

  async function fighter(id: string) {
    const bytes = readFileSync(new URL(`../public/models/forge/fighters/${id}.glb`, import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer, '')
    sculptHero(scene)
    const get = (name: string) => scene.getObjectByName(name) as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>
    const skin = get('Skin'), eyes = get('Eyes')
    for (const m of [skin, eyes]) lightFace(m.material)
    keepParts(scene, markParts([skin, eyes, get('Brows'), get('Lashes')]))
    const body = new CaptainLod(new THREE.Group())
    Object.assign(body, { meshes: [skin, eyes].map((mesh) => ({ mesh, geos: [mesh.geometry] })) })
    return { scene, skin, eyes, body }
  }

  it.each(['earth', 'stone', 'water', 'fire', 'air'])('%s: the lines lie where the picture has the features', async (id) => {
    const { skin, eyes } = await fighter(id)
    const marks = measureFace([skin, eyes].map((m) => sourceOf(m.geometry, m.geometry.userData.parts)!))!
    const { position: p, uv } = skin.geometry.attributes
    // the frown line stands 5.6 mm from the middle, the smile fold starts beyond the wing: that much room there is
    // [where on the head (mm), where the shader takes it to be, how far off it may be]
    const places = [
      ['between the brows', 0, 18, 0, 18, 4],
      ['forehead', 0, 38, 0, 36, 13],
      ['outer corner of the eye', 51, 0, 53, 1, 5],
      ['wing of the nose', 16, -42, 11, -35, 7],
      ['corner of the mouth', 25, marks.mouth, 20, -67, 5],
    ] as const
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 1000, y = (p.getY(i) - marks.eye) * 1000, z = p.getZ(i) * 1000
      const across = (uv.getX(i) - FACE_UV.middle) * FACE_UV.across, up = (FACE_UV.eyes - uv.getY(i)) * FACE_UV.up
      // nothing but a head (the hands share the picture) is where lines are drawn
      if (Math.abs(across) < 72 && up > -76 && up < 56) expect(Math.abs(x) < 100 && Math.abs(y) < 125, `${id} ${x} ${y} ${z}`).toBe(true)
      if (z < 40) continue
      if (Math.abs(x) > 8 && Math.abs(x) < 50 && Math.abs(y) < 60) expect(Math.sign(across)).toBe(Math.sign(x))
    }
    const head = new THREE.Mesh(skin.geometry, new THREE.MeshBasicMaterial())
    const front = new THREE.Vector3(0, 0, -1)
    for (const [name, x, y, across, up, within] of places) {
      const at = new THREE.Raycaster(new THREE.Vector3(x / 1000, marks.eye + y / 1000, 1), front).intersectObject(head)[0].uv!
      const off = Math.hypot((at.x - FACE_UV.middle) * FACE_UV.across - across, (FACE_UV.eyes - at.y) * FACE_UV.up - up)
      expect(off, `${name}, mm away`).toBeLessThan(within)
    }
  })

  it('shows on the body that makes the face and on no other, without another program', async () => {
    const a = await fighter('stone'), b = await fighter('stone')
    for (const f of [a, b]) {
      f.body.set(0)
      f.body.parts()
    }
    expect(a.skin.material.customProgramCacheKey()).toBe(b.skin.material.customProgramCacheKey())
    expect(a.skin.material.customProgramCacheKey().split('expression-creases')).toHaveLength(2)
    expect(a.eyes.material.customProgramCacheKey()).not.toContain('expression-creases')
    const key = a.skin.material.customProgramCacheKey()
    const sh = compile(a.skin.material), other = compile(b.skin.material)
    const mine = sh.uniforms.uCrease.value as Float32Array
    expect(sh.fragmentShader.split('uniform float uCrease[5]')).toHaveLength(2)
    expect(sh.fragmentShader.indexOf('uCrease[0] *')).toBeLessThan(sh.fragmentShader.indexOf('#include <lights_physical_fragment>'))
    expect(sh.vertexShader).toBe(compile(b.eyes.material).vertexShader) // (no varying, nothing for the vertices to do)
    expect(sh.uniforms.uCreaseOn.value).toBe(1)

    const state = Object.assign(makeCaptainState(), { blocking: true, foeDist: 3 })
    const fights = HeroFace.find(a.scene, 5)!, rests = HeroFace.find(b.scene, 5)!
    for (let i = 0; i < 90; i++) {
      fights.update(1 / 60, state)
      rests.update(1 / 60, makeCaptainState())
    }
    expect(mine[FROWN]).toBeGreaterThan(0.4)
    expect([...(other.uniforms.uCrease.value as Float32Array)]).toEqual([0, 0, 0, 0, 0])
    expect(a.skin.material.customProgramCacheKey()).toBe(key)
    fights.dispose()
    expect([...mine]).toEqual([0, 0, 0, 0, 0])
    rests.dispose()
  })

  it('takes itself away', () => {
    stop()
    expect(on.value).toBe(0)
    expect(lod.parts).toBe(parts)
    expect(lod.set).toBe(set)
    expect(HeroFace.prototype.update).toBe(update)
    expect(HeroFace.prototype.dispose).toBe(dispose)
  })
})

it('leaves a shader it does not know alone', () => {
  const sh = { uniforms: {}, fragmentShader: 'void main() {}' }
  expect(crease(sh, new Float32Array(5))).toBe(false)
  expect(sh).toEqual({ uniforms: {}, fragmentShader: 'void main() {}' })
})

it('makes no garbage', () => {
  const c = new Creases()
  const w = face('focus')
  const run = (n: number) => { for (let i = 0; i < n; i++) { w.knit = i % 90 < 45 ? 1 : 0; c.step(1 / 60, w) } }
  run(60000)
  let best = Infinity
  for (let pass = 0; pass < 8; pass++) {
    const before = process.memoryUsage().heapUsed
    run(20000)
    const bytes = (process.memoryUsage().heapUsed - before) / 20000
    if (bytes >= 0) best = Math.min(best, bytes)
  }
  expect(best).toBeLessThan(64)
})
