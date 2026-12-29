import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { REACT } from '../src/game/react.ts'
import * as settings from '../src/game/settings.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import plugin from '../src/features/blocked-strike-expression/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = FaceClock.prototype.step
let stop: () => void
let change: (s: settings.Settings) => void
beforeEach(() => {
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    change = fn
    return () => {}
  })
  stop = plugin.mount!({ phase: 'play' } as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

function fight() {
  const s = Object.assign(makeCaptainState(), { foeDist: 1.6, recoils: 3 })
  const face = new FaceClock(12)
  for (let i = 0; i < 30; i++) face.step(1 / 60, s)
  s.recoils++
  s.stunned = true
  return { face, s }
}

it.each([24, 60, 120])('squints through recoil and releases at %i Hz', hz => {
  const { face, s } = fight()
  const control = new FaceClock(12)
  const free = { ...s, stunned: false }
  for (let i = 0; i < 30; i++) original.call(control, 1 / 60, free)
  const pose = new Performance()
  const input = Object.freeze(s)
  let peak = 0
  for (let i = 0; i / hz < REACT.recoil.stun; i++) {
    const w = face.step(1 / hz, input)
    const base = original.call(control, 1 / hz, free)
    pose.step(1 / hz, input, face.mood, w, false, undefined, false, true)
    expect(face.mood).toBe('focus')
    expect(w.yaw).toBe(base.yaw)
    expect(w.pitch).toBe(base.pitch)
    expect(w.inner).toBeLessThan(base.inner)
    expect(pose.weights.lid).toBeLessThan(0.4)
    peak = Math.max(peak, w.lid - base.lid)
    const held = { ...w }
    expect(face.step(0, input)).toEqual(held)
  }
  expect(peak).toBeGreaterThan(0.18)
  expect(face.step(1 / hz, free)).toEqual(original.call(control, 1 / hz, free))
})

it('tracks each face separately and never hides a longer stun or a counter reset', () => {
  const { face, s } = fight()
  const other = new FaceClock(12)
  other.step(0.02, s)
  face.step(0.02, s)
  expect(other.mood).toBe('flinch')
  expect(face.mood).toBe('focus')
  face.step(REACT.recoil.stun, s)
  expect(face.mood).toBe('flinch')
  s.recoils = 0
  face.step(0.02, s)
  expect(face.mood).toBe('flinch')
})

it('gives real damage, stagger and defeat priority even on the same frame', () => {
  for (const change of [{ hits: 1 }, { hurt: true }, { downT: 0 }, { staggered: true }, { alive: false }]) {
    const { face, s } = fight()
    face.step(0.02, Object.assign(s, change))
    expect(face.mood).toBe(s.alive ? 'flinch' : 'out')
  }
  const { face, s } = fight()
  face.step(0.02, s)
  face.step(0.02, s, { blows: 1, won: false, fight: true })
  expect(face.mood).toBe('flinch')
})

it('keeps natural blink closure and respects reduced motion without replay', () => {
  const { face, s } = fight()
  face['nextBlink'] = 0
  face.step(0.02, s)
  const w = face.step(0.08, s)
  expect(w.lid).toBe(1)
  expect(w.lower).toBe(0)
  change({ ...settings.getSettings(), reduceMotion: true })
  face.step(0.01, s)
  expect(face.mood).toBe('flinch')
  change({ ...settings.getSettings(), reduceMotion: false })
  face.step(0.01, s)
  expect(face.mood).toBe('flinch')
})
