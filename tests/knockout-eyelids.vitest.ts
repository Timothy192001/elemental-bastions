import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { Eyes } from '../src/features/astra-face-realism/motion.ts'
import { FACE, FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/knockout-eyelids/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
let off: () => void
beforeEach(() => { off = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  off()
  expect(Performance.prototype.step).toBe(original)
})

function fighter(hz = 60, quiet = false) {
  const s = Object.assign(makeCaptainState(), { foeDist: 3 })
  const clock = new FaceClock(71)
  const eyes = new Eyes(71, 'earth')
  const face = new Performance()
  const dt = 1 / hz
  function tick(seconds = dt) {
    const w = clock.step(seconds, s)
    if (seconds > 0) eyes.step(clock, seconds, quiet)
    face.step(seconds, s, clock.mood, w, false, undefined, quiet, true)
    return face.weights.lid
  }
  for (let i = 0; i < hz; i++) tick()
  return { s, clock, face, tick, dt }
}

it.each([24, 30, 60, 120])('continues from the visible lids through a knockout at %i Hz', hz => {
  for (const cause of ['blink', 'hit', 'stun']) {
    const { s, clock, tick, face } = fighter(hz)
    if (cause === 'blink') clock['nextBlink'] = 0
    if (cause === 'hit') s.hits++
    if (cause === 'stun') s.stunned = true
    for (let i = 0; i < Math.round(0.084 * hz); i++) tick()
    let last = face.weights.lid
    expect(last).toBeGreaterThan(0.85)
    s.alive = false
    s.hits++
    for (let i = 0; i < hz; i++) {
      const lid = tick()
      expect(lid).toBeGreaterThanOrEqual(last)
      expect(lid).toBeLessThanOrEqual(1)
      expect(face.weights.lower).toBeLessThanOrEqual(1 - lid + 1e-9)
      last = lid
    }
    expect(last).toBeGreaterThan(0.999)
  }
})

it.each([false, true])('closes from a partial wince at the face clock rate through uneven frames, quiet=%s', quiet => {
  const { s, tick, face, clock } = fighter(60, quiet)
  s.stunned = true
  tick(0.06)
  const start = face.weights.lid
  expect(start).toBeGreaterThan(0.35)
  expect(start).toBeLessThan(1)
  s.alive = false
  const pose = { ...face.weights }
  tick(0)
  expect(face.weights).toEqual(pose)
  tick(0.018)
  const lid = tick(0.09)
  expect(lid).toBeCloseTo(1 - (1 - start) * Math.exp(-0.108 / FACE.into.out), 6)
  expect(lid).toBeLessThan(1)
  expect(face.weights.lower / (1 - lid)).toBeCloseTo(clock.weights.lower / (1 - clock.weights.lid), 6)
})

it('allows a normal blink to reopen and releases the same face on respawn', () => {
  const { s, clock, face, tick } = fighter()
  clock['nextBlink'] = 0
  tick()
  expect(tick(0.06)).toBe(1)
  expect(tick(0.10)).toBeLessThan(0.2)
  s.alive = false
  const first = tick()
  expect(first).toBeGreaterThan(0)
  expect(first).toBeLessThan(0.4)
  for (let i = 0; i < 60; i++) tick()
  expect(face.weights.lid).toBeGreaterThan(0.99)
  s.alive = true
  for (let i = 0; i < 30; i++) tick()
  expect(face.weights.lid).toBeLessThan(0.1)
})
