// The marked ground of a siege's elemental fighters and champions (src/features/siege-told-ground): that the shader reads what
// `BossGroundFx` writes, that it is there before anything is compiled, that the marks themselves are untouched, that everything
// is given back.
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BossGroundFx, GROUND_FX } from '../src/bases/city-expansion/faction-siege-bosses/bossGroundFx.ts'
import { dress, sheetOf, undressAll } from '../src/features/siege-told-ground/dress.ts'
import plugin from '../src/features/siege-told-ground/register.ts'
import { FRAG, TOLD, VERT } from '../src/features/siege-told-ground/shader.ts'

const made: { dispose(): void }[] = []
const fx = (el: 'tide' | 'stone' | 'flame' | 'gale' = 'stone'): BossGroundFx => {
  const f = new BossGroundFx(el, (x, z) => x * 0.1 + z * 0.02, 'low')
  made.push(f)
  return f
}
const undo: (() => void)[] = []
afterEach(() => {
  for (const f of undo.splice(0).reverse()) f()
  undressAll()
  for (const o of made.splice(0)) o.dispose()
})
const zone = { shape: 'disc', x: 3, z: -40, yaw: 0, inner: 0, outer: 2, half: 0, delay: 0 } as const
const names = (glsl: string, kind: string): string[] =>
  [...glsl.matchAll(new RegExp(`${kind}\\s+\\w+\\s+([^;]+);`, 'g'))].flatMap((m) => m[1].split(',').map((s) => s.trim()))

describe('siege told ground', () => {
  it('reads what the marks write: every attribute and uniform is there', () => {
    const f = fx()
    dress(f.root)
    const s = sheetOf(f.root)!
    for (const a of names(VERT, 'attribute')) expect(s.geometry.getAttribute(a), a).toBeTruthy()
    for (const u of names(FRAG, 'uniform')) expect(s.material.uniforms[u], u).toBeTruthy()
    for (const u of ['fogColor', 'fogNear', 'fogFar', 'fogDensity']) expect(s.material.uniforms[u], u).toBeTruthy()
    expect(names(FRAG, 'varying').sort()).toEqual(names(VERT, 'varying').sort())
    expect(TOLD.cancel).toBe(GROUND_FX.cancel)
    // (a scar has to outlive the line that told of it)
    expect(TOLD.line).toBeLessThan(GROUND_FX.scar)
  })

  it('has a look for each of the four, and the clock and colour stay the marks’ own', () => {
    const kinds = (['tide', 'stone', 'flame', 'gale'] as const).map((el) => {
      const f = fx(el)
      const own = { ...sheetOf(f.root)!.material.uniforms }
      dress(f.root)
      const now = sheetOf(f.root)!.material.uniforms
      for (const k of Object.keys(own)) expect(now[k], k).toBe(own[k])
      f.update(0.25)
      expect(now.uTime.value).toBeCloseTo(0.25)
      return now.uKind.value
    })
    expect(kinds).toEqual([0, 1, 2, 3])
    for (const limit of ['0.5', '1.5', '2.5']) expect(FRAG).toContain(`uKind < ${limit}`)
  })

  it('dresses every fighter’s and champion’s marks as they are made: nothing can be compiled before', () => {
    undo.push(plugin.mount!({} as never) as () => void)
    const m = sheetOf(fx().root)!.material
    expect([m.vertexShader, m.fragmentShader, m.customProgramCacheKey()]).toEqual([VERT, FRAG, 'eb-siege-told-ground'])
  })

  it('leaves the zones as they were: where, how wide and when', () => {
    const [a, b] = [fx(), fx()]
    dress(b.root)
    for (const f of [a, b]) {
      f.update(0.1)
      f.warn([zone, { ...zone, shape: 'lane', half: 0.7, outer: 9 }, { ...zone, shape: 'cone', half: 0.6, outer: 6 }], 1.3)
      f.update(0.2)
    }
    for (const k of ['position', 'aAt', 'aZone', 'aWhen']) {
      expect(sheetOf(b.root)!.geometry.getAttribute(k).array).toEqual(sheetOf(a.root)!.geometry.getAttribute(k).array)
    }
  })

  it('gives everything back', () => {
    const plain = sheetOf(fx().root)!.material
    const off = plugin.mount!({} as never) as () => void
    const m = sheetOf(fx().root)!.material
    expect(m.fragmentShader).toBe(FRAG)
    off()
    expect([m.vertexShader, m.fragmentShader, m.fog, m.customProgramCacheKey()]).toEqual([plain.vertexShader, plain.fragmentShader, plain.fog, plain.customProgramCacheKey()])
    expect(Object.keys(m.uniforms)).toEqual(Object.keys(plain.uniforms))
    expect(sheetOf(fx().root)!.material.fragmentShader).toBe(plain.fragmentShader)
  })

  it('leaves marks it does not know alone, and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const root = new THREE.Group()
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()))
    dress(root)
    dress(root)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
