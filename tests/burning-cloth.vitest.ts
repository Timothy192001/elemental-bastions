// Cloth that burns (src/features/burning-cloth): only the game's fire is turned into embers, once in the coat of every fighter,
// whoever patches the material earlier or later; embers are as large on every body; switching it off leaves the coat as it was.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin from '../src/features/burning-cloth/register.ts'
import { BURN, isFire, ROUND, tick, USUAL, uvPerMetre } from '../src/features/burning-cloth/rules.ts'
import { burn } from '../src/features/burning-cloth/shading.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod, dressBody, levelBody } from '../src/game/captain.ts'
import { LEGION } from '../src/game/legion.ts'

const own = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
const ctx = { paused: false } as FeatureContext
let off: (() => void) | undefined
const mount = (): void => { off = plugin.mount!(ctx) as () => void }
const count = (text: string, part: string): number => text.split(part).length - 1

afterEach(() => {
  off?.()
  off = undefined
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

const linear = (hex: number): [number, number, number] => new T.Color(hex).toArray() as [number, number, number]

describe('what counts as fire', () => {
  it('is the light the game puts on whoever burns, however weak', () => {
    for (const k of [0.14, 0.32, 0.5, 1.6]) {
      const [r, g, b] = linear(0xff4a10)
      expect(isFire(r * k, g * k, b * k)).toBe(true)
    }
  })
  it('is not frost, a plain hit, a downed hero, the Hollow Legion or no light at all', () => {
    for (const hex of [0xa8dcff, 0xffb080, 0xd01818, 0]) expect(isFire(...linear(hex))).toBe(false)
    for (const v of Object.values(LEGION.glow)) expect(isFire(v[0], v[1], v[2])).toBe(false)
  })
  it('is still that light in game.ts', () => {
    expect(count(readFileSync('src/game/game.ts', 'utf8'), 'fig.bodyMat.emissive.setHex(0xff4a10)')).toBe(1)
  })
})

describe('the coat of a fighter', () => {
  it.each(['stone', 'fire', 'air', 'water', 'earth'])('of %s burns, once, and nothing else on them does', async (id) => {
    const { lod, coat, rest } = await fighter(id)
    const before = { patch: coat.onBeforeCompile, key: coat.customProgramCacheKey(), others: rest.map((m) => m.customProgramCacheKey()) }
    const { mesh, geo } = own.parts.call(lod).find((p) => p.mesh.material === coat)!
    const k = uvPerMetre(mesh, geo)
    mount()
    lod.set(0)
    lod.parts()
    lod.set(1)
    // (somebody who patches it later keeps ours)
    const mine = coat.onBeforeCompile
    expect(mine).not.toBe(before.patch)
    const { fragmentShader: text, uniforms } = compile(coat)
    expect(count(text, 'uniform float uBurnT;')).toBe(1)
    expect(count(text, 'float bcHeat = 0.0;')).toBe(1)
    // it has the game's two layers to go by: the height over the ground, and the scorch that stays
    expect(text).toMatch(/smoothstep\([\d., ]+, vEbHigh\)/)
    expect(text).toContain('max(bcOn, min(1.0, uMarks.x')
    // and what was there before is still there
    for (const kept of ['uRimCol *', 'ebPatch', 'uEbBounce']) expect(text).toContain(kept)
    expect(count(coat.customProgramCacheKey(), '|burning-cloth')).toBe(1)
    expect(rest.map((m) => m.customProgramCacheKey())).toEqual(before.others)
    // embers as large on every body: a coat's picture goes round a few times a metre
    expect(k).toBeGreaterThan(2)
    expect(k).toBeLessThan(12)
    expect(uniforms.uBurnM.value).toBeCloseTo(1 / k, 6)
    off!()
    off = undefined
    expect(coat.onBeforeCompile).toBe(before.patch)
    expect(coat.customProgramCacheKey()).toBe(before.key)
  })

  it('lets go under a later patch without breaking it', async () => {
    const { lod, coat } = await fighter('water')
    mount()
    lod.parts()
    const [patch, key] = [coat.onBeforeCompile, coat.customProgramCacheKey]
    coat.onBeforeCompile = (sh, r) => { patch.call(coat, sh, r); sh.fragmentShader += '// later' }
    coat.customProgramCacheKey = () => key.call(coat) + '|later'
    expect(coat.customProgramCacheKey()).toMatch(/\|burning-cloth\|later$/)
    off!()
    off = undefined
    expect(coat.customProgramCacheKey()).not.toContain('burning-cloth')
    expect(compile(coat).fragmentShader).not.toContain('uBurnT')
    expect(compile(coat).fragmentShader).toContain('// later')
  })
})

describe('the shader', () => {
  it('leaves one it does not know alone', () => {
    const sh = { uniforms: {}, fragmentShader: 'void main() {}' } as unknown as T.WebGLProgramParametersWithUniforms
    expect(burn(sh, { value: 0 }, { value: 1 })).toBe(false)
    expect(sh).toEqual({ uniforms: {}, fragmentShader: 'void main() {}' })
  })
  it('does without the game\'s own layers', () => {
    const sh = { ...T.ShaderLib.physical, uniforms: {} } as T.WebGLProgramParametersWithUniforms
    expect(burn(sh, { value: 0 }, { value: 1 })).toBe(true)
    expect(sh.fragmentShader).not.toMatch(/vEbHigh|uMarks/)
  })
  it('has numbers that fit together', () => {
    expect(BURN.share.reduce((a, b) => a + b)).toBeCloseTo(1, 6)
    // even at the hem, as fire lands, only about half of the cloth has caught: its colour stays to be seen
    expect(BURN.caught + BURN.land + BURN.hem).toBeLessThan(0.56)
    expect(BURN.hemFrom).toBeLessThan(BURN.hemTo)
  })
})

it('measures a shape without a picture as the usual one', () => {
  const bones = [new T.Bone()]
  const box = new T.BoxGeometry()
  const n = box.attributes.position.count
  box.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(n * 4), 4))
  box.setAttribute('skinWeight', new T.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4))
  const flat = box.clone().deleteAttribute('uv')
  const mesh = (g: T.BufferGeometry): T.SkinnedMesh => { const m = new T.SkinnedMesh(g); m.add(bones[0]); m.bind(new T.Skeleton(bones)); return m }
  expect(uvPerMetre(mesh(flat))).toBe(USUAL)
  // (a box of one metre with the whole picture on each side)
  expect(uvPerMetre(mesh(box))).toBeCloseTo(1, 5)
})

it('creeps by the game\'s clock, in whole numbers, and stands still in a pause', () => {
  let t = 0
  for (let i = 0; i < 60; i++) t = tick(t, 1 / 60)
  expect(Math.abs(t - 1000)).toBeLessThan(40)
  expect(Number.isInteger(t)).toBe(true)
  expect(tick(ROUND - 5, 0.01)).toBe(5)
})
