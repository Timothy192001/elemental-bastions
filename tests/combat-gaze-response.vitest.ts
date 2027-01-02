import { readFileSync } from 'node:fs'
import type { Group, SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import { Eyes } from '../src/features/astra-face-realism/motion.ts'
import * as settings from '../src/game/settings.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import plugin from '../src/features/combat-gaze-response/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', mode: 'duel' } as FeatureContext
const original = FaceClock.prototype.step, pose = Eyes.prototype.step
let face: HeroFace | undefined
let scene: Group
let stop: () => void, undo: () => void, reset: () => void
beforeEach(async () => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const raw = readFileSync(new URL('../public/models/forge/fighters/fire.glb', import.meta.url))
  scene = (await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')).scene
  sculptHero(scene)
  keepParts(scene, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => scene.getObjectByName(n) as SkinnedMesh)))
  reset = realism.mount!(ctx) as () => void
  undo = tracking.mount!(ctx) as () => void
  stop = plugin.mount!(ctx) as () => void
})

afterEach(() => {
  face?.dispose()
  face = undefined
  stop()
  undo()
  reset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
  expect(Eyes.prototype.step).toBe(pose)
})

function fighter() {
  face = HeroFace.find(scene, 26)!
  const s = Object.assign(makeCaptainState(), { foeDist: 4, lookYaw: 0.5 })
  return { clock: face.clock, s }
}

it.each([30, 60, 120])('looks to the new side within 33 ms at %i Hz without overshooting', hz => {
  const { clock, s } = fighter()
  const dt = 1 / hz
  for (let i = 0; i < hz / 4; i++) clock.step(dt, s)
  expect(clock.weights.yaw).toBeGreaterThan(0.13)
  s.lookYaw = -0.5
  for (let i = 0; i < hz / 30; i++) clock.step(dt, s)
  expect(clock.weights.yaw).toBeLessThan(-0.05)
  const held = clock.weights.yaw
  expect(clock.step(0, s).yaw).toBe(held)
  for (let i = 0; i < hz / 4; i++) {
    const yaw = clock.step(dt, s).yaw
    expect(yaw).toBeLessThan(-0.05)
    expect(yaw).toBeGreaterThanOrEqual(-0.17)
  }
  // When the head catches up the eyes return to centre.
  scene.getObjectByName('Armature')!.rotation.y = s.lookYaw
  for (let i = 0; i < hz / 10; i++) clock.step(dt, s)
  expect(Math.abs(clock.weights.yaw)).toBeLessThan(0.03)
})

it('keeps the two fighters independent on one reused input and leaves a hit blink closed', () => {
  const { clock, s } = fighter()
  const other = HeroFace.find(scene, 26)!
  try {
    for (let i = 0; i < 10; i++) {
      s.lookYaw = 0.5
      clock.step(1 / 60, s)
      s.lookYaw = -0.5
      other.clock.step(1 / 60, s)
    }
    expect(clock.weights.yaw).toBeGreaterThan(0.13)
    expect(other.clock.weights.yaw).toBeLessThan(-0.13)
    s.hits++
    Object.freeze(s)
    for (let i = 0; i < 5; i++) clock.step(1 / 60, s)
    expect(clock.mood).toBe('flinch')
    expect(clock.weights.lid).toBe(1)
    expect(Math.abs(clock.weights.yaw)).toBeLessThan(0.03)
  } finally {
    other.dispose()
  }
})

it('preserves idle eye motion and drops the turn during evasions and defeat', () => {
  const { clock, s } = fighter()
  const idle = new FaceClock(26)
  const eyes = new Eyes(26, 'fire')
  const tick = () => {
    clock.step(1 / 60, s)
    idle.step(1 / 60, s)
    eyes.step(idle, 1 / 60, false)
  }
  s.foeDist = Infinity
  for (let i = 0; i < 30; i++) {
    tick()
    expect(clock.weights.yaw).toBe(idle.weights.yaw)
  }
  s.foeDist = 3
  tick()
  expect(clock.weights.yaw).toBeGreaterThan(idle.weights.yaw + 0.07)
  s.dodging = true
  tick()
  expect(clock.weights.yaw).toBe(idle.weights.yaw)
  s.dodging = false
  s.alive = false
  tick()
  expect(clock.weights.yaw).toBe(0)
})

it('respects reduced motion', () => {
  stop()
  undo()
  reset()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  reset = realism.mount!(ctx) as () => void
  undo = tracking.mount!(ctx) as () => void
  stop = plugin.mount!(ctx) as () => void
  const { clock, s } = fighter()
  for (let i = 0; i < 15; i++) expect(clock.step(1 / 60, s).yaw).toBe(0)
})

it.each([30, 60, 120])('holds aim across the close-range threshold at %i Hz', hz => {
  const { clock, s } = fighter()
  const dt = 1 / hz
  s.charging = true
  s.foeDist = 11
  s.lookYaw = 0.095
  for (let i = 0; i < hz / 2; i++) clock.step(dt, s)
  const held = clock.weights.yaw
  expect(Math.abs(held - s.lookYaw)).toBeLessThan(0.025)
  for (const distance of [9.01, 9, 8.99, 9.01, 8.99, 12]) {
    s.foeDist = distance
    expect(Math.abs(clock.step(dt, s).yaw - held)).toBeLessThan(0.01)
  }
  s.lookYaw = -0.5
  for (let i = 0; i < hz / 30; i++) clock.step(dt, s)
  expect(clock.weights.yaw).toBeLessThan(-0.05)
  const frozen = clock.weights.yaw
  expect(clock.step(0, s).yaw).toBe(frozen)
})

it('fades the held turn at the edge of sight and ignores the camera after target loss', () => {
  const { clock, s } = fighter()
  const idle = new FaceClock(26)
  const eyes = new Eyes(26, 'fire')
  const turn = (distance: number) => {
    s.foeDist = distance
    for (let i = 0; i < 30; i++) {
      idle.step(1 / 60, s)
      eyes.step(idle, 1 / 60, false)
      clock.step(1 / 60, s)
    }
    return clock.weights.yaw - idle.weights.yaw
  }
  s.blocking = true
  s.lookYaw = 0.12
  expect(turn(12)).toBeCloseTo(0.12, 3)
  expect(turn(13.5)).toBeCloseTo(0.06, 3)
  expect(turn(15)).toBeCloseTo(0, 3)
  s.lookYaw = -0.6
  expect(turn(Infinity)).toBeCloseTo(0, 3)
})

it('leaves idle glances alone and releases a ranged cast gradually', () => {
  const { clock, s } = fighter()
  s.foeDist = 11
  const idle = new FaceClock(26)
  const eyes = new Eyes(26, 'fire')
  const tick = () => {
    idle.step(1 / 60, s)
    eyes.step(idle, 1 / 60, false)
    return clock.step(1 / 60, s).yaw - idle.weights.yaw
  }
  for (let i = 0; i < 30; i++) expect(tick()).toBe(0)
  s.cast = 'bolt'
  tick()
  s.cast = ''
  for (let i = 0; i < 60; i++) tick()
  expect(tick()).toBeGreaterThan(0.13)
  for (let i = 0; i < 60 && clock.mood === 'focus'; i++) tick()
  expect(clock.mood).toBe('calm')
  expect(tick()).toBeGreaterThan(0.02)
  for (let i = 0; i < 30; i++) tick()
  expect(tick()).toBe(0)
})
