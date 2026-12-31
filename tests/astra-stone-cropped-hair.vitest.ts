// Stone's cropped hair (src/features/astra-stone-cropped-hair): that both Stone exports still lie on the band of the sheet the
// layer reads and nothing else does, that the layer goes into three.js' shader beside the other hair layers without taking
// their places or the cut-out, that only a crop's material is given it, once, and that it follows the quality setting.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CaptainLod, COAT } from '../src/game/captain.ts'
import plugin, { KEY, headOf, level, prepare } from '../src/features/astra-stone-cropped-hair/register.ts'
import { CROP, PLACES, SHEEN, STUBBLE, VERTEX_AT, cropHead, shadeCrop, type CropUniforms } from '../src/features/astra-stone-cropped-hair/shading.ts'
import { SHEET, shadeHair } from '../src/features/hero-hair-strands/shading.ts'
import { strands } from '../src/features/astra-face-realism/shaders.ts'

const STONE = ['stone', 'earth'] as const
const OUTFITS = ['stone_battlegear', 'stone_samurai', 'earth_battlegear', 'earth_samurai'] as const
const LONGER = ['fire', 'water', 'air', 'fire_samurai', 'air_samurai', 'water_battlegear'] as const

/** One accessor of a mesh in an exported fighter, as floats. */
function read(file: string, mesh: string, attr: 'TEXCOORD_0' | 'POSITION'): Float32Array {
  const d = readFileSync(`public/models/forge/fighters/${file}.glb`)
  const n = d.readUInt32LE(12)
  const j = JSON.parse(d.toString('utf8', 20, 20 + n))
  const p = j.meshes.find((m: { name: string }) => m.name === mesh).primitives[0]
  const a = j.accessors[p.attributes[attr]]
  const v = j.bufferViews[a.bufferView]
  expect(a.componentType, `${attr} as floats`).toBe(5126)
  const k = attr === 'POSITION' ? 3 : 2
  const at = 28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const out = new Float32Array(a.count * k)
  for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = d.readFloatLE(at + i * (v.byteStride ?? k * 4) + c * 4)
  return out
}
const rows = (file: string, mesh: string): Float32Array => read(file, mesh, 'TEXCOORD_0').filter((_, i) => i % 2 === 1)
/** These meshes of one fighter as one geometry: the game joins every part of one material so (captain.ts `levelBody`). */
function geometry(file: string, ...meshes: string[]): THREE.BufferGeometry {
  const join = (attr: 'POSITION' | 'TEXCOORD_0') => {
    const parts = meshes.map((m) => read(file, m, attr))
    const all = new Float32Array(parts.reduce((n, a) => n + a.length, 0))
    let at = 0
    for (const a of parts) {
      all.set(a, at)
      at += a.length
    }
    return all
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(join('POSITION'), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(join('TEXCOORD_0'), 2))
  return g
}
const vOf = (g: THREE.BufferGeometry) => (g.getAttribute('uv').array as Float32Array).filter((_, i) => i % 2 === 1)
const physical = () => ({ fragmentShader: THREE.ShaderLib.physical.fragmentShader, vertexShader: THREE.ShaderLib.physical.vertexShader, uniforms: {} as Record<string, THREE.IUniform> })
const uniforms = (): CropUniforms => ({ on: { value: 1 }, look: { value: { x: 1, y: 1 } }, head: { value: { x: 0, y: 1.68, z: -0.03, w: 0.1 } }, crown: { value: { x: 0, y: 0.8, z: -0.6 } } })
const count = (s: string, part: string) => s.split(part).length - 1

afterEach(() => {
  level.quality = 'auto'
  level.cityLow = false
  COAT.strength.value = 1
})

describe("Stone's cropped hair", () => {
  it('finds the crop on both Stone exports, and in every outfit of theirs, inside its band of the sheet', () => {
    for (const el of [...STONE, ...OUTFITS]) {
      const v = rows(el, 'Hair')
      expect(Math.min(...v), el).toBeGreaterThanOrEqual(CROP.from)
      expect(Math.max(...v), el).toBeLessThan(CROP.to)
      // (the band is hero-hair-strands' cropped row: neither layer reaches into the other's)
      expect(Math.min(...v), el).toBeGreaterThanOrEqual(SHEET.short - 0.001)
    }
    expect(CROP.from).toBeGreaterThan(SHEET.long)
    expect(CROP.to).toBeLessThanOrEqual(SHEET.end)
  })

  it('leaves brows, lashes and every longer hairstyle outside the band', () => {
    for (const el of [...STONE, ...LONGER]) for (const m of ['Brows', 'Lashes']) expect(Math.min(...rows(el, m)), `${el} ${m}`).toBeGreaterThan(CROP.to)
    for (const el of LONGER) expect(Math.max(...rows(el, 'Hair')), el).toBeLessThan(CROP.from)
  })

  it('reads the head and its crown from the crop itself: up and a little back, in the middle', () => {
    for (const el of STONE) {
      const h = cropHead(read(el, 'Hair', 'POSITION'), rows(el, 'Hair'))
      expect(h, el).not.toBeNull()
      const [x, y, z, r] = h!.head
      expect(Math.abs(x), `${el} middle`).toBeLessThan(0.005)
      expect(y, `${el} head height`).toBeGreaterThan(1.55)
      expect(y).toBeLessThan(1.8)
      expect(r, `${el} radius`).toBeGreaterThan(0.07)
      expect(r).toBeLessThan(0.13)
      const [cx, cy, cz] = h!.crown
      expect(Math.abs(cx)).toBeLessThan(0.02)
      expect(cy, `${el} crown up`).toBeGreaterThan(0.6)
      expect(cz, `${el} crown back`).toBeLessThan(0)
      expect(Math.abs(cx * cx + cy * cy + cz * cz - 1)).toBeLessThan(1e-6)
    }
    for (const el of LONGER) expect(cropHead(read(el, 'Hair', 'POSITION'), rows(el, 'Hair')), el).toBeNull()
    // as the game has it: hair, brows and lashes in one geometry. The crop is still found, and the same head
    for (const el of STONE) {
      const g = geometry(el, 'Hair', 'Brows', 'Lashes')
      const joined = cropHead(g.getAttribute('position').array, vOf(g))
      expect(joined, `${el} joined`).toEqual(cropHead(read(el, 'Hair', 'POSITION'), rows(el, 'Hair')))
    }
    for (const el of LONGER) {
      const g = geometry(el, 'Hair', 'Brows', 'Lashes')
      expect(cropHead(g.getAttribute('position').array, vOf(g)), `${el} joined`).toBeNull()
    }
    for (const m of ['Brows', 'Lashes']) expect(cropHead(read('stone', m, 'POSITION'), rows('stone', m)), m).toBeNull()
    expect(cropHead([], [])).toBeNull()
  })

  it('goes into the shader of the three.js that is installed, once, and never touches the cut-out', () => {
    const sh = physical()
    const u = uniforms()
    expect(shadeCrop(sh, u)).toBe(true)
    expect(sh.uniforms.uCropOn).toBe(u.on)
    expect(sh.uniforms.uCropHead).toBe(u.head)
    expect(sh.uniforms.uCropCrown).toBe(u.crown)
    expect(shadeCrop(sh, u), 'a second time changes nothing').toBe(false)
    const f = sh.fragmentShader, v = sh.vertexShader
    // three's own lines are all still there, once each
    for (const [at] of PLACES) expect(count(f, at), at).toBe(1)
    expect(count(v, VERTEX_AT)).toBe(1)
    // the flow is read where the skinned normal and its matrix already are, and the band after the lights, inside the sun's #if
    expect(v.indexOf('vCropFlow =')).toBeGreaterThan(v.indexOf(VERTEX_AT))
    expect(v.indexOf('vCropFlow =')).toBeLessThan(v.indexOf('#include <begin_vertex>'))
    expect(f.indexOf('ebcrBand')).toBeGreaterThan(f.indexOf('#include <lights_fragment_end>'))
    expect(f.indexOf('ebcrBand')).toBeGreaterThan(f.indexOf('#if NUM_DIR_LIGHTS > 0', f.indexOf('#include <lights_fragment_end>')))
    // the roughness is changed before three reads it, the specular after it is made
    expect(f.indexOf('roughnessFactor = mix(roughnessFactor')).toBeLessThan(f.indexOf('#include <lights_physical_fragment>'))
    expect(f.indexOf('material.specularColor *=')).toBeGreaterThan(f.indexOf('#include <lights_physical_fragment>'))
    // derivatives before the branch, where they are defined
    expect(f.indexOf('dFdx(vCropRest)')).toBeLessThan(f.indexOf('if (ebcrOn > 0.0)'))
    // the cut-out stays the sheet's: no alpha written, nothing discarded
    expect(f).not.toMatch(/diffuseColor\.a\s*[-+*/]?=|discard/)
    expect(f + v).not.toMatch(/undefined|NaN/)
  })

  it('leaves a shader alone that has not all it needs', () => {
    const sh = { ...physical(), fragmentShader: '#include <map_fragment>' }
    expect(shadeCrop(sh, uniforms())).toBe(false)
    expect(sh.fragmentShader).toBe('#include <map_fragment>')
    const bare = { ...physical(), vertexShader: 'void main() {}' }
    expect(shadeCrop(bare, uniforms())).toBe(false)
  })

  it('lives beside the other hair layers, whichever comes first, and leaves theirs whole', () => {
    // the game's order: astra-face-realism's sheen, this, then hero-hair-strands
    const light = '#include <lights_physical_fragment>'
    const game = physical()
    game.fragmentShader = game.fragmentShader.replace(light, 'if (uFaceDetail > 0.0) ' + strands + '\n' + light)
    expect(shadeCrop(game, uniforms())).toBe(true)
    expect(shadeHair(game, { value: 1 })).toBe(true)
    const f = game.fragmentShader
    expect(f.indexOf('roughnessFactor = mix(roughnessFactor')).toBeGreaterThan(f.indexOf('float fibres = sin(phase)'))
    expect(f).toContain('float outer = pow')
    expect(f).toContain('ebcrBand')
    expect(count(f, 'uniform float uHairOn;')).toBe(1)
    // and the other way round
    const back = physical()
    expect(shadeHair(back, { value: 1 })).toBe(true)
    expect(shadeCrop(back, uniforms())).toBe(true)
    expect(back.fragmentShader).toContain('float outer = pow')
    expect(back.fragmentShader).toContain('ebcrBand')
    // each read their own band of the sheet, which do not meet
    expect(back.fragmentShader).toContain(`step(${CROP.from.toFixed(4)}, vMapUv.y)`)
    expect(back.fragmentShader).toContain(`step(${CROP.to.toFixed(4)}, vMapUv.y)`)
  })

  it('fades each size of detail out by the time a pixel is wider than it, and keeps it close up', () => {
    const kept = (px: number, size: number) => {
      const t = Math.min(1, Math.max(0, (px / size - STUBBLE.fade[0]) / (STUBBLE.fade[1] - STUBBLE.fade[0])))
      return 1 - t * t * (3 - 2 * t)
    }
    // a pixel on the scalp, mm: the wardrobe close up, a portrait at a metre, a match at eight metres (phone, 390 px high)
    const pixel = (far: number, fov = 50, rows = 390) => (far * 2 * Math.tan((fov * Math.PI) / 360) / rows) * 1000
    expect(kept(pixel(0.35, 26, 844), STUBBLE.follicle), 'single units close up').toBeGreaterThan(0.9)
    expect(kept(pixel(1, 26, 420), STUBBLE.cluster), 'clusters in a portrait').toBeGreaterThan(0.9)
    for (const size of [STUBBLE.follicle, STUBBLE.fine, STUBBLE.cluster, STUBBLE.broad]) expect(kept(pixel(8), size), `${size} mm at match distance`).toBe(0)
    // and the shader fades exactly so
    const f = physical()
    shadeCrop(f, uniforms())
    for (const size of [STUBBLE.follicle, STUBBLE.fine, STUBBLE.cluster, STUBBLE.broad]) expect(f.fragmentShader).toContain(`ebcrPx * ${(1 / size).toFixed(4)}`)
    expect(SHEEN.power).toBeLessThan(30) // a broad band, not a spot
  })

  it('gives the layer to a crop and nothing else, once, and lets go of the figures again', () => {
    const own = CaptainLod.prototype.parts
    const made = (name: string, cut = 0.38) => new THREE.MeshStandardMaterial({ name, alphaTest: cut, map: new THREE.Texture() })
    // Stone's hair, brows and lashes are one geometry of one material, as the game joins them; Flame's the same with longer
    // hair; skin and an uncut hair are never it
    const stone = made('hair'), fire = made('hair'), skin = made('skin'), solid = made('hair', 0)
    const list: [THREE.Material, THREE.BufferGeometry][] = [
      [stone, geometry('stone', 'Hair', 'Brows', 'Lashes')], [fire, geometry('fire', 'Hair', 'Brows', 'Lashes')],
      [skin, geometry('stone', 'Hair')], [solid, geometry('stone', 'Hair')],
    ]
    const lod = Object.create(CaptainLod.prototype) as CaptainLod
    CaptainLod.prototype.parts = () => list.map(([material, geo]) => ({ mesh: new THREE.SkinnedMesh(geo, material), geo })) as unknown as ReturnType<CaptainLod['parts']>
    const under = CaptainLod.prototype.parts
    const off = plugin.mount!({} as never) as () => void
    lod.parts()
    lod.parts()
    expect([stone, fire, skin, solid].map((m) => count(m.customProgramCacheKey(), KEY))).toEqual([1, 0, 0, 0])
    const sh = physical()
    stone.onBeforeCompile(sh as never, null as never)
    expect(sh.uniforms.uCropOn.value, 'on in full').toBe(1)
    const head = sh.uniforms.uCropHead.value as THREE.Vector4
    expect(head.w).toBeGreaterThan(0.07)
    expect((sh.uniforms.uCropCrown.value as THREE.Vector3).y).toBeGreaterThan(0.6)
    expect(prepare(lod.parts()), 'nothing twice').toBe(0)
    off()
    expect(sh.uniforms.uCropOn.value, 'off once the feature is gone').toBe(0)
    expect(CaptainLod.prototype.parts).toBe(under)
    CaptainLod.prototype.parts = own
  })

  it('reads a model once, and a geometry without the sheet is no crop', () => {
    const g = geometry('earth', 'Hair')
    expect(headOf(g)).toBe(headOf(g))
    expect(headOf(new THREE.BufferGeometry())).toBeNull()
  })

  it('follows the quality: all of it on High, no single units on Medium, nothing on Low or in a Low city', () => {
    level.mounted = true
    level.quality = 'high'
    expect(level.value).toBe(1)
    level.quality = 'medium'
    COAT.strength.value = COAT.tier.medium
    expect(level.value).toBe(0.5)
    level.quality = 'auto'
    COAT.strength.value = COAT.tier.low
    expect(level.value, 'Auto at Low').toBe(0)
    COAT.strength.value = COAT.tier.high
    expect(level.value).toBe(1)
    level.quality = 'low'
    expect(level.value).toBe(0)
    level.quality = 'high'
    level.cityLow = true
    expect(level.value).toBe(0)
    level.mounted = false
    level.cityLow = false
    expect(level.value).toBe(0)
  })

  it('is a plugin that does nothing a frame', () => {
    expect(plugin.id).toBe('astra-stone-cropped-hair')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(plugin.update).toBeUndefined()
    const text = ['register.ts', 'shading.ts', 'lab/lab.ts', 'lab/sheet.cjs', 'README.md'].map((f) => readFileSync(`src/features/astra-stone-cropped-hair/${f}`, 'utf8')).join('\n')
    expect(text).not.toMatch(/Math\.random|Math\.hypot/)
  })
})
