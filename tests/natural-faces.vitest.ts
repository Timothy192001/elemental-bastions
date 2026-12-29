// Healthy skin and living eyes (src/features/natural-faces): that all the blush and shade put on a face together stays within
// bounds and keeps its order, that the layer goes once into the skin and eyes of every fighter whoever adds theirs earlier or
// later, and that switching it off leaves faces as they were.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin, { kindOf } from '../src/features/natural-faces/register.ts'
import { FACE, naturalFace, settle } from '../src/features/natural-faces/shading.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod, dressBody, levelBody } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { finishEyes, finishSkin, lightFace } from '../src/game/hero-skin.ts'

const own = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
const ctx = {} as FeatureContext
let off: (() => void) | undefined
const mount = (): void => { off = plugin.mount!(ctx) as () => void }
const count = (text: string, part: string): number => text.split(part).length - 1

afterEach(() => {
  off?.()
  off = undefined
  plugin.onModeChange!(ctx, 'menu')
  vi.unstubAllGlobals()
  expect(CaptainLod.prototype.parts).toBe(own.parts)
  expect(CaptainLod.prototype.set).toBe(own.set)
})

function compile(m: T.Material): T.WebGLProgramParametersWithUniforms {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

async function fighter(id: string): Promise<{ lod: CaptainLod; mats: T.MeshPhysicalMaterial[] }> {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const d = readFileSync(`public/models/forge/fighters/${id}.glb`)
  const { scene } = await new GLTFLoader().parseAsync(d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer, '')
  sculptHero(scene)
  levelBody(scene)
  const lod = new CaptainLod(scene)
  const mats = own.parts.call(lod).map((p) => p.mesh.material as T.MeshPhysicalMaterial)
  for (const m of mats) {
    if (m.name === 'skin') finishSkin(m)
    if (m.name === 'eyes') finishEyes(m, id)
    lightFace(m)
  }
  dressBody(scene, mats)
  return { lod, mats }
}

const DARK = [0.16, 0.07, 0.04] as const
const FAIR = [0.62, 0.36, 0.26] as const
type Rgb = [number, number, number]
const layers = (c: readonly number[], n: number, by: Rgb): Rgb => c.map((v, i) => v * by[i] ** n) as Rgb
/** how much of its green and blue skin has lost beside its own colour */
const blush = (c: readonly number[], skin: readonly number[]): number => 1 - (c[1] / skin[1] + c[2] / skin[2]) / 2 / (c[0] / skin[0])
const light = (c: readonly number[]): number => 0.3 * c[0] + 0.5 * c[1] + 0.2 * c[2]

describe('the blush and shade of a face', () => {
  it.each([['dark', DARK], ['fair', FAIR]] as const)('of %s skin stay within bounds, however many layers there are', (_, skin) => {
    let red = 0
    let dark = 0
    for (let n = 1; n <= 12; n++) {
      // one layer more each time is never less blush or less shade than before
      const warm = blush(settle(layers(skin, n, [1.04, 0.92, 0.93]), skin), skin)
      expect(warm).toBeGreaterThan(red)
      expect(warm).toBeLessThanOrEqual(FACE.blush)
      red = warm
      const shade = 1 - light(settle(layers(skin, n, [0.85, 0.85, 0.85]), skin)) / light(skin)
      expect(shade).toBeGreaterThan(dark)
      expect(shade).toBeLessThanOrEqual(FACE.shade)
      dark = shade
    }
    // seven of them were half of the skin's green and blue gone: that was the sunburn
    expect(blush(layers(skin, 7, [1.04, 0.92, 0.93]), skin)).toBeGreaterThan(0.5)
  })

  it('leave bare skin as it is, and one faint layer nearly so', () => {
    settle(FAIR, FAIR).forEach((v, i) => expect(v).toBeCloseTo(FAIR[i], 6))
    const faint = layers(FAIR, 1, [1.01, 0.98, 0.98])
    expect(blush(settle(faint, FAIR), FAIR)).toBeGreaterThan(0.8 * blush(faint, FAIR))
  })

  it('do not hold back what is lighter than skin, and stand black', () => {
    expect(light(settle([0.8, 0.5, 0.4], FAIR))).toBeGreaterThan(light(FAIR))
    for (const v of [...settle([0, 0, 0], FAIR), ...settle([0, 0, 0], [0, 0, 0])]) expect(Number.isFinite(v)).toBe(true)
  })
})

describe('the layer', () => {
  it.each(['stone', 'fire', 'air', 'water', 'earth'])('goes once into the skin and eyes of %s, over the game’s own layers', async (id) => {
    const { lod, mats } = await fighter(id)
    const before = new Map(mats.map((m) => [m, m.customProgramCacheKey()]))
    mount()
    lod.set(0)
    lod.parts()
    lod.set(0)
    expect(mats.map(kindOf).filter(Boolean).sort()).toEqual(['eyes', 'skin'])
    for (const m of mats) {
      const kind = kindOf(m)
      if (!kind) {
        expect(m.customProgramCacheKey(), m.name).toBe(before.get(m))
        continue
      }
      expect(count(m.customProgramCacheKey(), '|natural-faces'), m.name).toBe(1)
      const { fragmentShader: f, uniforms } = compile(m)
      expect(count(f, 'uniform float uNaturalFace;'), m.name).toBe(1)
      expect(uniforms.uNaturalFace.value).toBe(1)
      expect(count(f, 'ebSettle(diffuseColor.rgb, ebOwnSkin)'), m.name).toBe(kind === 'skin' ? 1 : 0)
      expect(count(f, 'vec3 totalDiffuse ='), m.name).toBe(1)
    }
  })

  it('holds the sum of all layers, also of one that is put on after it', async () => {
    const { lod, mats } = await fighter('air')
    mount()
    lod.parts()
    const { fragmentShader: f } = compile(mats.find((m) => m.name === 'skin')!)
    // as hero-skin-shading and astra-face-realism do it
    const late = f
      .replace('#include <color_fragment>', '#include <color_fragment>\nLATE_COLOUR')
      .replace('#include <lights_physical_fragment>', 'LATE_PIGMENT\n#include <lights_physical_fragment>')
    const order = ['#include <map_fragment>', 'vec3 ebOwnSkin =', '#include <color_fragment>', 'LATE_COLOUR', 'LATE_PIGMENT', '#include <lights_physical_fragment>', 'diffuseColor.rgb = ebSettle(', '#include <lights_fragment_begin>']
    const at = order.map((s) => late.indexOf(s))
    expect(at.every((i) => i >= 0)).toBe(true)
    expect(at).toEqual([...at].sort((a, b) => a - b))
  })

  it('dims eyes at home only, and is a number for three.js, so nothing is compiled by it', async () => {
    const { lod, mats } = await fighter('water')
    mount()
    lod.parts()
    const eyes = mats.find((m) => m.name === 'eyes')!
    const key = eyes.customProgramCacheKey()
    const { uniforms } = compile(eyes)
    for (const [mode, home] of [['city', 1], ['duel', 0], ['visit', 1], ['stand', 0], ['menu', 0]] as const) {
      plugin.onModeChange!(ctx, mode)
      expect(uniforms.uNaturalHome.value, mode).toBe(home)
    }
    off!()
    off = undefined
    expect(uniforms.uNaturalFace.value).toBe(0)
    expect(eyes.customProgramCacheKey()).toBe(key)
    // and back: the same layer, not a second one
    mount()
    lod.parts()
    expect(uniforms.uNaturalFace.value).toBe(1)
    expect(eyes.customProgramCacheKey()).toBe(key)
  })

  it('leaves a shader alone that has no place for it', () => {
    const sh = { uniforms: {}, fragmentShader: 'void main() {}' }
    expect(naturalFace(sh, 'skin', { value: 1 }, { value: 0 })).toBe(false)
    expect(sh).toEqual({ uniforms: {}, fragmentShader: 'void main() {}' })
  })
})
