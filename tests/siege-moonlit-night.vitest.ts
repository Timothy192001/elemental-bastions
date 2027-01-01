// Night in a base siege (src/features/siege-moonlit-night): with every feature that leans the field's light by the hour on it,
// the moon reaches the shaders as moonlight, the day is what it was, and the night gets its own numbers back to the last digit.
import * as T from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import golden from '../src/features/astra-golden-hour-cinematic-lighting/register.ts'
import rimlight from '../src/features/astra-sunlit-arena-rim/register.ts'
import vibrant from '../src/features/astra-ref-vibrant-lighting/register.ts'
import { NIGHT, SPLIT, hourAfter, hourOf, linear, newHour } from '../src/features/night-lighting-polish/rules.ts'
import { SiegeDusk } from '../src/features/night-lighting-polish/siege-dusk.ts'
import { Asked } from '../src/features/night-lighting-polish/last-word.ts'
import moonlit from '../src/features/siege-moonlit-night/register.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import realism from '../src/features/world-realism-v2/register.ts'
import { RIM } from '../src/game/captain.ts'
import { BLADE_GLOW } from '../src/game/nature.ts'
import { skyMaterial, skyUniforms } from '../src/game/sky-dome.ts'

const rim = RIM.color.value.clone()
const view = RIM.viewFill.value
const blade = BLADE_GLOW.value
const offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.splice(0).reverse()) off()
  RIM.color.value.copy(rim)
  RIM.viewFill.value = view
  BLADE_GLOW.value = blade
})

/** A siege's field with its evening, and the features that touch its light, mounted by name as the registry does. */
function field(features: readonly FeaturePlugin[]) {
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(new T.Color(1, 0.402, 0.147), 4.15)
  sun.position.set(80, 30, 50)
  const hemi = new T.HemisphereLight(0x9fb4e0, 0x6a5238, 1.4)
  const dome = new T.Mesh(new T.SphereGeometry(5, 4, 3), skyMaterial(skyUniforms()))
  scene.add(sun, sun.target, hemi, dome)
  const renderer = { toneMappingExposure: 1, shadowMap: { enabled: true } } as unknown as T.WebGLRenderer
  const camera = new T.PerspectiveCamera()
  const ctx = {
    scene, camera, renderer, hud: null, phase: 'play', mode: 'siege', element: 'earth', paused: false, player: () => null, hook: () => undefined,
  } as unknown as FeatureContext
  const sorted = [...features].sort((a, b) => (a.id < b.id ? -1 : 1))
  for (const f of sorted) {
    const off = f.mount?.(ctx)
    if (off) offs.push(off)
  }
  for (const f of sorted) f.onModeChange?.(ctx, 'siege')
  const dusk = SiegeDusk.of(scene, renderer, { rim: RIM.color.value, fill: RIM.viewFill, blade: BLADE_GLOW, follow: [] })!
  const hour = newHour()
  scene.add(new Asked('siege-night', () => { if (hour.h > 0) dusk.wear(hour) }))
  const args = [renderer, scene, camera, null, null, null] as unknown as Parameters<T.Scene['onBeforeRender']>
  /** one picture after so many seconds of fighting, in the order three.js goes: what the shaders are given, and what is left */
  const draw = (seconds: number) => {
    hourOf(hourAfter(seconds), hour)
    scene.updateMatrixWorld()
    // (the golden hour follows the light it finds between two pictures, over about a second)
    if (features.includes(golden)) for (let i = 0; i < 60; i++) golden.update?.(ctx, 0.1)
    const found = [...sun.color.toArray(), sun.intensity, hemi.intensity]
    scene.onBeforeRender(...args)
    const light = sun.color.toArray().map((v) => v * sun.intensity)
    const lit = { light, colour: sun.color.toArray(), power: sun.intensity, rim: RIM.color.value.toArray() }
    scene.onAfterRender(...args)
    return { ...lit, found, left: [...sun.color.toArray(), sun.intensity, hemi.intensity] }
  }
  return { scene, sun, draw }
}
const all: readonly FeaturePlugin[] = [golden, rimlight, vibrant, moonlit, realism]
const bright = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
const MOON = linear(NIGHT.moon).map((v) => v * NIGHT.power)

describe('siege-moonlit-night', () => {
  it('has a fault to mend: without it the moon is a second sun', () => {
    const { light } = field(all.filter((f) => f !== moonlit)).draw(170)
    expect(light[0]).toBeGreaterThan(light[2])
    expect(bright(light)).toBeGreaterThan(bright(MOON) * 4)
  })

  it('lets the moon through cool and dim, as it rises and at its height', () => {
    const f = field(all)
    for (const s of [125, 135, 145, 160, 170, 400]) {
      const { light } = f.draw(s)
      expect(light[2], `${s} s`).toBeGreaterThan(light[0])
      expect(bright(light), `${s} s`).toBeLessThan(bright(MOON) * 1.3)
    }
    // (never too dark to fight in either)
    expect(bright(f.draw(170).light)).toBeGreaterThan(bright(MOON) * 0.9)
    // sun shafts and dust take the colour alone: it stays the dark one
    expect(Math.max(...f.draw(170).colour)).toBeLessThan(SPLIT * 1.3)
    expect(moonlit.light!.draws).toBeGreaterThan(5)
  })

  it('puts no sunlit edge round fighters at night', () => {
    const [r, , b] = field(all).draw(170).rim
    expect(b).toBeGreaterThan(r)
  })

  it('leaves the afternoon and the dusk to the last digit as they were', () => {
    const shot = (features: readonly FeaturePlugin[]) => {
      const f = field(features)
      const seen = [0, 30, 60, 90, 110, 120].map((s) => f.draw(s))
      for (const off of offs.splice(0).reverse()) off()
      RIM.color.value.copy(rim)
      RIM.viewFill.value = view
      BLADE_GLOW.value = blade
      return seen
    }
    expect(shot(all)).toEqual(shot(all.filter((f) => f !== moonlit)))
  })

  it('gives everything back after each picture, and lets go of the scene', () => {
    const f = field([moonlit])
    for (const s of [0, 100, 130, 170]) {
      const { found, left } = f.draw(s)
      expect(left).toEqual(found)
    }
    offs.pop()!()
    expect(Object.hasOwn(f.scene, 'onBeforeRender')).toBe(false)
    expect(Object.hasOwn(f.scene, 'onAfterRender')).toBe(false)
    expect(moonlit.light).toBeNull()
  })
})
