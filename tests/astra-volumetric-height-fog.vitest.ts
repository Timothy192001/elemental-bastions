import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Fog, MeshBasicMaterial, PerspectiveCamera, Scene, ShaderChunk, ShaderLib, UniformsUtils } from 'three'
import stockFogPars from 'three/src/renderers/shaders/ShaderChunk/fog_pars_fragment.glsl.js'
import stockFogParsV from 'three/src/renderers/shaders/ShaderChunk/fog_pars_vertex.glsl.js'
import stockFogVertex from 'three/src/renderers/shaders/ShaderChunk/fog_vertex.glsl.js'
import stockFog from 'three/src/renderers/shaders/ShaderChunk/fog_fragment.glsl.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/game/atmosphere.ts'
import { farHaze } from '../src/game/backdrop.ts'
import { LOAD_SHED } from '../src/game/frame-budget.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import * as settings from '../src/game/settings.ts'
import { heightAt } from '../src/game/terrain.ts'
import { FeatureRegistry } from '../src/features/registry.ts'
import plugin from '../src/features/astra-volumetric-height-fog/register.ts'
import { TEMPLATES, sharesWorld } from '../src/features/astra-volumetric-height-fog/layer.ts'
import { LOW_AIR, profile, share, veil } from '../src/features/astra-volumetric-height-fog/rules.ts'
import { raiseSkyline } from '../src/features/faction-atmosphere/skyline.ts'
import type { FeatureContext } from '../src/features/types.ts'

const initialMap = currentMap().id
const originalShare = LOAD_SHED.share
let stop: (() => void) | undefined

function start() {
  const scene = new Scene()
  scene.fog = new Fog(0xaad4ff, 50, 250)
  const ctx = { scene, renderer: { shadowMap: { enabled: true } }, mode: 'duel', phase: 'play', paused: false } as FeatureContext
  const options = { ...settings.getSettings(), quality: 'high' as const, reduceMotion: false }
  let notify: (s: settings.Settings) => void = () => {}
  vi.spyOn(settings, 'getSettings').mockReturnValue(options)
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    notify = fn
    return () => { notify = () => {} }
  })
  stop = plugin.mount!(ctx) as () => void
  const u = UniformsUtils.clone(ShaderLib.standard.uniforms).uLowAir.value as Float32Array
  const frame = (dt = 1 / 60) => plugin.update!(ctx, dt)
  return { ctx, u, frame, change: (patch: Partial<settings.Settings>) => notify({ ...options, ...patch }) }
}

/** three's own fog chunks, as on a page that never imported the game's atmosphere; put back afterwards. */
function stockChunks(): () => void {
  const was = [ShaderChunk.fog_pars_fragment, ShaderChunk.fog_pars_vertex, ShaderChunk.fog_vertex, ShaderChunk.fog_fragment]
  ShaderChunk.fog_pars_fragment = stockFogPars
  ShaderChunk.fog_pars_vertex = stockFogParsV
  ShaderChunk.fog_vertex = stockFogVertex
  ShaderChunk.fog_fragment = stockFog
  return () => {
    ShaderChunk.fog_pars_fragment = was[0]
    ShaderChunk.fog_pars_vertex = was[1]
    ShaderChunk.fog_vertex = was[2]
    ShaderChunk.fog_fragment = was[3]
  }
}

afterEach(() => {
  stop?.()
  stop = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useMap(initialMap)
  LOAD_SHED.share = originalShare
})

