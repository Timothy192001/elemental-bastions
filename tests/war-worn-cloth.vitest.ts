// Dust and damp on a fighter's clothes (src/features/war-worn-cloth): patches in the place of the game's two even films, once in
// everything that shows a fighter's marks and in nothing else, beside the other features that patch the same shaders.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import burning from '../src/features/burning-cloth/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/war-worn-cloth/register.ts'
import { DAMP, DUST, WORN, covers } from '../src/features/war-worn-cloth/rules.ts'
import { EVEN, wear } from '../src/features/war-worn-cloth/shading.ts'
import { CaptainLod, dressBody, dressGear, levelBody } from '../src/game/captain.ts'
import { MARKS } from '../src/game/marks.ts'

const own = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
const ctx = { scene: new T.Scene(), paused: false } as unknown as FeatureContext
const offs: (() => void)[] = []
const mount = (p = plugin, c = ctx): void => void offs.push(p.mount!(c) as () => void)
const count = (text: string, part: string): number => text.split(part).length - 1
const undo = (): void => { while (offs.length) offs.pop()!() }

afterEach(() => {
  undo()
  vi.unstubAllGlobals()
  expect(CaptainLod.prototype.parts).toBe(own.parts)
  expect(CaptainLod.prototype.set).toBe(own.set)
})

