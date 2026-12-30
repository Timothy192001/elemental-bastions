import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { Stage3 } from '../src/bases/integration/stage3/index.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { detailGround } from '../src/game/nature.ts'
import plugin from '../src/features/siege-bf-terrain-lod/register.ts'
import { axis, plan } from '../src/features/siege-bf-terrain-lod/plan.ts'
import { paint, SOUTH, SPAN } from '../src/features/siege-bf-terrain-lod/soil.ts'
import { TREES } from '../src/features/siege-bf-terrain-lod/rings.ts'

function setup() {
  const scene = new THREE.Scene()
  const ground = new THREE.Group()
  ground.name = 'ground'
  const mat = new THREE.MeshStandardMaterial()
  mat.customProgramCacheKey = () => 'eb-ground-court'
  ground.add(new THREE.Mesh(new THREE.PlaneGeometry(), mat))
  const road = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ polygonOffset: true, transparent: true }))
  road.geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1], 4))
  road.renderOrder = 1
  const world = Object.assign(Object.create(SiegeWorld.prototype), { root: new THREE.Group() })
  world.root.add(road)
  scene.add(ground, world.root)
  const match = { ground: siegeGround('stone', 91), o: { seed: 91, player: 'attacker' } }
  const h = { scene, tier: () => 'medium', surfaceAt: () => 0 }
  const stage = Object.assign(Object.create(Stage3.prototype), { side: 'attacker', world, match, h, followers: [] })
  const ctx = { scene, mode: 'siege' }
  const init = vi.spyOn(Stage3.prototype, 'init').mockImplementation(() => {})
  const ready = vi.spyOn(Stage3.prototype, 'ready').mockResolvedValue()
  const dispose = vi.spyOn(SiegeWorld.prototype, 'dispose').mockImplementation(() => {})
  const tier = vi.spyOn(SiegeWorld.prototype, 'setTier').mockImplementation(() => {})
  const off = plugin.mount!(ctx as never) as () => void
  return { scene, road, mat, stage, ctx, world, match, off, init, ready, dispose, tier }
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Attack landscape', () => {
  it('feeds the real ground shader on Low and releases the filtered road mask on unmount', async () => {
    const { mat, road, stage, scene, off } = setup()
    stage.h.tier = () => 'low'
    // Only the canvas and photo fetches need stand-ins. Use the game's own
    // shader hook so a change to its injection points will break this test.
    const canvas = {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
    }
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => canvas }) })
    vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
    const host = detailGround(mat)
    const compile = mat.onBeforeCompile
    const base = { ...THREE.ShaderLib.standard, uniforms: {} }
    compile.call(mat, base as never, {} as never)
    stage.init()
    await stage.ready()
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> }
    mat.onBeforeCompile(shader as never, {} as never)
    expect(road.visible).toBe(false)
    expect(shader.fragmentShader).toContain('texture2D(marchMap')
    expect(shader.fragmentShader).toContain('tn.xy += marchSlope')
    expect(shader.vertexShader).toBe(base.vertexShader)
    const mask = shader.uniforms.marchMap.value as THREE.DataTexture
    expect(mask.image.width).toBe(768)
    // Relief is read from taps one texel apart (a uniform, so Low and Medium
    // masks share the program), never from faceting screen derivatives.
    expect(shader.uniforms.marchTexel.value).toBeCloseTo(1 / 768, 9)
    expect(shader.fragmentShader).not.toContain('dFdx(trace')
    expect(mask.generateMipmaps).toBe(true)
    expect(mask.minFilter).toBe(THREE.LinearMipmapLinearFilter)
    const freed = vi.fn()
    mask.addEventListener('dispose', freed)
    const trees = scene.getObjectByName('Wood line') as THREE.InstancedMesh
    expect(trees.count).toBe(TREES.low)
    off()
    expect(freed).toHaveBeenCalledOnce()
    expect(road.visible).toBe(true)
    expect(mat.onBeforeCompile).toBe(compile)
    expect(scene.getObjectByName('Siege landscape')).toBeUndefined()
    host.dispose()
  })

  it('follows all three lanes after a camp move and shades existing rows', () => {
    const f = siegeGround('gale', 21).field
    f.camp.maxZ -= 17
    for (const lane of Object.values(f.lanes)) lane.line[0].z = f.camp.maxZ
    const p = plan(f, 21, [{ x: 18, z: -124, yaw: 0.22 }])
    expect(p.chips.some(c => c.wood)).toBe(true)
    const n = 768, mask = paint(p, n)
    const at = (x: number, z: number) => 4 * (Math.floor((z - SOUTH) * n / SPAN) * n + Math.floor((x / SPAN + 0.5) * n))
    expect(mask[at(18, -124) + 3]).toBeGreaterThan(135)
    for (const lane of Object.values(f.lanes)) {
      const z = f.camp.maxZ + 5
      const x = axis(f, lane, z)
      expect(mask[at(x, z)]).toBeGreaterThan(200)
      expect(mask[at(x + 1.25, z) + 1]).toBeLessThan(119)
    }
    for (const s of p.scars) {
      const k = at(s.x, s.z)
      expect(mask[k + 1]).toBeLessThan(120)
      if (s.water) expect(mask[k + 2]).toBeGreaterThan(230)
      else {
        // Sample the whole rim so a single bright fleck cannot stand in
        // for the raised spoil. Some gaps are natural on the road.
        let raised = 0
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8
          const edge = at(s.x + s.radius * 0.92 * Math.cos(a), s.z + s.radius * 0.84 * Math.sin(a))
          if (mask[edge + 1] > 168 && mask[edge + 2] < 100) raised++
        }
        expect(raised).toBeGreaterThan(8)
      }
    }
    expect([...mask.slice(0, 4)]).toEqual([0, 128, 0, 0])
  })

  it('changes no other battle and cannot attach after a disposal during loading', async () => {
    const { ctx, stage, world, scene, off, road } = setup()
    expect(plugin.modes).toEqual(['siege'])
    expect(plugin.update).toBeUndefined()
    stage.side = 'defender'
    stage.init()
    await stage.ready()
    expect(world.root.children).toEqual([road])
    ctx.mode = 'base'
    stage.side = 'attacker'
    stage.init()
    await stage.ready()
    expect(world.root.children).toEqual([road])
    ctx.mode = 'siege'
    stage.init()
    const ready = stage.ready()
    world.dispose()
    await ready
    expect(scene.getObjectByName('Siege landscape')).toBeUndefined()
    off()
  })

  it('keeps slopes out of play, scales down in place and returns the roads and all hooks', async () => {
    const { scene, mat, road, world, stage, match, off, init, ready, dispose, tier } = setup()
    const original = JSON.stringify(match.ground)
    const compile = mat.onBeforeCompile, key = mat.customProgramCacheKey
    stage.init()
    await stage.ready()
    const group = scene.getObjectByName('Siege landscape')!
    expect(group.children.length).toBe(3)
    expect(road.visible).toBe(false)
    expect(mat.customProgramCacheKey()).toContain('siege-march')
    expect(JSON.stringify(match.ground)).toBe(original)
    const [hills, trees, chips] = group.children as THREE.Mesh[]
    const v = hills.geometry.getAttribute('position')
    for (let i = 0; i < v.count; i++) {
      if (Math.abs(v.getX(i)) < 61 && v.getZ(i) > -175 && v.getZ(i) < 47) throw Error('slope in play')
    }
    hills.geometry.computeBoundingBox()
    expect(hills.geometry.boundingBox!.max.z).toBeGreaterThan(300)
    expect(hills.geometry.boundingBox!.max.y).toBeGreaterThan(30)
    const released = vi.fn()
    for (const mesh of [hills, trees, chips]) {
      const normal = mesh.geometry.getAttribute('normal')
      for (let i = 0; i < normal.count; i++) {
        const len = new THREE.Vector3().fromBufferAttribute(normal, i).lengthSq()
        if (!(len > 0.5)) throw Error(mesh.name + ' invalid normal ' + i)
      }
      mesh.geometry.addEventListener('dispose', released)
      ;(mesh.material as THREE.Material).addEventListener('dispose', released)
      expect(mesh.castShadow).toBe(false)
    }
    world.setTier('low')
    expect((trees as THREE.InstancedMesh).count).toBe(TREES.low)
    const low = chips.geometry.drawRange.count
    world.setTier('medium')
    expect(chips.geometry.drawRange.count).toBeGreaterThan(low)
    expect((trees as THREE.InstancedMesh).count).toBe(TREES.medium)
    world.dispose()
    expect(released).toHaveBeenCalledTimes(6)
    expect(road.visible).toBe(true)
    expect(mat.onBeforeCompile).toBe(compile)
    expect(mat.customProgramCacheKey).toBe(key)
    expect(world.root.children).toEqual([road])
    off()
    expect(Stage3.prototype.init).toBe(init)
    expect(Stage3.prototype.ready).toBe(ready)
    expect(SiegeWorld.prototype.dispose).toBe(dispose)
    expect(SiegeWorld.prototype.setTier).toBe(tier)
  })
})
