// Clean edge light (src/features/soldier-edge-light): what the sum does to a normal, that it goes once into what soldiers and
// fighters wear, before any edge light reads the normal, and that taking the feature away leaves everything as it was.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin from '../src/features/soldier-edge-light/register.ts'
import { EDGE, facing, steadyEdge } from '../src/features/soldier-edge-light/shading.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainLod, dressBody, levelBody } from '../src/game/captain.ts'

const own = { parts: CaptainLod.prototype.parts, set: CaptainLod.prototype.set }
let off: (() => void) | undefined
const mount = (scene = new T.Scene()): void => { off = plugin.mount!({ scene } as FeatureContext) as () => void }
const count = (text: string, part: string): number => text.split(part).length - 1
const HEAD = 'uniform float uSteadyEdge;'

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

/** What a body wears, with the game's own light on it. */
function worn(...names: string[]): T.MeshPhysicalMaterial[] {
  const root = new T.Group()
  const mats = names.map((name) => new T.MeshPhysicalMaterial({ name }))
  for (const m of mats) root.add(new T.Mesh(new T.BoxGeometry(), m))
  dressBody(root, mats)
  return mats
}

/** A soldier's part as `crowd.ts` makes it: the fighter's material, copied, with more laid over its shader. */
function soldier(from: T.MeshPhysicalMaterial): T.InstancedMesh {
  const mat = from.clone()
  const before = from.onBeforeCompile
  const key = from.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => before.call(from, sh, r)
  mat.customProgramCacheKey = () => `${key}|crowd`
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), mat, 1)
  mesh.name = `crowd-water-far-${from.name}`
  return mesh
}

/** The sun's edge light (arena-light.ts) for a surface that faces the camera this much. */
const edge = (v: number): number => (1 - Math.max(0, v)) ** 3.65

describe('how far a normal may look away', () => {
  it('leaves a smooth body alone', () => {
    // a limb 30 pixels wide: its triangles look where its normals do
    for (const v of [0.15, 0.3, 0.6, 1]) expect(facing(v, v, 1 / 30)).toBe(v)
  })

  it('keeps the light on a real edge', () => {
    expect(edge(facing(0, 0.05, 1 / 30))).toBeGreaterThan(0.9)
  })

  it('takes it off a triangle that faces the camera while its normal looks away', () => {
    expect(edge(-0.4)).toBe(1)
    expect(edge(facing(-0.4, 0.8, 0.05))).toBeLessThan(0.05)
  })

  it('takes most of it off what is smaller than a pixel', () => {
    expect(edge(facing(0, 0, 1.2))).toBeLessThan(0.1)
    expect(facing(0, 0, 50)).toBe(EDGE.most)
  })
})

describe('in the shaders', () => {
  it('comes after the normal is made and before anything reads it', () => {
    mount()
    const [coat] = worn('coat')
    const sh = compile(coat)
    expect(sh.fragmentShader).toContain('uTeamRim.rgb * pow(')
    expect(steadyEdge(sh, { value: 1 })).toBe(true)
    const at = sh.fragmentShader.indexOf('if (uSteadyEdge > 0.5)')
    expect(at).toBeGreaterThan(sh.fragmentShader.indexOf('#include <normal_fragment_maps>'))
    for (const reader of ['uTeamRim.rgb * pow(', '#include <lights_physical_fragment>', '#include <lights_fragment_begin>', 'float ebEdge']) {
      expect(sh.fragmentShader.indexOf(reader), reader).toBeGreaterThan(at)
    }
    expect(steadyEdge(sh, { value: 1 }), 'a second time').toBe(false)
    expect(steadyEdge({ uniforms: {}, fragmentShader: 'void main() {}' }, { value: 1 }), 'another kind of shader').toBe(false)
  })

  it('goes once into every part of a soldier, those there already and those that come later', () => {
    const scene = new T.Scene()
    const crowd = new T.Group()
    crowd.name = 'crowd'
    scene.add(crowd)
    const parts = worn('coat', 'skin', 'metal').map(soldier)
    crowd.add(parts[0])
    mount(scene)
    crowd.add(parts[1], parts[2], parts[0])
    for (const { material, name } of parts) {
      const m = material as T.Material
      expect(count(compile(m).fragmentShader, HEAD), name).toBe(1)
      expect(m.customProgramCacheKey(), name).toMatch(/\|crowd\|soldier-edge-light$/)
    }
    off!()
    const late = soldier(worn('coat')[0])
    crowd.add(late)
    expect(compile(late.material as T.Material).fragmentShader).not.toContain(HEAD)
    expect(compile(parts[0].material as T.Material).uniforms.uSteadyEdge.value, 'switched off by its number').toBe(0)
  })

  it('goes once into a fighter’s clothes, not his head, and only once into a soldier made from them', async () => {
    vi.stubGlobal('self', globalThis)
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
    const d = readFileSync('public/models/forge/fighters/water.glb')
    const { scene: body } = await new GLTFLoader().parseAsync(d.buffer.slice(d.byteOffset, d.byteOffset + d.length) as ArrayBuffer, '')
    levelBody(body)
    const lod = new CaptainLod(body)
    const mats = own.parts.call(lod).map((p) => p.mesh.material as T.MeshPhysicalMaterial)
    dressBody(body, mats)
    mount()
    lod.set(0)
    lod.parts()
    lod.set(0)
    const heads = mats.filter((m) => /^(skin|hair|eyes)/.test(m.name))
    expect(heads.length).toBeGreaterThan(2)
    expect(mats.length).toBeGreaterThan(heads.length + 2)
    for (const m of mats) expect(count(compile(m).fragmentShader, HEAD), m.name).toBe(heads.includes(m) ? 0 : 1)
    off!()

    const scene = new T.Scene()
    const crowd = new T.Group()
    crowd.name = 'crowd'
    scene.add(crowd)
    const made = soldier(mats.find((m) => m.name === 'coat')!)
    crowd.add(made)
    mount(scene)
    expect(count(compile(made.material as T.Material).fragmentShader, HEAD)).toBe(1)
  })
})
