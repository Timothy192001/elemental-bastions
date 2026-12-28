import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Fog, MeshBasicMaterial, Scene, ShaderChunk, ShaderLib, UniformsUtils } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/game/atmosphere.ts'
import { farHaze } from '../src/game/backdrop.ts'
import { LOAD_SHED } from '../src/game/frame-budget.ts'
import { currentMap, useMap } from '../src/game/maps.ts'
import * as settings from '../src/game/settings.ts'
import { heightAt } from '../src/game/terrain.ts'
import plugin from '../src/features/astra-volumetric-height-fog/register.ts'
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
    const fog = ShaderChunk.fog_fragment
    const { ctx, frame, u } = start()
    const own = ctx.scene.fog
    frame()
    expect(u[0]).toBeCloseTo(1 / 60)
    expect(u[2]).toBeGreaterThan(0)
    for (const key of ['physical', 'standard', 'basic', 'lambert', 'toon', 'phong', 'matcap']) {
      const { uniforms, fragmentShader: fs } = ShaderLib[key]
      expect(UniformsUtils.clone(uniforms).uLowAir.value).toBe(u)
      expect(fs.match(/uniform vec4 uLowAir/g)).toHaveLength(1)
      expect(fs.indexOf('float veil')).toBeGreaterThan(fs.indexOf('#include <colorspace_fragment>'))
      expect(fs.indexOf('float veil')).toBeLessThan(fs.indexOf('#include <fog_fragment>'))
      expect(fs).toContain('rangeM > 12.0')
    }
    for (const key of ['points', 'sprite', 'cube', 'depth', 'shadow']) {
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

  it('composes with the city skyline and far land, including cleanup in mount order', () => {
    const { frame } = start()
    const lower = raiseSkyline()
    try {
      expect(lower).toBeTypeOf('function')
      frame()
      const land = farHaze(new MeshBasicMaterial(), 152)
      const shader = { ...ShaderLib.basic, uniforms: UniformsUtils.clone(ShaderLib.basic.uniforms) }
      land.onBeforeCompile(shader as never, {} as never)
      expect(shader.fragmentShader).toContain('lowAirBank')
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
