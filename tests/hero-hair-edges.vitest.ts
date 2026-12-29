// Stone's cropped hair gets its stubble once, over the patches that are there already, and gives it back; only hair with
// open tips (Flame's) gets the blended ends. Read from the real exports, and from three.js's own shader.
import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, Color, Material, MeshPhysicalMaterial, MeshStandardMaterial, Bone, ShaderLib, Skeleton, SkinnedMesh, Texture } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CaptainLod } from '../src/game/captain.ts'
import { addMoonRimTo } from '../src/bases/city-expansion/night-lighting-plus/moonRim.ts'
import plugin from '../src/features/hero-hair-edges/register.ts'
import { NEAR, hasTips, isCropped } from '../src/features/hero-hair-edges/fringe.ts'
import { HairEdges, isHair, type Head } from '../src/features/hero-hair-edges/hair.ts'
import { EDGES, ROWS, cropHair, thinEnds } from '../src/features/hero-hair-edges/shader.ts'

/** The uvs of one mesh of an exported fighter, and what its material says about cutting out. */
function exported(file: string, name: string): { g: BufferGeometry; cut: number } {
  const b = readFileSync(`public/models/forge/fighters/${file}.glb`)
  const n = b.readUInt32LE(12)
  const j = JSON.parse(b.subarray(20, 20 + n).toString())
  const p = j.meshes.find((m: { name: string }) => m.name === name).primitives[0]
  const a = j.accessors[p.attributes.TEXCOORD_0]
  const v = j.bufferViews[a.bufferView]
  const at = 28 + n + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const uv = new Float32Array(a.count * 2)
  for (let i = 0; i < a.count; i++) for (const k of [0, 1]) uv[i * 2 + k] = b.readFloatLE(at + i * (v.byteStride ?? 8) + k * 4)
  const g = new BufferGeometry()
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  return { g, cut: j.materials[p.material].alphaCutoff }
}

const fresh = () => ({ fragmentShader: ShaderLib.physical.fragmentShader, vertexShader: ShaderLib.physical.vertexShader, uniforms: {} })
const count = (s: string, w: string): number => s.split(w).length - 1

function head(g: BufferGeometry, level = 0): { head: Head; mesh: SkinnedMesh; mat: MeshPhysicalMaterial } {
  const mat = new MeshPhysicalMaterial({ map: new Texture(), alphaTest: EDGES.solid })
  mat.name = 'hair'
  const mesh = new SkinnedMesh(g, mat)
  mesh.bind(new Skeleton([new Bone()]))
  return { head: { level, parts: () => [{ mesh }] }, mesh, mat }
}

describe('the shader', () => {
  it('goes into three.js own shader once, before the lights', () => {
    const sh = fresh()
    expect(cropHair(sh)).toBe(true)
    const s = sh.fragmentShader
    expect(count(s, 'vec2 hhePoint(')).toBe(1)
    expect(count(s, '#include <lights_physical_fragment>')).toBe(1)
    // the relief is there when the lights are worked out
    expect(s.indexOf('normal = normalize(normal - hheAcross')).toBeLessThan(s.indexOf('#include <lights_fragment_begin>'))
    expect(count(s, '{')).toBe(count(s, '}'))
    expect(s).not.toMatch(/undefined|NaN/)
  })

  it('leaves a shader alone that has no lights to change', () => {
    const sh = { fragmentShader: 'void main() {}' }
    expect(cropHair(sh)).toBe(false)
    expect(thinEnds(sh)).toBe(false)
    expect(sh.fragmentShader).toBe('void main() {}')
  })

  it('knows the rows of the exported picture: hair above the line, brows and lashes below it', () => {
    for (const el of ['fire', 'air', 'water', 'earth', 'stone']) {
      const { g, cut } = exported(el, 'Hair')
      expect(cut).toBeCloseTo(EDGES.solid)
      const uv = g.attributes.uv
      // (each corner clear of the line, or half a hair card would be shaded as another kind)
      const lines = [ROWS.long, ROWS.tufts, ROWS.stubble]
      let clear = 1
      let most = 0
      for (let i = 0; i < uv.count; i++) {
        most = Math.max(most, uv.getY(i))
        for (const l of lines) clear = Math.min(clear, Math.abs(uv.getY(i) - l))
      }
      expect(most, el).toBeLessThan(ROWS.stubble)
      expect(clear, el).toBeGreaterThan(0.0004)
      for (const part of ['Brows', 'Lashes']) {
        const low = exported(el, part).g.attributes.uv
        for (let i = 0; i < low.count; i++) expect(low.getY(i)).toBeGreaterThan(ROWS.stubble)
      }
    }
  })
})

