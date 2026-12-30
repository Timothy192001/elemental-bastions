// The shade inside a siege's walls (src/features/siege-open-shade): as light as its share of the sun, in a siege only, laid on
// for one draw and gone after it, with the features that lean the field's light by the hour on it too.
import * as T from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import golden from '../src/features/astra-golden-hour-cinematic-lighting/register.ts'
import vibrant from '../src/features/astra-ref-vibrant-lighting/register.ts'
import rimlight from '../src/features/astra-sunlit-arena-rim/register.ts'
import { NIGHT, SPLIT, linear } from '../src/features/night-lighting-polish/rules.ts'
import plugin from '../src/features/siege-open-shade/register.ts'
import { SHADE, bright, dayShare, missing } from '../src/features/siege-open-shade/rules.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import realism from '../src/features/world-realism-v2/register.ts'
import { RIM } from '../src/game/captain.ts'
import { skyMaterial, skyUniforms } from '../src/game/sky-dome.ts'

const rim = RIM.color.value.clone()
const view = RIM.viewFill.value
const offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.splice(0).reverse()) off()
  RIM.color.value.copy(rim)
  RIM.viewFill.value = view
})
const of = (c: T.Color): number => bright(c.r, c.g, c.b)

/** Flame's own field as the match has it, and the features on it in the registry's order. */
function field(features: readonly FeaturePlugin[] = [plugin], mode = 'siege', player: string | null = 'defender') {
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(new T.Color(1, 0.402, 0.147), 4.15)
  sun.position.set(80, 25, 50)
  const hemi = new T.HemisphereLight(new T.Color(0.41, 0.3, 0.45), 1)
  hemi.groundColor.setRGB(0.55, 0.12, 0.05)
  scene.add(sun, sun.target, hemi, new T.Mesh(new T.SphereGeometry(5, 4, 3), skyMaterial(skyUniforms())))
  const renderer = { toneMappingExposure: 1, shadowMap: { enabled: true } } as unknown as T.WebGLRenderer
  const camera = new T.PerspectiveCamera()
  const ctx = {
    scene, camera, renderer, hud: null, phase: 'play', mode, element: 'fire', paused: false, player: () => null, hook: (name: string) => (name === 'siegeMatch' && player ? { o: { player } } : null),
  } as unknown as FeatureContext
  const sorted = [...features].sort((a, b) => (a.id < b.id ? -1 : 1))
  for (const f of sorted) {
    const off = f.mount?.(ctx)
    if (off) offs.push(off)
  }
  for (const f of sorted) f.onModeChange?.(ctx, mode)
  plugin.update!(ctx, 1 / 60)
  const args = [renderer, scene, camera, null, null, null] as unknown as Parameters<T.Scene['onBeforeRender']>
  const light = () => [...hemi.color.toArray(), ...hemi.groundColor.toArray(), hemi.intensity, ...sun.color.toArray(), sun.intensity]
  return {
    scene, sun, hemi, ctx, args, light,
    draw() {
      const found = light()
      scene.onBeforeRender(...args)
      const lit = { sky: of(hemi.color) * hemi.intensity, ground: of(hemi.groundColor) * hemi.intensity, sun: of(sun.color) * sun.intensity, all: light() }
      scene.onAfterRender(...args)
      expect(light(), 'everything is given back').toEqual(found)
      return lit
    },
  }
}

