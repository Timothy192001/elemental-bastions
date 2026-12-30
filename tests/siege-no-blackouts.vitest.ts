// The guard against black screens (src/features/siege-no-blackouts): that it is in the pipelines the game makes, ahead of
// every pass that spreads a pixel over others, and that its question finds the numbers that are none.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { PostFX } from '../src/game/post.ts'
import { HeatHazeShader } from '../src/game/surfaces.ts'
import plugin from '../src/features/siege-no-blackouts/register.ts'
import { LAST, guarded } from '../src/features/siege-no-blackouts/rules.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

function pipeline(tier: 'medium' | 'high') {
  vi.stubGlobal('Image', class { src = ''; onload = null })
  const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(64, 32), getSize: (v: THREE.Vector2) => v.set(64, 32), getPixelRatio: () => 1 }
  const post = new PostFX(renderer as unknown as THREE.WebGLRenderer, new THREE.Scene(), new THREE.PerspectiveCamera())
  post.setTier(tier)
  const passes = (post as unknown as { composer: { passes: ShaderPass[] } }).composer.passes
  return { names: post.passNames(), passes }
}

describe('siege-no-blackouts', () => {
  it.each(['medium', 'high'] as const)('is in the pipeline of %s, made before any feature is mounted', (tier) => {
    const { names, passes } = pipeline(tier)
    const at = names.indexOf('heatHaze')
    expect(passes[at].material.fragmentShader).toContain('if (enbBroken(gl_FragColor))')
    // nothing but the scene and its contact shadows comes before it
    expect(names.slice(0, at)).toEqual(tier === 'high' ? ['scene', 'gtao'] : ['scene'])
    expect(names.indexOf('sunShafts')).toBeGreaterThan(at)
    expect(names.indexOf('bloom')).toBeGreaterThan(at)
  })

  it('goes away with its feature and comes back once, not twice', () => {
    const on = HeatHazeShader.fragmentShader
    const off = plugin.mount!({} as never) as () => void
    expect(HeatHazeShader.fragmentShader).toBe(on)
    off()
    expect(HeatHazeShader.fragmentShader).not.toContain('enbBroken')
    plugin.mount!({} as never)
    expect(HeatHazeShader.fragmentShader).toBe(on)
    expect(guarded(on)).toBe(on)
  })

  it('leaves the shimmer itself as it was, and a pass it does not know alone', () => {
    const on = HeatHazeShader.fragmentShader
    const plain = on.replace(/\n\s*bool enbBroken[\s\S]*?\n {4}\}\n/, '').replace(/\n\s*if \(enbBroken\(gl_FragColor\)\)[\s\S]*?\n {6}\}/, '')
    expect(plain).not.toContain('enb')
    expect(plain.split(LAST).length).toBe(2)
    expect(guarded('void main() { gl_FragColor = vec4(1.0); }')).toBe('void main() { gl_FragColor = vec4(1.0); }')
  })

  it('asks a question that only numbers that are none, or without end, answer with yes', () => {
    // the shader's own mask, on the same 32 bits
    const mask = Number(/floatBitsToUint\(c\) & uvec4\((0x[0-9a-f]+)u\)/.exec(HeatHazeShader.fragmentShader)![1])
    const f = new Float32Array(1)
    const u = new Uint32Array(f.buffer)
    const broken = (v: number) => {
      f[0] = v
      return ((u[0] & mask) >>> 0) === mask
    }
    for (const v of [NaN, Infinity, -Infinity]) expect(broken(v)).toBe(true)
    // (65504 is the brightest a pixel of the picture can hold)
    for (const v of [0, -0, 1, -1, 1e-40, 0.18, 65504, -65504, 3.4e38]) expect(broken(v)).toBe(false)
  })
})