describe('a head of hair', () => {
  it('only Stone is cropped, in every outfit', () => {
    for (const f of ['earth', 'stone', 'earth_samurai', 'stone_battlegear']) expect(isCropped(exported(f, 'Hair').g), f).toBe(true)
    for (const f of ['fire', 'air', 'water', 'fire_samurai']) expect(isCropped(exported(f, 'Hair').g), f).toBe(false)
  })

  it('that is not cropped keeps its shader as it was', () => {
    for (const f of ['fire', 'air']) {
      const h = head(exported(f, 'Hair').g)
      const s = new HairEdges()
      const { onBeforeCompile, customProgramCacheKey } = h.mat
      s.dress(h.head, h.head.parts())
      expect(s.size).toBe(0)
      expect([h.mat.onBeforeCompile, h.mat.customProgramCacheKey]).toEqual([onBeforeCompile, customProgramCacheKey])
      expect(h.mesh.children).toHaveLength(f === 'fire' ? 1 : 0)
      s.dispose()
    }
  })

  it('is known by its material', () => {
    const m = new MeshStandardMaterial()
    m.name = 'hair'
    expect(isHair(m)).toBe(false) // (no strand picture: another kind of model)
    m.map = new Texture()
    expect(isHair(m)).toBe(true)
    m.name = 'skin'
    expect(isHair(m)).toBe(false)
  })

  it('keeps the patches it had, gets a program of its own, and gives both back', () => {
    const h = head(exported('earth', 'Hair').g)
    const before = vi.fn()
    const old = (h.mat.onBeforeCompile = before)
    const key = (h.mat.customProgramCacheKey = () => 'mine')
    const s = new HairEdges()
    s.dress(h.head, h.head.parts())
    s.dress(h.head, h.head.parts())
    expect(s.size).toBe(1)
    expect(h.mat.customProgramCacheKey()).toBe('mine|hair-crop')
    const sh = fresh()
    h.mat.onBeforeCompile(sh as never, null as never)
    expect(before).toHaveBeenCalledTimes(1)
    expect(count(sh.fragmentShader, 'vec2 hhePoint(')).toBe(1)
    s.dispose()
    expect(h.mat.onBeforeCompile).toBe(old)
    expect(h.mat.customProgramCacheKey).toBe(key)
    expect(s.size).toBe(0)
  })

  it('does not hide the text a material without a key goes by', () => {
    const a = head(exported('earth', 'Hair').g), b = head(exported('earth', 'Hair').g)
    a.mat.onBeforeCompile = (sh) => { sh.fragmentShader += '// one' }
    b.mat.onBeforeCompile = (sh) => { sh.fragmentShader += '// two' }
    const s = new HairEdges()
    for (const h of [a, b]) s.dress(h.head, h.head.parts())
    expect(a.mat.customProgramCacheKey()).not.toBe(b.mat.customProgramCacheKey())
    s.dispose()
    expect(a.mat.customProgramCacheKey).toBe(Material.prototype.customProgramCacheKey)
  })
})