describe('siege-open-shade', () => {
  it('adds what is missing by day, never takes light away, and fades with the sun', () => {
    expect(missing(1, 0.5, 1.4)).toBeCloseTo(0.9)
    expect(missing(0.5, 0.5, 1.4)).toBeCloseTo(0.45)
    for (const none of [missing(1, 1.5, 1.4), missing(0, 1, 1.4), missing(NaN, 1, 1.4), missing(1, 0, 1.4)]) expect(none).toBe(0)
    expect([dayShare(0), dayShare(SHADE.sun[0]), dayShare(SHADE.sun[1]), dayShare(9), dayShare(NaN)]).toEqual([0, 0, 1, 1, 0])
    for (let s = 0.9, was = 0; s < 2.1; s += 0.01) {
      const now = dayShare(s)
      expect(now).toBeGreaterThanOrEqual(was)
      expect(now - was, 'no step as the sun sinks').toBeLessThan(0.02)
      was = now
    }
  })

  it('brings the shade up to what it should be, and leaves the sun alone', () => {
    const f = field()
    const sun = of(f.sun.color) * f.sun.intensity
    const lit = f.draw()
    expect(lit.sky).toBeCloseTo(SHADE.sky, 4)
    expect(lit.ground).toBeCloseTo(SHADE.ground, 4)
    expect(lit.sun).toBeCloseTo(sun)
  })

  it('makes the light paler and keeps its hue', () => {
    const f = field()
    f.scene.onBeforeRender(...f.args)
    const g = f.hemi.groundColor.clone()
    f.scene.onAfterRender(...f.args)
    expect(g.r).toBeGreaterThan(g.g)
    expect(g.g).toBeGreaterThan(g.b)
    expect(g.b / g.r).toBeGreaterThan(f.hemi.groundColor.b / f.hemi.groundColor.r)
  })

  it('leaves a shade alone that is light enough already', () => {
    const f = field()
    f.hemi.color.setRGB(3, 3, 3)
    f.hemi.groundColor.setRGB(4, 4, 4)
    const was = f.light()
    expect(f.draw().all).toEqual(was)
  })

  it('does not turn night into day', () => {
    const f = field([golden, vibrant, rimlight, plugin, realism])
    f.sun.color.fromArray(linear(NIGHT.moon)).multiplyScalar(SPLIT)
    f.sun.intensity = NIGHT.power / SPLIT
    f.hemi.color.fromArray(linear(NIGHT.hemiSky))
    f.hemi.groundColor.fromArray(linear(NIGHT.hemiGround))
    f.draw()
    expect([plugin.shade!.above, plugin.shade!.below]).toEqual([0, 0])
  })

  it('is there for the defender of a siege only', () => {
    for (const [mode, player] of [['menu', null], ['duel', null], ['trial2', null], ['city', 'defender'], ['siege', 'attacker'], ['siege', null]] as const) {
      const f = field([plugin], mode, player)
      const was = f.light()
      expect(f.draw().all, `${mode} ${player}`).toEqual(was)
      offs.pop()!()
    }
    const f = field()
    const was = f.light()
    expect(f.draw().all).not.toEqual(was)
    ;(f.ctx as { mode: string }).mode = 'menu'
    plugin.update!(f.ctx, 1 / 60)
    expect(f.draw().all, 'and over again').toEqual(was)
  })

  it('works among the others that lean the light, and lifts the shade there too', () => {
    const rest = [golden, vibrant, rimlight, realism]
    const without = field(rest).draw()
    for (const off of offs.splice(0).reverse()) off()
    const f = field([...rest, plugin])
    const lit = f.draw()
    expect(lit.sun).toBeCloseTo(without.sun, 5)
    expect(lit.sky).toBeGreaterThan(without.sky)
    expect(lit.ground).toBeGreaterThan(without.ground * 1.5)
  })

  it('survives a draw that broke off, and lets go of the scene', () => {
    const f = field()
    const was = f.light()
    f.scene.onBeforeRender(...f.args)
    const once = f.light()
    f.scene.onBeforeRender(...f.args)
    expect(f.light()).toEqual(once)
    offs.pop()!()
    expect(f.light()).toEqual(was)
    expect(Object.hasOwn(f.scene, 'onBeforeRender')).toBe(false)
    expect(Object.hasOwn(f.scene, 'onAfterRender')).toBe(false)
    expect(plugin.shade).toBeNull()
  })

  it('makes no garbage', () => {
    const f = field()
    const median = (): number => {
      const got: number[] = []
      for (let k = 0; got.length < 15 && k < 60; k++) {
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 500; i++) {
          f.scene.onBeforeRender(...f.args)
          f.scene.onAfterRender(...f.args)
        }
        const bytes = process.memoryUsage().heapUsed - from
        if (bytes >= 0) got.push(bytes / 500)
      }
      return got.sort((a, b) => a - b)[got.length >> 1]
    }
    for (let i = 0; i < 20_000; i++) {
      f.scene.onBeforeRender(...f.args)
      f.scene.onAfterRender(...f.args)
    }
    const bytes = median()
    console.log(`open shade: ${bytes.toFixed(0)} bytes a draw`)
    expect(bytes).toBeLessThan(400)
  })
})