function compile(m: T.Material): T.WebGLProgramParametersWithUniforms {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

/** An exported fighter as a match dresses it. */
async function fighter(id: string): Promise<{ scene: T.Object3D; lod: CaptainLod; mats: T.MeshStandardMaterial[] }> {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const d = readFileSync(`public/models/forge/fighters/${id}.glb`)
  const { scene } = await new GLTFLoader().parseAsync(d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer, '')
  scene.updateMatrixWorld(true)
  levelBody(scene)
  const mats = new Set<T.MeshStandardMaterial>()
  scene.traverse((o) => { if ((o as T.SkinnedMesh).isSkinnedMesh) mats.add((o as T.SkinnedMesh).material as T.MeshStandardMaterial) })
  dressBody(scene, mats)
  return { scene, lod: new CaptainLod(scene, [...mats].find((m) => m.name === 'coat')), mats: [...mats] }
}

describe('the clothes of a fighter', () => {
  it.each(['stone', 'fire', 'air', 'water', 'earth'])('of %s wear it, once, and skin, eyes, hair and metal do not', async (id) => {
    const { lod, mats } = await fighter(id)
    const before = mats.map((m) => ({ patch: m.onBeforeCompile, key: m.customProgramCacheKey() }))
    mount()
    lod.set(1)
    lod.parts()
    const names = new Set<string>()
    mats.forEach((m, i) => {
      const sh = compile(m)
      const worn = /^(coat|under|wrap|leather|guard|armour|trim)/.test(m.name)
      expect(count(m.customProgramCacheKey(), '|war-worn-cloth'), m.name).toBe(worn ? 1 : 0)
      if (!worn) return expect(m.onBeforeCompile).toBe(before[i].patch)
      names.add(m.name)
      expect(count(sh.fragmentShader, 'float wwLow'), m.name).toBe(1)
      expect(count(sh.vertexShader, 'vWorn = position;'), m.name).toBe(1)
      for (const line of Object.values(EVEN)) expect(sh.fragmentShader).not.toContain(line)
      // the scorch, the frost and the light of the arena are as they were
      for (const kept of ['uMarks.x * 0.7 * ebPatch', 'uMarks.w * 0.45', 'uMarks.w * 0.3', 'uRimCol *', 'uEbBounce']) expect(sh.fragmentShader).toContain(kept)
    })
    expect(names.size).toBeGreaterThan(2)
    undo()
    mats.forEach((m, i) => {
      expect(m.onBeforeCompile).toBe(before[i].patch)
      expect(m.customProgramCacheKey()).toBe(before[i].key)
    })
  })

  it('and armour that is put on later', async () => {
    const { scene, lod } = await fighter('fire')
    const body = own.parts.call(lod)[0].mesh.parent!
    mount()
    lod.set(1)
    const put = (name: string): T.Material => {
      const m = new T.MeshStandardMaterial({ name })
      dressGear(scene, [m])
      body.add(new T.Mesh(new T.BoxGeometry(), m))
      return m
    }
    expect(compile(put('armour_sculpted')).fragmentShader).toContain('float wwLow')
    expect(put('metal').customProgramCacheKey()).not.toContain('war-worn-cloth')
    undo()
    expect(put('armour_late').customProgramCacheKey()).not.toContain('war-worn-cloth')
  })

  it('and the sash that hangs in the field', () => {
    const scene = new T.Scene()
    const m = new T.MeshStandardMaterial({ name: 'cloth-sash' })
    dressGear(Object.assign(new T.Object3D(), { userData: { marksU: { value: new T.Vector4(0, 0, 0, 0) } } }), [m])
    scene.add(Object.assign(new T.Mesh(new T.BoxGeometry(), m), { name: 'hero-waist-sash' }))
    mount(plugin, { scene } as unknown as FeatureContext)
    expect(compile(m).fragmentShader).toContain('float wwLow')
    undo()
    expect(compile(m).fragmentShader).toContain(EVEN.dust)
  })

  it.each([[0, 1], [1, 0]])('beside cloth that burns, whichever comes first', async (...order) => {
    const { lod, mats } = await fighter('water')
    for (const i of order) mount([plugin, burning][i])
    lod.set(1)
    const sh = compile(mats.find((m) => m.name === 'coat')!)
    expect(count(sh.fragmentShader, 'float wwLow')).toBe(1)
    expect(count(sh.fragmentShader, 'float bcHeat = 0.0;')).toBe(1)
  })
})

describe('the shader', () => {
  it('still finds the films it takes the place of', () => {
    const text = readFileSync('src/game/captain.ts', 'utf8')
    for (const line of Object.values(EVEN)) expect(count(text, line), line).toBe(1)
  })
  it('leaves one it does not know alone', () => {
    const sh = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <normal_fragment_begin>' }
    expect(wear(sh)).toBe(false)
    expect(sh).toEqual({ vertexShader: '#include <begin_vertex>', fragmentShader: '#include <normal_fragment_begin>' })
  })
  it('works only on clothes that have been hit', () => {
    const sh = { vertexShader: '#include <begin_vertex>', fragmentShader: Object.values(EVEN).join('\n') + '\n#include <normal_fragment_begin>' }
    expect(wear(sh)).toBe(true)
    const body = sh.fragmentShader.slice(sh.fragmentShader.indexOf('roughnessFactor'))
    expect(body.indexOf('if (uMarks.y + uMarks.z > 0.004) {')).toBeLessThan(body.indexOf('wwNoise('))
  })
})

describe('where it lies', () => {
  const [HEM, WAIST, SHOULDER] = [0.3, 1.1, 1.5]
  it('gathers at the hem, dust on the shoulders too, and grows with every hit', () => {
    for (const kind of ['dust', 'damp'] as const) {
      expect(covers(kind, 0.5, HEM)).toBeGreaterThan(covers(kind, 0.5, WAIST) + 0.1)
      for (const y of [HEM, WAIST, SHOULDER]) for (let m = 0.1; m < MARKS.cap; m += 0.1) expect(covers(kind, m + 0.1, y)).toBeGreaterThan(covers(kind, m, y))
    }
    expect(covers('dust', 0.5, SHOULDER)).toBeGreaterThan(covers('dust', 0.5, WAIST))
    expect(covers('damp', 0.5, SHOULDER)).toBe(covers('damp', 0.5, WAIST))
  })
  it('never hides the chest, however often they are hit', () => {
    // (the noise is 0.5 in the middle: below it, less than half of the cloth is covered)
    for (const kind of ['dust', 'damp'] as const) expect(covers(kind, MARKS.cap, WAIST)).toBeLessThan(0.45)
    expect(DUST.hides).toBeLessThan(0.8)
  })
  it('has numbers that fit together', () => {
    for (const share of [DUST.share, DAMP.share]) expect(share.reduce((a: number, b) => a + b, 0)).toBeCloseTo(1, 6)
    for (const [a, b] of [WORN.hem, WORN.top, WORN.sleeve]) expect(a).toBeLessThan(b)
  })
})