describe('the thin ends', () => {
  it('only Flame has open tips, in every outfit', () => {
    for (const f of ['fire', 'fire_samurai', 'fire_battlegear']) expect(hasTips(exported(f, 'Hair').g), f).toBe(true)
    for (const f of ['air', 'water', 'earth', 'stone', 'air_samurai', 'water_battlegear']) expect(hasTips(exported(f, 'Hair').g), f).toBe(false)
  })

  it('are blended over the same hair: its colour, light and patches, near only, and gone with it', () => {
    const { g } = exported('fire', 'Hair')
    const h = head(g)
    const hung = { self: null as unknown }
    hung.self = hung // (what hangs on a material cannot be copied)
    h.mat.userData = hung
    const s = new HairEdges()
    s.dress(h.head, h.head.parts())
    s.dress(h.head, h.head.parts())
    expect(h.mat.userData).toBe(hung)
    expect(h.mesh.children).toHaveLength(1)
    const fringe = h.mesh.children[0] as SkinnedMesh
    const twin = fringe.material as MeshPhysicalMaterial
    expect([twin.transparent, twin.depthWrite, h.mat.transparent]).toEqual([true, false, false])
    // (not taken for hair by whoever looks for the hair next)
    expect(isHair(twin)).toBe(false)
    h.mat.color.copy(new Color(0.3, 0.2, 0.1))
    expect(twin.color.r).toBeCloseTo(0.3)
    expect(twin.customProgramCacheKey()).toBe(h.mat.customProgramCacheKey() + '|hair-ends')
    const sh = fresh()
    twin.onBeforeCompile(sh as never, null as never)
    // it draws just what the hair leaves out
    expect(count(sh.fragmentShader, `if (diffuseColor.a >= ${EDGES.solid}) discard;`)).toBe(1)
    expect(twin.alphaTest).toBe(EDGES.least)

    // it follows the level of detail and the shape of the hair
    for (const [level, shown] of [[NEAR, true], [NEAR + 1, false], [0, true]] as const) {
      h.head.level = level
      s.level(h.head)
      expect(fringe.visible).toBe(shown)
    }
    s.soft = false
    s.level(h.head)
    expect(fringe.visible).toBe(false)
    const other = new BufferGeometry()
    h.mesh.geometry = other
    fringe.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never)
    expect(fringe.geometry).toBe(other)

    h.mat.dispose()
    expect(h.mesh.children).toHaveLength(0)
  })
})

describe('other features', () => {
  it('may patch everything on a body, or the hair alone, later on: the ends get each patch once', () => {
    const h = head(exported('fire', 'Hair').g)
    const s = new HairEdges()
    s.dress(h.head, h.head.parts())
    const fringe = h.mesh.children[0] as SkinnedMesh
    const twin = fringe.material as MeshPhysicalMaterial
    const draw = (): void => fringe.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never)
    draw()
    // the base's night rim walks over the body and finds both materials
    addMoonRimTo(h.mesh)
    const before = h.mat.onBeforeCompile
    h.mat.onBeforeCompile = (sh, r) => {
      before.call(h.mat, sh, r)
      sh.vertexShader += '// smile'
    }
    h.mat.needsUpdate = true
    const was = twin.version
    draw()
    draw()
    expect(twin.version).toBe(was + 1)
    for (const m of [h.mat, twin]) {
      const sh = fresh()
      m.onBeforeCompile(sh as never, null as never)
      expect(count(sh.fragmentShader, 'uniform vec3 uMoonRim;')).toBe(1)
      expect(count(sh.fragmentShader, 'discard;')).toBe(m === twin ? 1 : 0)
      expect(count(sh.vertexShader, '// smile')).toBe(1)
    }
    expect(twin.customProgramCacheKey()).toBe(h.mat.customProgramCacheKey() + '|hair-ends')
    s.dispose()
  })
})

describe('the plugin', () => {
  it('meets a fighter before the first picture, costs nothing after that, and lets go', () => {
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const h = head(exported('fire', 'Hair').g)
    lod.parts = () => h.head.parts() as never
    lod.set = function (this: CaptainLod, n: number) { this.level = n }
    const [stubParts, stubSet] = [lod.parts, lod.set]
    try {
      const off = plugin.mount!({} as never)!
      const one = Object.create(lod) as CaptainLod
      one.set(0)
      expect(h.mesh.children[0].visible).toBe(true)
      one.set(3)
      expect(h.mesh.children[0].visible).toBe(false)
      const asked = vi.spyOn(h.head, 'parts')
      for (let i = 0; i < 50; i++) one.set(i % 4)
      expect(asked).not.toHaveBeenCalled()
      off()
      expect(h.mesh.children).toHaveLength(0)
      expect(lod.parts).toBe(stubParts)
      expect(lod.set).toBe(stubSet)
    } finally {
      lod.parts = parts
      lod.set = set
    }
  })
})
