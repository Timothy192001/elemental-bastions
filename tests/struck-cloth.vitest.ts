// Cloth that is struck or frosted (src/features/struck-cloth): only those two of the game's lights are changed, once in the coat of
// every fighter, beside `burning-cloth` whichever of the two came first; switching it off leaves the coat as it was.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import burning from '../src/features/burning-cloth/register.ts'
import plugin from '../src/features/struck-cloth/register.ts'
import { STRUCK, isBlow, isFrost } from '../src/features/struck-cloth/rules.ts'
import { EVEN, strike } from '../src/features/struck-cloth/shading.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { CaptainLod, dressBody, levelBody } from '../src/game/captain.ts'
import { LEGION } from '../src/game/legion.ts'
import { WATER } from '../src/game/water-fx.ts'

const own = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
const offs: (() => void)[] = []
const mount = (p: FeaturePlugin): void => void offs.push(p.mount!({ paused: false } as FeatureContext) as () => void)
const dismount = (): void => { while (offs.length) offs.pop()!() }
const count = (text: string, part: string): number => text.split(part).length - 1
const linear = (hex: number): [number, number, number] => new T.Color(hex).toArray() as [number, number, number]

afterEach(() => {
  dismount()
  vi.unstubAllGlobals()
  expect(CaptainLod.prototype.parts).toBe(own.parts)
  expect(CaptainLod.prototype.set).toBe(own.set)
})

function compile(m: T.Material): T.WebGLProgramParametersWithUniforms {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

/** An exported fighter as a match dresses it; `coat` is the material the game lights. */
async function fighter(id: string): Promise<{ lod: CaptainLod; coat: T.MeshStandardMaterial; rest: T.Material[] }> {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const d = readFileSync(`public/models/forge/fighters/${id}.glb`)
  const { scene } = await new GLTFLoader().parseAsync(d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer, '')
  scene.updateMatrixWorld(true)
  let coat!: T.MeshStandardMaterial
  const mats: T.MeshStandardMaterial[] = []
  scene.traverse((o) => {
    const m = o as T.SkinnedMesh
    if (!m.isSkinnedMesh) return
    mats.push(m.material as T.MeshStandardMaterial)
    if ((m.material as T.Material).name === 'coat') coat = m.material as T.MeshStandardMaterial
  })
  levelBody(scene)
  scene.userData.marksU = { value: new T.Vector4() }
  scene.userData.groundU = { value: 0 }
  dressBody(scene, mats)
  return { lod: new CaptainLod(scene, coat), coat, rest: mats.filter((m) => m !== coat) }
}

describe('which light is which', () => {
  it('knows a blow and frost at every strength the game gives them, and neither for the other', () => {
    for (const k of [0.05, 0.28, 0.55]) {
      const blow = linear(0xffb080).map((v) => v * k) as [number, number, number]
      const frost = linear(0xa8dcff).map((v) => v * k) as [number, number, number]
      expect([isBlow(...blow), isFrost(...blow)]).toEqual([true, false])
      expect([isBlow(...frost), isFrost(...frost)]).toEqual([false, true])
    }
  })
  it('leaves fire, a downed hero, the Hollow Legion and no light at all alone', () => {
    for (const v of [linear(0xff4a10), linear(0xd01818), linear(0), ...Object.values(LEGION.glow)]) {
      expect(isBlow(v[0], v[1], v[2])).toBe(false)
      expect(isFrost(v[0], v[1], v[2])).toBe(false)
    }
  })
  it('is still what game.ts asks for', () => {
    const game = readFileSync('src/game/game.ts', 'utf8')
    expect(game).toMatch(/fig\.bodyMat\.emissive\.setHex\(0xffb080\)\s+fig\.bodyMat\.emissiveIntensity = 0\.28/)
    expect(count(game, 'fig.bodyMat.emissive.setHex(0xa8dcff)')).toBe(1)
    expect([STRUCK.blowFull, STRUCK.frostFull]).toEqual([0.28, WATER.frost.glow])
  })
})

describe('the coat of a fighter', () => {
  it.each(['stone', 'fire', 'air', 'water', 'earth'])('of %s has it once, and nothing else on them does', async (id) => {
    const { lod, coat, rest } = await fighter(id)
    const before = { patch: coat.onBeforeCompile, key: coat.customProgramCacheKey(), text: compile(coat).fragmentShader, others: rest.map((m) => m.customProgramCacheKey()) }
    // the paleness that hid the cloth is one line of the game's, taken out of the coat alone
    expect(count(before.text, EVEN)).toBe(1)
    mount(plugin)
    lod.set(0)
    lod.parts()
    lod.set(1)
    const { fragmentShader: text, uniforms } = compile(coat)
    expect(text).not.toContain(EVEN)
    for (const once of ['uniform float uStruckM;', 'float scBlow = 0.0;', 'float scRime =']) expect(count(text, once)).toBe(1)
    expect(text).toMatch(/smoothstep\([\d., ]+, vEbHigh\)/)
    for (const kept of ['uRimCol *', 'ebPatch', 'uEbBounce']) expect(text).toContain(kept)
    expect(uniforms.uStruckM.value).toBeGreaterThan(0.05)
    expect(count(coat.customProgramCacheKey(), '|struck-cloth')).toBe(1)
    expect(rest.map((m) => m.customProgramCacheKey())).toEqual(before.others)
    dismount()
    expect(coat.onBeforeCompile).toBe(before.patch)
    expect(coat.customProgramCacheKey()).toBe(before.key)
    expect(compile(coat).fragmentShader).toBe(before.text)
  })

  it.each([['first', [burning, plugin]], ['last', [plugin, burning]]] as const)('still burns when burning-cloth comes %s', async (_, order) => {
    const { lod, coat } = await fighter('water')
    for (const p of order) mount(p)
    lod.parts()
    const text = compile(coat).fragmentShader
    for (const once of ['float bcHeat = 0.0;', 'float bcGlow =', 'float scBlow = 0.0;', 'float scRime =']) expect(count(text, once)).toBe(1)
    // both ask after the light is there, and before the lights read the cloth
    expect(text.indexOf('float scBlow')).toBeGreaterThan(text.indexOf('vec3 totalEmissiveRadiance = emissive;'))
    expect(text.indexOf('float scRime')).toBeGreaterThan(text.indexOf('#include <normal_fragment_begin>'))
    expect(text.indexOf('float scRime')).toBeLessThan(text.indexOf('#include <lights_physical_fragment>'))
  })
})

describe('the shader', () => {
  it('leaves one it does not know alone', () => {
    const sh = { uniforms: {}, fragmentShader: 'void main() {}' } as unknown as T.WebGLProgramParametersWithUniforms
    expect(strike(sh, { value: 1 })).toBe(false)
    expect(sh).toEqual({ uniforms: {}, fragmentShader: 'void main() {}' })
  })
  it('has numbers that leave the cloth to be seen', () => {
    expect(STRUCK.share.reduce((a, b) => a + b)).toBeCloseTo(1, 6)
    // what hangs is mostly bare at full frost, and rime never hides all of the colour under it
    expect(STRUCK.cover).toBeLessThan(0.5)
    expect(STRUCK.hides).toBeLessThan(0.7)
    expect(STRUCK.hemFrom).toBeLessThan(STRUCK.hemTo)
  })
})
