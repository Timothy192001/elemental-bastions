// Faces in coloured light (src/features/hero-true-skin): that the places its two rules go into are still there under every
// layer the game itself puts on a fighter, that only heads get it, and that switching it off leaves heads as they were.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin, { isHead } from '../src/features/hero-true-skin/register.ts'
import { TRUE_SKIN, trueSkin } from '../src/features/hero-true-skin/shading.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod, dressBody, levelBody } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { lightFace } from '../src/game/hero-skin.ts'

const own = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
let off: (() => void) | undefined
const mount = (): void => { off = plugin.mount!({} as FeatureContext) as () => void }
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

async function fighter(id: string): Promise<{ lod: CaptainLod; mats: T.MeshPhysicalMaterial[] }> {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const d = readFileSync(`public/models/forge/fighters/${id}.glb`)
  const { scene } = await new GLTFLoader().parseAsync(d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer, '')
  sculptHero(scene)
  levelBody(scene)
  const lod = new CaptainLod(scene)
  const mats = own.parts.call(lod).map((p) => p.mesh.material as T.MeshPhysicalMaterial)
  for (const m of mats) lightFace(m)
  dressBody(scene, mats)
  return { lod, mats }
}

describe('faces in coloured light', () => {
  it.each(['stone', 'fire', 'air', 'water', 'earth'])('goes once into skin, hair and eyes of %s, over the game’s own layers', async (id) => {
    const { lod, mats } = await fighter(id)
    const before = new Map(mats.map((m) => [m, m.customProgramCacheKey()]))
    mount()
    lod.set(0)
    lod.parts()
    lod.set(0)
    expect(mats.filter((m) => isHead(m.name)).map((m) => m.name).sort()).toEqual(expect.arrayContaining(['eyes', 'hair', 'skin']))
    for (const m of mats) {
      if (!isHead(m.name)) {
        expect(m.customProgramCacheKey(), m.name).toBe(before.get(m))
        continue
      }
      expect(count(m.customProgramCacheKey(), '|hero-true-skin'), m.name).toBe(1)
      const { fragmentShader: f, uniforms } = compile(m)
      expect(count(f, 'uniform float uTrueSkin;'), m.name).toBe(1)
      expect(count(f, 'ebTrueRim(uTeamRim.rgb, diffuseColor.rgb) * pow('), m.name).toBe(1)
      expect(count(f, 'ebTrueLight(uRimCol * diffuseColor.rgb, diffuseColor.rgb) * ('), m.name).toBe(1)
      expect(f, `${m.name}: no edge light goes round it`).not.toMatch(/\+= uTeamRim\.rgb/)
      // the sum of all light, once it is made, and before it is put together with shine and glow
      const at = f.indexOf('totalDiffuse = ebTrueLight(')
      expect(at, m.name).toBeGreaterThan(f.indexOf('vec3 totalDiffuse ='))
      expect(at, m.name).toBeLessThan(f.indexOf('vec3 outgoingLight ='))
      expect(uniforms.uTrueSkin.value).toBe(1)
    }
  })

  it('is a number for three.js, so taking it away compiles nothing', async () => {
    const { lod, mats } = await fighter('air')
    mount()
    lod.parts()
    const skin = mats.find((m) => m.name === 'skin')!
    const key = skin.customProgramCacheKey()
    const { uniforms } = compile(skin)
    off!()
    off = undefined
    expect(uniforms.uTrueSkin.value).toBe(0)
    expect(skin.customProgramCacheKey()).toBe(key)
    // and back: the same layer, not a second one
    mount()
    lod.parts()
    expect(uniforms.uTrueSkin.value).toBe(1)
    expect(skin.customProgramCacheKey()).toBe(key)
  })

  it('leaves a shader alone that is no fighter’s', () => {
    const sh = { uniforms: {}, fragmentShader: T.ShaderLib.physical.fragmentShader }
    expect(trueSkin(sh, { value: 1 })).toBe(false)
    expect(sh.fragmentShader).toBe(T.ShaderLib.physical.fragmentShader)
    expect(sh.uniforms).toEqual({})
  })

  it('takes colour out of strong light only, and never all of it', () => {
    expect(TRUE_SKIN.from).toBeGreaterThan(0.2)
    expect(TRUE_SKIN.full).toBeGreaterThan(TRUE_SKIN.from)
    expect(TRUE_SKIN.adapt).toBeLessThan(0.8)
    expect(TRUE_SKIN.pale).toBeLessThan(1)
  })
})
