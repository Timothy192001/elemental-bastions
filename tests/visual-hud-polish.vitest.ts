// Shadows that sit on the ground, paths that belong to it, and a cool-down that can be read: the parts of that pass that
// need the real modules together. The rules have node tests of their own (sun-shadow, grounding, base-sun-grounding).
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import { BaseWalker } from '../src/bases/walker/index.ts'
import grounding from '../src/features/base-sun-grounding/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import '../src/game/contact-shadow.ts'
import { ringSteps } from '../src/game/ring-steps.ts'

const text = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

describe('sun shadows', () => {
  it('are read with the faded edge and the grazing offset by every material, from the start', () => {
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('ebEdge')
    expect(THREE.ShaderChunk.shadowmap_vertex).toContain('ebFace')
    // (three.js writes a loop's index into `[ i ]` only: the new lines must keep that form)
    expect(THREE.ShaderChunk.shadowmap_vertex).toContain('directionalShadowMatrix[ i ][ 0 ][ 2 ]')
  })

  it('come to a phone base and leave nothing behind', () => {
    const { build } = CityWorld.prototype
    const { setColliders } = BaseWalker.prototype
    const off = grounding.mount!({} as FeatureContext) as () => void
    expect(CityWorld.prototype.build).not.toBe(build)
    off()
    expect(CityWorld.prototype.build).toBe(build)
    expect(BaseWalker.prototype.setColliders).toBe(setColliders)
  })

  it('base-sun-grounding rules', () => new Promise<void>((done, fail) => {
    execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/base-sun-grounding/base-sun-grounding.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done()))
  }), 60_000)
})

describe('the painted ground', () => {
  it('writes trodden earth where the ground shader reads it, and is never see-through for it', () => {
    expect(text('src/game/world.ts')).toContain('255 - Math.round(soil * PAINT_SOIL)')
    const shader = text('src/game/nature.ts')
    expect(shader.indexOf('float gSoil')).toBeGreaterThan(0)
    expect(shader.indexOf('diffuseColor.a = 1.0;')).toBeGreaterThan(shader.indexOf('float gSoil'))
  })
})

describe('the move buttons', () => {
  it('step their ring at most eight times a second, and smoothly on a short cool-down', () => {
    for (const s of [0, 0.5, 1.2, 3, 7.5, 12, 40]) {
      const n = ringSteps(s)
      expect(Number.isInteger(n) && n >= 10 && n <= 60).toBe(true)
      if (s >= 1.25) expect(n / s).toBeLessThanOrEqual(8.5)
    }
  })

  it('take a thumb a little off them without reaching into the next (they stand 6 px apart)', () => {
    const rule = /#ebe-touch button::before\{[^}]*inset:-(\d+)px/
    const huds = readdirSync(new URL('../src/game', import.meta.url)).filter((f) => f.endsWith('-hud.ts')).map((f) => rule.exec(text(`src/game/${f}`))?.[1]).filter(Boolean)
    expect(huds).toHaveLength(1)
    const halo = Number(huds[0])
    expect(halo).toBeGreaterThan(0)
    expect(halo * 2).toBeLessThanOrEqual(6)
  })
})
