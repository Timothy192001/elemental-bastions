// The guard against one lost pixel blackening the page (src/features/no-black-frames): that it is in three.js's own shaders,
// where every material and the glow take it from. What it does on a graphics card: `lab/check.cjs` there.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { LuminosityHighPassShader } from 'three/addons/shaders/LuminosityHighPassShader.js'
import { GUARD, guardGlow, guardLight } from '../src/features/no-black-frames/guard.ts'

const chunk = THREE.ShaderChunk as unknown as Record<string, string>
const plain = { light: chunk.opaque_fragment, glow: LuminosityHighPassShader.fragmentShader }
const count = (s: string, what: string): number => s.split(what).length - 1

describe('no black frames', () => {
  it('finds its place in the three.js that is installed', () => {
    expect(guardLight(plain.light)).not.toBe(plain.light)
    expect(guardGlow(plain.glow)).not.toBe(plain.glow)
  })

  it('writes the colour once, checked, and keeps what stood round it', () => {
    const g = guardLight(plain.light)
    expect(count(g, 'gl_FragColor =')).toBe(1)
    expect(g.indexOf('isnan')).toBeLessThan(g.indexOf('gl_FragColor ='))
    expect(g).toContain('#ifdef OPAQUE')
    expect(g).toContain('diffuseColor.a )')
    // a half float ends at 65,504: past it lies infinity, which spreads the same way
    expect(GUARD.most).toBeLessThan(65504)
  })

  it('leaves alone what it does not know, and is not put in twice', () => {
    expect(guardLight('gl_FragColor = other;')).toBe('gl_FragColor = other;')
    expect(guardGlow('void main() {}')).toBe('void main() {}')
    expect(guardLight(guardLight(plain.light))).toBe(guardLight(plain.light))
    expect(guardGlow(guardGlow(plain.glow))).toBe(guardGlow(plain.glow))
  })

  it('is in every material and in the glow once the feature is loaded', async () => {
    const { default: plugin } = await import('../src/features/no-black-frames/register.ts')
    expect(plugin.id).toBe('no-black-frames')
    expect(chunk.opaque_fragment).toBe(guardLight(plain.light))
    // (three.js fills these in by name when a material is first drawn)
    for (const kind of ['basic', 'lambert', 'standard', 'physical', 'phong', 'toon', 'sprite', 'points'] as const)
      expect(THREE.ShaderLib[kind].fragmentShader, kind).toContain('#include <opaque_fragment>')
    const pass = new UnrealBloomPass(new THREE.Vector2(64, 32), 1, 1, 1)
    expect(pass.materialHighPassFilter.fragmentShader).toBe(guardGlow(plain.glow))
    pass.dispose()
  })
})
