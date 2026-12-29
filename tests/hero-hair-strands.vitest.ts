// The fighters' hair as strands (src/features/hero-hair-strands): that three.js still has the places the layer goes into, that
// the exported heads still lie on the sheet it reads, and that it only ever touches their hair.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CaptainLod } from '../src/game/captain.ts'
import plugin from '../src/features/hero-hair-strands/register.ts'
import { HAIR, SHEET, shadeHair } from '../src/features/hero-hair-strands/shading.ts'

const shader = () => ({ fragmentShader: THREE.ShaderLib.physical.fragmentShader, vertexShader: '', uniforms: {} as Record<string, THREE.IUniform> })

/** The v (0 at the root) every corner of a mesh has on the hair's sheet. */
function rows(file: string, mesh: string): number[] {
  const d = readFileSync(`public/models/forge/fighters/${file}.glb`)
  const n = d.readUInt32LE(12)
  const j = JSON.parse(d.toString('utf8', 20, 20 + n))
  const p = j.meshes.find((m: { name: string }) => m.name === mesh).primitives[0]
  const a = j.accessors[p.attributes.TEXCOORD_0]
  const v = j.bufferViews[a.bufferView]
  const at = 28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  expect(a.componentType, 'uv as floats').toBe(5126)
  return Array.from({ length: a.count }, (_, i) => d.readFloatLE(at + i * (v.byteStride ?? 8) + 4))
}

describe('hair as strands', () => {
  it('goes into the shader of the three.js that is installed, once each', () => {
    const sh = shader()
    const on = { value: 1 }
    expect(shadeHair(sh, on)).toBe(true)
    expect(sh.uniforms.uHairOn).toBe(on)
    // the light bands stand in the loop over the suns, after the shadow and before the light is used
    const f = sh.fragmentShader
    const band = f.indexOf('float outer = pow')
    expect(band).toBeGreaterThan(f.indexOf('getDirectionalLightInfo('))
    expect(band).toBeLessThan(f.indexOf('RE_Direct(', f.indexOf('getDirectionalLightInfo(')))
    expect(f.split('float outer = pow').length).toBe(2)
    expect(f).not.toMatch(/undefined|NaN/)
  })

  it('leaves a shader alone that has not all it needs', () => {
    const sh = { ...shader(), fragmentShader: '#include <map_fragment>' }
    expect(shadeHair(sh, { value: 1 })).toBe(false)
    expect(sh.fragmentShader).toBe('#include <map_fragment>')
  })

  it('knows the sheet every fighter has: hair above, stubble below it, brows and lashes under both', () => {
    for (const el of ['fire', 'air', 'water', 'fire_battlegear', 'air_samurai']) expect(Math.max(...rows(el, 'Hair')), el).toBeLessThanOrEqual(SHEET.short)
    for (const el of ['earth', 'stone']) {
      const r = rows(el, 'Hair')
      expect(Math.min(...r), el).toBeGreaterThanOrEqual(SHEET.short - 0.001)
      expect(Math.max(...r), el).toBeLessThan(SHEET.end)
    }
    for (const el of ['fire', 'air', 'water', 'earth', 'stone']) for (const m of ['Brows', 'Lashes']) expect(Math.min(...rows(el, m)), `${el} ${m}`).toBeGreaterThan(SHEET.end)
    // (the ends thin out inside the short hair, never in the long)
    expect(SHEET.short - HAIR.tip).toBeGreaterThan(SHEET.long)
  })

  it('takes the hair and nothing else, once, and lets go of the figures again', () => {
    const own = CaptainLod.prototype.parts
    const made = (name: string, cut = 0.38) => new THREE.MeshStandardMaterial({ name, alphaTest: cut, map: new THREE.Texture() })
    const mats = [made('hair'), made('skin'), made('hair', 0)]
    const lod = Object.create(CaptainLod.prototype) as CaptainLod
    CaptainLod.prototype.parts = () => mats.map((material) => ({ mesh: new THREE.SkinnedMesh(new THREE.BufferGeometry(), material), geo: new THREE.BufferGeometry() })) as unknown as ReturnType<CaptainLod['parts']>
    const under = CaptainLod.prototype.parts
    const off = plugin.mount!({} as never) as () => void
    lod.parts()
    lod.parts()
    const keys = mats.map((m) => m.customProgramCacheKey().split('|eb-hair-strands').length - 1)
    expect(keys).toEqual([1, 0, 0])
    const sh = shader()
    mats[0].onBeforeCompile(sh as never, null as never)
    off()
    expect(sh.uniforms.uHairOn.value, 'off once the feature is gone').toBe(0)
    expect(CaptainLod.prototype.parts).toBe(under)
    CaptainLod.prototype.parts = own
  })
})
