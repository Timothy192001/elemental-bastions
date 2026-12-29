// Stone's rock without the glitter (src/features/stone-moves-rock): every piece of the game's shader it changes is still
// there, in the shared rock and in every copy whoever makes it, and switching it off leaves the rock as it was.
import * as T from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin, { layRock } from '../src/features/stone-moves-rock/register.ts'
import { CORNERS, MOVES, ROCK, ROCKS, SHARED, isStone, settle } from '../src/features/stone-moves-rock/shading.ts'
import type { FeatureContext } from '../src/features/types.ts'

vi.stubGlobal('document', { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, setAttribute() {}, style: {} }) })
const { patchRock, rockMaterial, stoneWall } = await import('../src/game/earth-visuals.ts')
const { slabMaterial } = await import('../src/bases/siege/shield-march-visuals/shaders.ts')

let off: (() => void) | undefined
afterEach(() => {
  off?.()
  off = undefined
})

type Shader = T.WebGLProgramParametersWithUniforms
function compile(m: T.Material): Shader {
  const sh = { ...T.ShaderLib.physical, uniforms: {} } as unknown as Shader
  m.onBeforeCompile(sh, null as never)
  return sh
}
const lay = (scene = new T.Scene()): ReturnType<typeof layRock> => {
  const l = layRock(scene)
  off = l.undo
  return l
}
const count = (text: string, part: string): number => text.split(part).length - 1

describe('the shader', () => {
  it('still has every piece that is changed, once', () => {
    const sh = compile(rockMaterial())
    for (const c of [...SHARED, ...ROCKS]) expect(count(sh.fragmentShader, c.from), c.name).toBe(1)
    expect(count(sh.vertexShader, CORNERS.from)).toBe(1)
  })

  it('has them all changed, and nothing glows by itself or takes its slope from the grain', () => {
    const sh = compile(rockMaterial())
    settle(sh)
    for (const c of [...SHARED, ...ROCKS]) if (c.to) expect(count(sh.fragmentShader, c.to), c.name).toBe(1)
    expect(sh.fragmentShader).not.toContain('(lum - 0.4)')
    expect(sh.fragmentShader).not.toContain('indirectSpecular += vec3(')
    expect(sh.vertexShader).toContain(CORNERS.to)
  })

  it('is the same when it is laid twice, and leaves any other shader alone', () => {
    const sh = compile(rockMaterial())
    settle(sh)
    const once = { ...sh }
    settle(sh)
    expect(sh.fragmentShader).toBe(once.fragmentShader)
    expect(sh.vertexShader).toBe(once.vertexShader)
    const plain = { vertexShader: 'v', fragmentShader: '1.0 - 0.62 * ebSt.z * ebNear' }
    settle(plain)
    expect(plain).toEqual({ vertexShader: 'v', fragmentShader: '1.0 - 0.62 * ebSt.z * ebNear' })
  })

  it('lets the relief go before a pixel is as wide as a seam', () => {
    // (a bed is 1 / 4.6 m, a seam the outer 16% of it on either side, and deepest in the last 3%)
    expect(ROCK.fade.to).toBeLessThan((1 / 4.6) * 0.08)
    expect(ROCK.fade.from).toBeLessThan(ROCK.fade.to)
  })
})

describe('whose rock', () => {
  it('is the one the game shares, and copies that were made before', () => {
    const scene = new T.Scene()
    const early = rockMaterial().clone()
    patchRock(early)
    const other = new T.MeshStandardMaterial()
    scene.add(new T.Mesh(new T.BufferGeometry(), early), new T.Mesh(new T.BufferGeometry(), [other]))
    const { fitted } = lay(scene)
    expect(fitted).toEqual(new Set([rockMaterial(), early]))
    expect(compile(early).fragmentShader).toContain('// stone-moves-rock')
    expect(early.customProgramCacheKey()).toBe('eb-rock|stone-moves-rock')
  })

  it('and copies that are made in the fight, with whatever look they are given', () => {
    lay()
    const wall = (stoneWall().children[0] as T.Mesh).material as T.Material
    expect(compile(wall).fragmentShader).toContain('// stone-moves-rock')
    // (the same name as the shared rock: a wall that rises makes no new program)
    expect(wall.customProgramCacheKey()).toBe(rockMaterial().customProgramCacheKey())
    // one that lays its own look over the rock's
    const slab = slabMaterial()
    const sh = compile(slab)
    expect(sh.fragmentShader).toContain('// stone-moves-rock')
    expect(count(sh.fragmentShader, 'varying vec3 vCrack;')).toBe(1)
    expect(slab.customProgramCacheKey()).toBe('eb-shield-stone|stone-moves-rock')
    // and one with a look of its own and no name for it
    const bare = rockMaterial().clone()
    bare.onBeforeCompile = (sh) => { sh.uniforms.ownLook = { value: 1 } }
    expect(bare.customProgramCacheKey()).toContain('ownLook')
    expect(isStone(compile(bare).fragmentShader)).toBe(false)
  })

  it('has the stones of the moves too, whose beds stay', async () => {
    vi.stubGlobal('document', { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, setAttribute() {}, style: {} }), createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(4 * 1024 * 1024), addColorStop() {} }), set: () => true }) }) })
    const [load] = Object.values(import.meta.glob<{ stoneLook(): { mat: T.Material } }>('../src/game/*-earth-geo.ts'))
    const { stoneLook } = await load()
    const was = compile(stoneLook().mat).fragmentShader
    for (const c of [...SHARED, ...MOVES]) expect(count(was, c.from), c.name).toBe(1)
    lay()
    const now = compile(stoneLook().mat).fragmentShader
    for (const c of [...SHARED, ...MOVES]) if (c.to) expect(count(now, c.to), c.name).toBe(1)
    expect(now).toContain('1.0 + 0.300 * ebSt.w')
  })
})

describe('the plugin', () => {
  it('leaves the rock as it was', () => {
    const rock = rockMaterial()
    const was = { compile: rock.onBeforeCompile, key: rock.customProgramCacheKey, clone: rock.clone, text: compile(rock).fragmentShader }
    const undo = plugin.mount!({ scene: new T.Scene() } as FeatureContext) as () => void
    const made = rock.clone()
    patchRock(made as T.MeshStandardMaterial)
    expect(rock.onBeforeCompile).not.toBe(was.compile)
    undo()
    expect(rock.onBeforeCompile).toBe(was.compile)
    expect(rock.customProgramCacheKey).toBe(was.key)
    expect(rock.clone).toBe(was.clone)
    expect(Object.hasOwn(rock, 'clone')).toBe(false)
    expect(compile(made).fragmentShader).toBe(was.text)
    expect(made.customProgramCacheKey()).toBe('eb-rock')
  })

  it('runs nothing in a frame', () => {
    expect(plugin.id).toBe('stone-moves-rock')
    expect(plugin.update).toBeUndefined()
  })
})
