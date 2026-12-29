import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DirectionalLight, Scene, ShaderLib, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms, type WebGLRenderer,
} from 'three'
import { Banners } from '../src/features/arena-coliseum-v2/banners.ts'
import coliseum from '../src/features/arena-coliseum-v2/register.ts'
import { Feeling } from '../src/features/arena-crowd-atmosphere/feeling.ts'
import { SIDES } from '../src/features/arena-crowd-atmosphere/rules.ts'
import plugin from '../src/features/astra-coliseum-cloth-transmission/register.ts'
import { FeatureRegistry } from '../src/features/registry.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { currentMap, useMap } from '../src/game/maps.ts'

function canvas() {
  const brush: unknown = new Proxy(() => brush, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : brush, set: () => true })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => brush }) })
  vi.stubGlobal('Path2D', class {})
  vi.stubGlobal('ImageData', class {
    data: Uint8ClampedArray
    constructor(w: number, h: number) { this.data = new Uint8ClampedArray(w * h * 4) }
  })
}

function makeBatch(calm = false) {
  canvas()
  const feeling = new Feeling(calm)
  const banners = new Banners(SIDES.flatMap(faction => [true, false].map(long => ({
    faction, long, x: 0, y: 5, z: 0, yaw: 0, wide: 2.3, high: long ? 4.7 : 0.95,
  }))), feeling)
  return { banners, mesh: banners.mesh, feeling }
}

function compile(m: MeshStandardMaterial) {
  const shader = { ...ShaderLib.standard, uniforms: {} } as WebGLProgramParametersWithUniforms
  m.onBeforeCompile(shader, {} as WebGLRenderer)
  return shader
}

afterEach(() => vi.unstubAllGlobals())

describe('Sunlight through coliseum cloth', () => {
  it('finds the batch during court setup and keeps the crowd clock through play', () => {
    canvas()
    const original = currentMap().id
    const scene = new Scene()
    const sun = new DirectionalLight()
    scene.add(sun)
    const registry = new FeatureRegistry({
      [plugin.id]: { default: plugin },
      [coliseum.id]: { default: coliseum },
    })
    const ctx = { scene, mode: 'menu', phase: 'menu', paused: false, hook: () => ({ tier: 'low' }) }
    try {
      useMap('ruined-plain')
      registry.mount(ctx as unknown as FeatureContext)
      for (let i = 0; i < 2; i++) {
        ctx.mode = 'duel'
        ctx.phase = 'intro'
        registry.update(1 / 60)
        const batch = scene.getObjectByName('coliseum-banners') as Banners['mesh']
        const m = batch.material
        expect(m.customProgramCacheKey()).toContain('sun-through-cloth')
        const { uNow } = compile(m).uniforms
        const start = uNow.value
        const version = m.version
        ctx.phase = 'play'
        registry.update(1 / 60)
        expect(uNow.value).toBeGreaterThan(start)
        expect(m.version).toBe(version)
        expect(scene.children.filter(o => o.name === batch.name)).toEqual([batch])
        ctx.mode = ctx.phase = 'menu'
        registry.update(1 / 60)
        expect(m.customProgramCacheKey()).toBe('ebcv-banners')
        expect(scene.children).toEqual([sun])
      }
    } finally {
      registry.dispose()
      useMap(original)
    }
  })

  it('composes the real banner program before first draw and releases both court visits', () => {
    const scene = new Scene()
    const sun = new DirectionalLight()
    scene.add(sun)
    const off = plugin.mount!({ scene } as FeatureContext) as () => void
    for (const calm of [false, true]) {
      const { mesh, feeling, banners } = makeBatch(calm)
      const { material: m, geometry, instanceMatrix } = mesh
      const { map, onBeforeCompile, customProgramCacheKey } = m
      const base = compile(m)
      scene.add(mesh)
      expect(scene.children).toEqual([sun, mesh])
      expect(mesh.count).toBe(8)
      expect(mesh.geometry).toBe(geometry)
      expect(mesh.instanceMatrix).toBe(instanceMatrix)
      expect(mesh.material).toBe(m)
      expect(m.map).toBe(map)
      expect(m.transparent).toBe(false)
      expect(m.customProgramCacheKey()).toMatch(/^ebcv-banners\|sun-through-cloth/)
      const live = compile(m)
      const { vertexShader: v, fragmentShader: f, uniforms } = live
      for (const [id, u] of Object.entries(feeling.uniforms)) expect(uniforms[id]).toBe(u)
      expect(uniforms.uWave.value.z).toBe(calm ? 0.25 : 1)
      expect(v).toContain('vMapUv = vec2((aHang.y')
      expect(v).toContain('objectNormal = normalize')
      expect(v).toContain('transformed.z += sin(ePh) * eAmp')
      expect(v).toContain('vec3(aHang.yz, sin(ePh) * eAmp)')
      expect(f.match(/textureLod\(map,/g)).toHaveLength(1)
      expect(f).toContain('clamp(clothAt, vec2(clothPad), clothSpan - clothPad)')
      expect(f).toContain('#if NUM_DIR_LIGHTS > 0')
      expect(f).toContain('-dot(normal, clothSun)')
      expect(f).toContain('thin * (1.0 - stitch)')
      const light = f.indexOf('reflectedLight.directDiffuse +=')
      expect(light).toBeGreaterThan(f.indexOf('#include <normal_fragment_maps>'))
      expect(light).toBeLessThan(f.indexOf('vec3 totalDiffuse'))
      expect(f).toContain('#include <fog_fragment>')
      expect(compile(m).uniforms.uClothRelief).toBe(uniforms.uClothRelief)
      expect(compile(m).fragmentShader).toEqual(f)
      banners.dispose()
      expect(m.onBeforeCompile).toBe(onBeforeCompile)
      expect(m.customProgramCacheKey).toBe(customProgramCacheKey)
      expect(compile(m)).toEqual(base)
      expect(scene.children).toEqual([sun])
    }
    off()
  })

  it('handles an existing court, leaves later hooks intact and stops observing on teardown', () => {
    const scene = new Scene()
    const { mesh, banners } = makeBatch()
    const m = mesh.material
    const base = compile(m)
    scene.add(mesh)
    const off = plugin.mount!({ scene } as FeatureContext) as () => void
    expect(compile(m).uniforms.uClothRelief).toBeDefined()
    const before = m.onBeforeCompile
    const key = m.customProgramCacheKey
    const later: typeof before = (s, r) => before.call(m, s, r)
    m.onBeforeCompile = later
    m.customProgramCacheKey = () => key.call(m) + '|later'
    off()
    expect(m.onBeforeCompile).toBe(later)
    expect(m.customProgramCacheKey()).toBe('ebcv-banners|later')
    expect(compile(m)).toEqual(base)
    scene.remove(mesh)
    scene.add(mesh)
    expect(m.onBeforeCompile).toBe(later)
    banners.dispose()
  })
})
