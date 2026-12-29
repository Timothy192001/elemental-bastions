// Your hero, seen through fire and smoke (src/features/hero-through-fire): that only what lies before the hero makes way, that the
// real pools of cards are found and patched so that the shader stays whole, and that everything is given back.
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CARDS, clearSight } from '../src/features/hero-through-fire/register.ts'
import plugin from '../src/features/hero-through-fire/register.ts'
import { SIGHT, stays } from '../src/features/hero-through-fire/rules.ts'
import { makeWay } from '../src/features/hero-through-fire/sight.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { EarthDebris } from '../src/game/earth-debris.ts'
import { Plumes } from '../src/game/plume-visuals.ts'
import { setPlumes } from '../src/game/plumes.ts'
import { SEE } from '../src/game/see-through.ts'

/** The hero 5 m before a level camera, their chest 0.2 m under its middle. */
const at = (x: number, y: number, z: number, on = 1): number => stays(x, y, z, 0, -0.2, -5, 0, 1, on)

describe('what makes way', () => {
  it('is a flame between the camera and the hero, from head to foot', () => {
    for (const y of [-1.4, -0.9, -0.2, 0.4]) expect(at(0, (y * 3) / 5, -3)).toBeCloseTo(SIGHT.keep, 5)
    // twenty of them over each other still let more than a third of the hero through
    expect((1 - SIGHT.keep) ** 20).toBeGreaterThan(0.33)
  })

  it('is nothing behind the hero, beside them, behind the camera, or while the game does not look at them', () => {
    expect(at(0, -0.2, -5.7)).toBe(1)
    expect(at(0, -0.2, -12)).toBe(1)
    expect(at(1.6, -0.2, -4)).toBe(1)
    expect(at(0, 1.7, -4)).toBe(1)
    expect(at(0, 0, 1)).toBe(1)
    expect(at(0, -0.2, -3, 0)).toBe(1)
    expect(stays(0, 0, -3, 0, 0, 2, 0, 1)).toBe(1)
  })

  it('has no edge: it comes back evenly to the side and in depth', () => {
    let last = at(0, -0.2, -3)
    for (let x = 0; x <= 1.2; x += 0.01) {
      const now = at(x, -0.3, -3)
      expect(now).toBeGreaterThanOrEqual(last - 1e-9)
      expect(now - last).toBeLessThan(0.06)
      last = now
    }
    expect(last).toBe(1)
    last = at(0, -0.2, -4.6)
    for (let z = -4.6; z >= -5.7; z -= 0.01) {
      const now = at(0, (-0.2 * -z) / 5, z)
      expect(now).toBeGreaterThanOrEqual(last - 1e-9)
      expect(now - last).toBeLessThan(0.06)
      last = now
    }
    expect(last).toBe(1)
  })
})

describe('the cards of the game', () => {
  let scene: THREE.Scene
  const mats = (): THREE.ShaderMaterial[] => scene.children.map((c) => (c as THREE.Mesh).material as THREE.ShaderMaterial).filter((m) => m.isShaderMaterial)
  const card = (key: string): THREE.ShaderMaterial => mats().find((m) => m.customProgramCacheKey().startsWith(key))!

  beforeEach(() => {
    vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture() as THREE.Texture<HTMLImageElement>)
    scene = new THREE.Scene()
    new Plumes(scene)
    new EarthDebris(scene)
  })
  afterEach(() => {
    setPlumes(null)
    vi.restoreAllMocks()
  })

  it('are both found, and get their own program and the uniforms the game already moves', () => {
    const others = mats().filter((m) => !(m.customProgramCacheKey() in CARDS))
    const were = others.map((m) => m.fragmentShader)
    const { found } = clearSight(scene)
    expect(found.sort()).toEqual(Object.keys(CARDS).sort())
    for (const key of Object.keys(CARDS)) {
      const m = card(key)
      expect(m.customProgramCacheKey()).toBe(`${key}|sight`)
      // one main, which calls the old one; the hero's place is the game's own, not a copy
      for (const src of [m.vertexShader, m.fragmentShader]) {
        expect(src.match(/void\s+main\s*\(/g)).toHaveLength(1)
        expect(src.match(/void\s+ebCardMain\s*\(/g)).toHaveLength(1)
        expect(src.split('{')).toHaveLength(src.split('}').length)
      }
      expect(m.uniforms.uSeeB).toBe(SEE.b)
      expect(m.uniforms.uSeeOn).toBe(SEE.on)
    }
    // a premultiplied colour goes down as a whole, the dust's only by its share
    expect(card('eb-plume').fragmentShader).toContain('gl_FragColor *= ebStays()')
    expect(card('eb-earth-dust').fragmentShader).toContain('gl_FragColor.a *= ebStays()')
    expect(card('eb-plume').blending).toBe(THREE.CustomBlending)
    expect(card('eb-earth-dust').blending).toBe(THREE.NormalBlending)
    expect(others.map((m) => m.fragmentShader)).toEqual(were)
  })

  it('are as they were once the plugin is gone', () => {
    const was = mats().map((m) => [m.vertexShader, m.fragmentShader, m.customProgramCacheKey(), Object.keys(m.uniforms).join()])
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const away = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
    expect(warn).not.toHaveBeenCalled()
    expect(mats().map((m) => m.fragmentShader)).not.toEqual(was.map((w) => w[1]))
    away()
    expect(mats().map((m) => [m.vertexShader, m.fragmentShader, m.customProgramCacheKey(), Object.keys(m.uniforms).join()])).toEqual(was)
  })

  it('stay alone when a shader is not what it was, and the console says so', () => {
    expect(makeWay(new THREE.ShaderMaterial({ vertexShader: 'x', fragmentShader: 'y' }), true)).toBeNull()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    plugin.mount!({ scene: new THREE.Scene() } as unknown as FeatureContext)
    expect(warn).toHaveBeenCalledTimes(Object.keys(CARDS).length)
  })

  it('costs nothing in a frame', () => {
    expect(plugin.update).toBeUndefined()
  })
})
