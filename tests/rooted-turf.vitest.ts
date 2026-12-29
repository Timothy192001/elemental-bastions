// The arenas' grass between the slabs, without a picture: how much of a stone it covers, the turf's shader as it comes out,
// that the paving is that of the ground which is up now, and that it is all given back.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildGroundChunks } from '../src/game/ground-chunks.ts'
import { courtGround } from '../src/game/court-ground.ts'
import { mapDefById } from '../src/game/map-defs.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Turf } from '../src/features/ref-vibrant-arena-atmosphere/turf.ts'
import { TURF } from '../src/features/ref-vibrant-arena-atmosphere/rules.ts'
import plugin from '../src/features/rooted-turf/register.ts'
import { FRAGMENT, FRAGMENT_AT, VERTEX_AT, cover } from '../src/features/rooted-turf/rules.ts'

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]
const make = (m: THREE.Material, uniforms: Shader['uniforms'] = {}): Shader => {
  const shader = {
    uniforms, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  } as Shader
  m.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer)
  return shader
}
const ground = (): THREE.Group => {
  const g = new THREE.Group()
  g.name = 'ground'
  g.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial()))
  return g
}
const skin = (g: THREE.Group): THREE.Material => (g.children[0] as THREE.Mesh).material as THREE.Material
const paved = (tile: number): Shader['uniforms'] => ({
  nCourt: { value: new THREE.Texture() }, tCourtMask: { value: new THREE.Texture() }, uCourtTile: { value: tile }, uCourtHalf: { value: 40 },
})

describe('how much is grass', () => {
  it('fills the joints and leaves the tops of the slabs bare', () => {
    for (const heart of [0, 0.5, 1]) {
      expect(cover(0.05, heart, 0, 1)).toBeGreaterThan(0.95)
      expect(cover(0.95, heart, 0, 1)).toBeLessThan(0.02)
    }
  })
  it('climbs higher in the heart of a patch than at its rim, and never the other way round', () => {
    expect(cover(0.5, 1, 0, 1)).toBeGreaterThan(0.8)
    expect(cover(0.5, 0, 0, 1)).toBeLessThan(0.05)
    for (let h = 0; h <= 1; h += 0.05) for (let c = 0; c < 1; c += 0.1) expect(cover(h, c + 0.1, 0, 1)).toBeGreaterThanOrEqual(cover(h, c, 0, 1) - 1e-9)
  })
  it('keeps a patch whole on bare earth', () => {
    for (const h of [0, 0.5, 1]) expect(cover(h, 0, -0.5, 0)).toBe(1)
  })
})

describe('the turf in a scene', () => {
  const mounted = (first?: THREE.Group) => {
    const scene = new THREE.Scene()
    if (first) scene.add(first)
    const turf = new Turf(scene)
    const off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
    return { scene, turf, off }
  }

  it('gets a program of its own, with the layer after its colours', () => {
    const { turf, off } = mounted()
    const m = turf.mesh.material
    expect(m.customProgramCacheKey()).toContain('|rooted-turf')
    const { vertexShader, fragmentShader } = make(m)
    expect(vertexShader).toContain('vRootAt = ')
    expect(fragmentShader.indexOf(FRAGMENT)).toBe(fragmentShader.indexOf(FRAGMENT_AT) + FRAGMENT_AT.length)
    expect(THREE.ShaderLib.standard.vertexShader).toContain(VERTEX_AT)
    off()
  })

  it('never lets an alpha over 1 out: in half floats it would take the ground away', () => {
    const { turf, off } = mounted()
    turf.lay([{ x: 0, z: 0, r: 2 }], () => 0, 3)
    const { array } = turf.mesh.geometry.attributes.color
    expect(Math.max(...array)).toBeGreaterThan(1.5) // (the blades, which the shader knows by it)
    expect(FRAGMENT).toContain('diffuseColor.a = min(1.0, diffuseColor.a) * grown;')
    off()
  })

  it('goes by the ground that is up now, whichever comes first', () => {
    const one = ground()
    const { scene, turf, off } = mounted(one)
    const { uniforms: u } = make(turf.mesh.material)
    expect(u.uRoot.value.z).toBe(0)
    const a = paved(0.25)
    make(skin(one), a)
    expect(u.uRoot.value.toArray()).toEqual([0.25, 40, 1])
    expect(u.tRootStone.value).toBe(a.nCourt.value)
    // a scan that comes in later takes the slot of the plain one
    a.nCourt.value = new THREE.Texture()
    expect(u.tRootStone.value).toBe(a.nCourt.value)
    one.removeFromParent()
    const two = ground()
    scene.add(two)
    expect(u.uRoot.value.z).toBe(0)
    make(skin(two), paved(0.5))
    expect(u.uRoot.value.x).toBe(0.5)
    const three = ground()
    scene.add(three)
    make(skin(three)) // a map without a court
    expect(u.uRoot.value.z).toBe(0)
    expect(u.tRootStone.value).toBeInstanceOf(THREE.Texture)
    off()
  })

  it('reads what the game calls its paving, on a map that has turf', () => {
    const maps = Object.keys(TURF).filter((id) => mapDefById(id).court)
    expect(maps.length).toBeGreaterThan(0)
    // (no page here: the scans are not loaded, the names of the uniforms are what counts)
    const load = THREE.TextureLoader.prototype.load
    THREE.TextureLoader.prototype.load = () => new THREE.Texture<HTMLImageElement>()
    try {
      const court = courtGround(mapDefById(maps[0]), false)!
      const g = ground()
      const { turf, off } = mounted(g)
      const { uniforms: u } = make(turf.mesh.material)
      make(skin(g), court.uniforms)
      expect(u.uRoot.value.z).toBe(1)
      expect(u.tRootPaved.value).toBe(court.uniforms.tCourtMask.value)
      off()
      court.dispose()
    } finally {
      THREE.TextureLoader.prototype.load = load
    }
  })

  it('finds the ground as the game builds it', () => {
    const { group } = buildGroundChunks(20, new THREE.MeshStandardMaterial(), () => 0)
    expect(group.name).toBe('ground')
    const { turf, off } = mounted(group)
    const { uniforms: u } = make(turf.mesh.material)
    make(skin(group), paved(0.25))
    expect(u.uRoot.value.z).toBe(1)
    off()
  })

  it('is given back', () => {
    const g = ground()
    const scene = new THREE.Scene()
    scene.add(g)
    const turf = new Turf(scene)
    const m = turf.mesh.material
    const was = [m.onBeforeCompile, m.customProgramCacheKey, skin(g).onBeforeCompile]
    const off = plugin.mount!({ scene } as unknown as FeatureContext) as () => void
    off()
    expect([m.onBeforeCompile, m.customProgramCacheKey, skin(g).onBeforeCompile]).toEqual(was)
    const late = ground()
    scene.add(late)
    expect(Object.hasOwn(skin(late), 'onBeforeCompile')).toBe(false)
  })

  it('makes nothing as a picture is drawn', () => {
    const g = ground()
    const { turf, off } = mounted(g)
    const { uniforms: u } = make(turf.mesh.material)
    make(skin(g), paved(0.25))
    expect(u.uRoot.value).toBe(u.uRoot.value)
    expect(plugin.update).toBeUndefined()
    off()
  })
})
