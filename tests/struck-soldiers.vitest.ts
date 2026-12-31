// Soldiers who are struck (src/features/struck-soldiers): the sum, that it goes once into what the crowd's soldiers wear in the
// place of `crowd.ts`' even light, beside others who patch the same shader, and that switching it off gives the old light back.
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/struck-soldiers/register.ts'
import { LIT, legions, lit, type Vec3 } from '../src/features/struck-soldiers/rules.ts'
import { EVEN, fall } from '../src/features/struck-soldiers/shading.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { LEGION } from '../src/game/legion.ts'

const count = (text: string, part: string): number => text.split(part).length - 1
const linear = (hex: number, k: number): Vec3 => new T.Color(hex).multiplyScalar(k).toArray() as [number, number, number]
/** The siege's light for a blow (stage3.ts `GLOW` at 0.35), Tide and Flame; the matches' (game.ts), a blow, fire, frost. */
const BLOWS: Vec3[] = [[0.14, 0.28, 0.35], [0.35, 0.1575, 0.07], linear(0xffb080, 0.28), linear(0xff4a10, 0.5), linear(0xa8dcff, 0.55)]
const RED: Vec3 = [0.12, 0.012, 0.012]
const BLACK: Vec3 = [0.004, 0.004, 0.006]

let off: (() => void) | undefined
function mount(...there: T.Object3D[]): T.Group {
  const scene = new T.Scene()
  const crowd = new T.Group()
  crowd.name = 'crowd'
  if (there.length) crowd.add(...there)
  scene.add(crowd)
  off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
  return crowd
}
afterEach(() => {
  off?.()
  off = undefined
})

/** A part of a soldier as `crowd.ts` makes it: its lines, taken from its text. */
function soldier(name = 'crowd-water-near-coat'): T.InstancedMesh<T.BufferGeometry, T.MeshStandardMaterial> {
  const m = new T.MeshStandardMaterial()
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEbGlow;\nvarying float vEbFade;\nvarying float ebLeg;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${EVEN}`)
  }
  m.customProgramCacheKey = () => 'coat|crowd'
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), m, 1)
  mesh.name = name
  return mesh
}
function compile(m: T.Material): T.WebGLProgramParametersWithUniforms {
  const sh = { ...T.ShaderLib.standard, uniforms: {} } as T.WebGLProgramParametersWithUniforms
  m.onBeforeCompile(sh, null as never)
  return sh
}

describe('the light on the cloth', () => {
  it('leaves red cloth red, and dark cloth darker than the light', () => {
    for (const light of BLOWS) {
      const [r, g, b] = lit(RED, light, 1)
      expect(r).toBeGreaterThan(Math.max(g, b) * 1.4)
      const k = Math.max(...light)
      expect(Math.max(...lit(BLACK, light, 1))).toBeLessThan(k * 0.15)
    }
  })

  it('adds little to pale cloth, which would bleach', () => {
    const white: Vec3 = [0.75, 0.72, 0.65]
    for (const light of BLOWS) expect(Math.max(...lit(white, light, 1))).toBeLessThan(Math.max(...light) * 0.7)
  })

  it('is seen on every cloth: some on the whole of it, more at its edge', () => {
    for (const light of BLOWS) for (const own of [RED, BLACK]) {
      const k = Math.max(...light)
      const [mid, side] = [Math.max(...lit(own, light, 1)), Math.max(...lit(own, light, 0.15))]
      expect(mid).toBeGreaterThan(k * 0.05)
      expect(side).toBeGreaterThan(mid + k * 0.8)
    }
  })

  it('grows with the light and is nothing without it', () => {
    expect(lit(RED, [0, 0, 0], 0.5)).toEqual([0, 0, 0])
    const half = lit(RED, [0.07, 0.14, 0.175], 0.5)
    lit(RED, [0.14, 0.28, 0.35], 0.5).forEach((v, i) => expect(v).toBeCloseTo(half[i] * 2))
  })

  it("leaves the Hollow Legion's own glow alone, but not a blow at one of them", () => {
    for (const [r, g, b] of Object.values(LEGION.glow)) expect(legions(1, r, g, b)).toBe(true)
    for (const [r, g, b] of BLOWS) expect(legions(1, r, g, b)).toBe(false)
    expect(legions(0, 0.016, 0.004, 0.03)).toBe(false)
  })
})

describe('in the shader', () => {
  it('finds its place in crowd.ts as it is, where the normal and the cloth are known', () => {
    const crowd = readFileSync('src/game/crowd.ts', 'utf8')
    expect(count(crowd, EVEN)).toBe(1)
    expect(crowd).toContain(`'#include <emissivemap_fragment>\\n${EVEN}'`)
    expect(crowd).toContain('varying float ebLeg;')
    expect(crowd).toContain('mesh.name = `crowd-${id}-')
    const { fragmentShader: lines } = T.ShaderLib.standard
    const at = lines.indexOf('#include <emissivemap_fragment>')
    for (const known of ['vViewPosition', '#include <map_fragment>', '#include <normal_fragment_maps>']) {
      expect(lines.indexOf(known), known).toBeGreaterThan(-1)
      expect(lines.indexOf(known), known).toBeLessThan(at)
    }
  })

  it('goes in once, with the same numbers as the sum', () => {
    const mesh = soldier()
    mount(mesh)
    const sh = compile(mesh.material)
    expect(count(sh.fragmentShader, 'uniform float uStruckSoldiers;')).toBe(1)
    for (const n of [LIT.lift, LIT.tint, LIT.least, LIT.pale, LIT.edge, LIT.edgePow]) expect(sh.fragmentShader).toContain(n.toFixed(4))
    expect(fall(sh, { value: 1 }), 'a second time').toBe(false)
    expect(fall({ uniforms: {}, fragmentShader: 'void main() {}' } as never, { value: 1 }), 'another kind of shader').toBe(false)
  })

  it('reaches soldiers baked later, both shapes of one material once, and nobody else', () => {
    const crowd = mount()
    const near = soldier()
    const far = new T.InstancedMesh(near.geometry, near.material, 1)
    far.name = 'crowd-water-far-coat'
    const other = soldier('banner')
    crowd.add(near, far, other)
    expect(near.material.customProgramCacheKey()).toBe('coat|crowd|struck-soldiers')
    expect(other.material.customProgramCacheKey()).toBe('coat|crowd')
    expect(count(compile(near.material).fragmentShader, EVEN)).toBe(1)
  })

  it('gives the old light back by a number alone, without a new shader', () => {
    const mesh = soldier()
    mount(mesh)
    const { uniforms, fragmentShader } = compile(mesh.material)
    const key = mesh.material.customProgramCacheKey()
    const { version } = mesh.material
    expect(uniforms.uStruckSoldiers.value).toBe(1)
    off!()
    expect(uniforms.uStruckSoldiers.value).toBe(0)
    expect(fragmentShader).toMatch(/uStruckSoldiers < 0\.5[^{]*\{\s*totalEmissiveRadiance \+= vEbGlow;/)
    expect(mesh.material.customProgramCacheKey()).toBe(key)
    expect(mesh.material.version).toBe(version)
  })
})
