import { readFileSync } from 'node:fs'
import { Scene, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { SeismicSlamVisuals } from '../src/game/seismic-slam-visuals.ts'
import * as settings from '../src/game/settings.ts'
import { surfaceAt } from '../src/game/terrain.ts'
import expression from '../src/features/astra-dynamic-facial-expressions/register.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import glare from '../src/features/flame-glare/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const field = SeismicSlamVisuals.prototype
const { find } = HeroFace, { step } = FaceClock.prototype
const ctx = { phase: 'play', mode: 'trial2', scene: new Scene() }
const cleanup: (() => void)[] = []
const bodies = { part: () => false }
let change: (s: settings.Settings) => void

beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  for (const method of ['clear', 'sync', 'event'] as const) vi.spyOn(field, method).mockImplementation(() => {})
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    change = fn
    return () => {}
  })
  for (const plugin of [expression, realism, glare]) cleanup.push(plugin.mount!(ctx as FeatureContext) as () => void)
})
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  ctx.scene.clear()
  expect(HeroFace.find).toBe(find)
  expect(FaceClock.prototype.step).toBe(step)
  expect(vi.isMockFunction(field.event) && vi.isMockFunction(field.sync) && vi.isMockFunction(field.clear)).toBe(true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function wear(yaw: number) {
  const bytes = readFileSync('public/models/forge/fighters/fire.glb')
  const { scene: root } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  root.rotation.y = yaw
  root.position.y = surfaceAt(0, 0)
  ctx.scene.add(root)
  const face = HeroFace.find(root, 42)!
  cleanup.push(() => face.dispose())
  return face
}

function burst(patch: Partial<Parameters<typeof field.event>[0]> = {}) {
  field.event({ el: 'fire', kind: 'bolt', type: 'break', move: 'fire-ball', by: 1,
    x: 0, y: 1.55, z: 1.4, yaw: 0, size: 1.15, shake: 0.35, n: 1, ...patch }, bodies)
}

async function pair() {
  const front = await wear(0), back = await wear(Math.PI)
  const s = Object.assign(makeCaptainState(), { foeDist: 2 })
  function tick(dt = 1 / 60) {
    front.update(dt, s)
    back.update(dt, s)
    field.sync([], bodies, dt, 0)
  }
  for (let i = 0; i < 30; i++) tick()
  return { front: front.clock.weights, back: back.clock.weights, s, tick }
}

it.each([24, 60, 120])('squints once toward a burst, then releases at %i Hz', async hz => {
  const { front, back, tick } = await pair()
  burst()
  burst({ z: 1.6 })
  let peak = 0
  for (let i = 0; i < hz * 0.3; i++) {
    tick(1 / hz)
    expect(front.yaw).toBe(back.yaw)
    expect(front.pitch).toBe(back.pitch)
    peak = Math.max(peak, front.lid - back.lid)
    if (i === Math.floor(hz * 0.07)) {
      expect(front.inner).toBeLessThan(back.inner)
      const held = { ...front }
      tick(0)
      expect(front).toEqual(held)
    }
  }
  expect(peak).toBeGreaterThan(0.25)
  expect(peak).toBeLessThan(0.39)
  expect(front).toEqual(back)
})

it('ignores distant, overhead, spent and non-Flame bolts and fades at the edge', async () => {
  const { front, back, tick } = await pair()
  for (const patch of [{ z: 8 }, { y: 9 }, { size: 0.9, big: 3 }, { el: 'air' }, { type: 'launch' }] as const) {
    burst(patch)
    tick(0.08)
    expect(front).toEqual(back)
  }
  burst({ z: 3.6 })
  tick(0.08)
  expect(front.lid - back.lid).toBeGreaterThan(0.03)
  expect(front.lid - back.lid).toBeLessThan(0.23)
})

it('yields to blocks and injury and drops pending light on reset or reduced motion', async () => {
  const { front, back, s, tick } = await pair()
  s.blocking = true
  burst()
  tick(0.08)
  expect(front).toEqual(back)
  s.blocking = false
  for (const cancel of [() => field.clear(), () => change({ ...settings.getSettings(), reduceMotion: true })]) {
    burst()
    tick(0.08)
    expect(front.lid).toBeGreaterThan(back.lid)
    cancel()
    tick()
    expect(front).toEqual(back)
  }
  burst()
  change({ ...settings.getSettings(), reduceMotion: false })
  tick(0.08)
  expect(front).toEqual(back)
  s.hits++
  burst()
  tick(0.08)
  expect(front).toEqual(back)
})

it('lets a natural blink close fully through the glare', async () => {
  const { front, back, tick } = await pair()
  let closed = false
  for (let i = 0; i < 310; i++) {
    burst()
    tick()
    if (back.lid === 1) {
      expect(front.lid).toBe(1)
      expect(front.lower).toBe(0)
      closed = true
      break
    }
  }
  expect(closed).toBe(true)
})