describe('rolling ground fog', () => {
  it('shares one clock across mesh variants and leaves sky, particles and distance fog alone', () => {
    const original = ShaderLib.standard.fragmentShader
    const vertex = ShaderLib.standard.vertexShader
    const fog = ShaderChunk.fog_fragment
    expect(sharesWorld()).toBe(true)
    const { ctx, frame, u } = start()
    const own = ctx.scene.fog
    frame()
    expect(u[0]).toBeCloseTo(1 / 60)
    expect(u[2]).toBeGreaterThan(0)
    for (const key of TEMPLATES) {
      const { uniforms, fragmentShader: fs, vertexShader: vs } = ShaderLib[key]
      expect(UniformsUtils.clone(uniforms).uLowAir.value).toBe(u)
      expect(fs.match(/uniform vec4 uLowAir/g)).toHaveLength(1)
      expect(fs.indexOf('float lowAirVeil')).toBeGreaterThan(fs.indexOf('#include <colorspace_fragment>'))
      expect(fs.indexOf('float lowAirVeil')).toBeLessThan(fs.indexOf('#include <fog_fragment>'))
      expect(fs).toContain('lowAirRange > 12.0')
      // the game's atmosphere carries the world position: nothing extra in the vertex stage
      expect(fs).toContain('vec3 lowAirAt = vFogWorld;')
      expect(vs).not.toContain('vLowAirWorld')
    }
    expect(ShaderLib.standard.vertexShader).toBe(vertex)
    for (const key of ['points', 'sprite', 'cube', 'depth', 'shadow', 'background', 'backgroundCube']) {
      expect(ShaderLib[key].uniforms.uLowAir).toBeUndefined()
    }
    expect(ctx.scene.children).toHaveLength(0)
    expect(ctx.scene.fog).toBe(own)
    expect(ShaderChunk.fog_fragment).toBe(fog)
    stop!()
    expect(u[2]).toBe(0)
    expect(ShaderLib.standard.fragmentShader).toBe(original)
    expect(ShaderLib.standard.uniforms.uLowAir).toBeUndefined()
  })

  it('carries its own world position when the game atmosphere is not loaded, and takes it away again', () => {
    const restoreChunks = stockChunks()
    try {
      expect(sharesWorld()).toBe(false)
      const before = TEMPLATES.map((k) => [ShaderLib[k].vertexShader, ShaderLib[k].fragmentShader])
      const { frame, u } = start()
      frame()
      expect(u[2]).toBeGreaterThan(0)
      for (const key of TEMPLATES) {
        const { vertexShader: vs, fragmentShader: fs } = ShaderLib[key]
        expect(vs.match(/varying vec3 vLowAirWorld;/g)).toHaveLength(1)
        // written once the view-space position exists, inside the fog guard
        const at = vs.indexOf('vLowAirWorld = transpose')
        expect(at).toBeGreaterThan(vs.indexOf('#include <project_vertex>'))
        expect(at).toBeGreaterThan(vs.indexOf('#include <fog_vertex>'))
        expect(fs.match(/varying vec3 vLowAirWorld;/g)).toHaveLength(1)
        expect(fs).toContain('vec3 lowAirAt = vLowAirWorld;')
        expect(fs).not.toContain('vFogWorld')
      }
      stop!()
      stop = undefined
      TEMPLATES.forEach((k, i) => {
        expect(ShaderLib[k].vertexShader).toBe(before[i][0])
        expect(ShaderLib[k].fragmentShader).toBe(before[i][1])
      })
    } finally {
      restoreChunks()
    }
  })

  it('stays switched on through every screen in a bare registry, with no sun, no atmosphere and no shadow map', () => {
    const restoreChunks = stockChunks()
    const errors: string[] = []
    const warns: string[] = []
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void errors.push(a.map(String).join(' ')))
    vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => void warns.push(a.map(String).join(' ')))
    try {
      const ctx = { scene: new Scene(), camera: new PerspectiveCamera(), renderer: {}, mode: 'menu', phase: 'menu', paused: false, hook: () => null }
      const reg = new FeatureRegistry({ './astra-volumetric-height-fog/register.ts': { default: plugin } })
      const u = () => (ShaderLib.standard.uniforms.uLowAir?.value as Float32Array | undefined)
      for (let lap = 0; lap < 2; lap++) {
        reg.mount(ctx as unknown as FeatureContext)
        for (const mode of ['menu', 'city', 'base', 'siege', 'base', 'duel', 'base', 'stand', 'visit', 'menu']) {
          ctx.mode = mode
          ctx.phase = ['menu', 'city', 'base', 'visit'].includes(mode) ? 'menu' : 'play'
          for (let i = 0; i < 3; i++) reg.update(1 / 60)
          expect(reg.running).toContain('astra-volumetric-height-fog')
          const strength = u()![2]
          if (mode === 'menu') expect(strength).toBe(0)
          else if (mode === 'siege' || mode === 'duel' || mode === 'stand') expect(strength).toBeGreaterThan(0)
          else expect(strength).toBeLessThan(0)
        }
        reg.dispose()
        expect(ShaderLib.standard.uniforms.uLowAir).toBeUndefined()
        expect(ctx.scene.children).toHaveLength(0)
      }
      expect(errors).toEqual([])
      expect(warns.filter((w) => /fog|low air/i.test(w))).toEqual([])
    } finally {
      restoreChunks()
    }
  })

  it('lights the banks from the sun the material already holds, only on lit materials', () => {
    start()
    for (const key of ['standard', 'physical', 'lambert', 'phong', 'toon']) {
      const fs = ShaderLib[key].fragmentShader
      const guard = fs.indexOf('defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) || defined( TOON ) ) && NUM_DIR_LIGHTS > 0', fs.indexOf('float lowAirVeil'))
      expect(guard).toBeGreaterThan(0)
      expect(fs.indexOf('directionalLights[ 0 ].color', fs.indexOf('float lowAirVeil'))).toBeGreaterThan(guard)
    }
    // basic and matcap carry no light uniforms; the guard keeps them from naming one
    for (const key of ['basic', 'matcap']) expect(ShaderLib[key].fragmentShader).not.toContain('lights_pars_begin')
  })

  it('swallows the far floor and the feet of distant silhouettes, never the fighters or the tops of towers', () => {
    const p = LOW_AIR.field
    // the foreground stays clear
    expect(veil(1.7, 0, 10, 1, p)).toBe(0)
    expect(veil(1.7, 0, LOW_AIR.clearM, 1, p)).toBe(0)
    // the far floor is deep in the bank, thicker in a billow than between them
    const far = veil(1.7, 0, 80, 1, p)
    const gap = veil(1.7, 0, 80, 0, p)
    expect(far).toBeGreaterThan(0.45)
    expect(far).toBeLessThan(p)
    expect(gap).toBeGreaterThan(0.1)
    expect(gap).toBeLessThan(far)
    // it builds with distance
    expect(veil(1.7, 0, 30, 1, p)).toBeLessThan(veil(1.7, 0, 60, 1, p))
    // a tower 70 m off: its foot sinks, its top stays clear
    expect(veil(1.7, 0.5, 70, 1, p)).toBeGreaterThan(0.4)
    expect(veil(1.7, 18, 70, 1, p)).toBeLessThan(0.08)
    // a camera high above sees through a thin skin, a camera on the ground through the whole bank
    expect(veil(24, 0, 80, 1, p)).toBeLessThan(veil(1.7, 0, 80, 1, p) * 0.6)
    // valleys below the floor fill up
    expect(veil(1.7, -3, 80, 1, p)).toBeGreaterThanOrEqual(far)
    // the mean along a ray agrees with the profile it integrates
    expect(share(1, 1, 4)).toBeCloseTo(profile(1, 4))
    let sum = 0
    for (let i = 0; i < 1000; i++) sum += profile(0.5 + (9.5 * (i + 0.5)) / 1000, 4) / 1000
    expect(share(0.5, 10, 4)).toBeCloseTo(sum, 3)
    expect(share(-2, -1, 4)).toBe(1)
    expect(share(6, 9, 4)).toBe(0)
  })

  it('composes with the city skyline and far land, including cleanup in mount order', () => {
    const { frame } = start()
    const lower = raiseSkyline()
    try {
      expect(lower).toBeTypeOf('function')
      frame()
      const land = farHaze(new MeshBasicMaterial(), 152)
      const shader = { ...ShaderLib.basic, uniforms: UniformsUtils.clone(ShaderLib.basic.uniforms) }
      land.onBeforeCompile(shader as never, {} as never)
      expect(shader.fragmentShader).toContain('lowAirBillow')
      expect(shader.fragmentShader).toContain('farK')
      stop!()
      expect(ShaderChunk.fog_fragment).toContain('faEdge')
      land.dispose()
    } finally {
      lower?.()
    }
  })

  it('selects the live renderer, resamples a changed map and holds still while paused or motion is reduced', () => {
    const { ctx, u, frame, change } = start()
    Object.assign(ctx, { mode: 'menu', phase: 'menu' })
    frame()
    expect(u[2]).toBe(0)
    for (const mode of ['city', 'base', 'visit']) {
      Object.assign(ctx, { mode })
      frame()
      expect(u[2]).toBeLessThan(0)
      expect(u[3]).toBe(0)
    }
    Object.assign(ctx, { mode: 'trial2', phase: 'intro', paused: true })
    useMap('tide-meadow')
    const time = u[0]
    frame()
    expect(u[0]).toBe(time)
    expect(u[2]).toBeGreaterThan(0)
    expect(u[3]).toBeCloseTo(heightAt(0, 0))
    Object.assign(ctx, { paused: false })
    change({ reduceMotion: true })
    frame()
    expect(u[0]).toBe(time)
    change({ reduceMotion: false })
    frame()
    expect(u[0]).toBeGreaterThan(time)
  })

  it('drops the extra samples under load, on low and on touch devices without changing programs', () => {
    const { frame, change, u } = start()
    const source = ShaderLib.standard.fragmentShader
    LOAD_SHED.share = 1
    frame()
    expect(u[1]).toBe(1)
    LOAD_SHED.share = 0.4
    frame()
    expect(u[1]).toBe(0)
    LOAD_SHED.share = 1
    change({ quality: 'low' })
    frame()
    expect(u[1]).toBe(0)
    expect(ShaderLib.standard.fragmentShader).toBe(source)
    stop!()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const phone = start()
    phone.frame()
    expect(phone.u[1]).toBe(0)
    expect(phone.u[2]).toBeGreaterThan(0)
  })

  it('keeps steady frames within the atmosphere budget in both renderers', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { ctx, frame } = start()
    const run = (n: number) => { for (let i = 0; i < n; i++) frame() }
    for (const mode of ['city', 'duel']) {
      Object.assign(ctx, { mode })
      run(5000)
      let least = Infinity
      for (let k = 0; k < 4; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        run(1000)
        least = Math.min(least, (process.memoryUsage().heapUsed - was) / 1000)
      }
      console.info(mode, least.toFixed(1), 'bytes a tick')
      expect(least).toBeLessThan(2000)
    }
  })
})
