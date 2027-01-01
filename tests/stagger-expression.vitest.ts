import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { REACTION, TIME } from '../src/combat/hit-reactions/config.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { staggerTime } from '../src/game/hurt.ts'
import * as settings from '../src/game/settings.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/stagger-expression/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', paused: false } as FeatureContext
const original = FaceClock.prototype.step
let stop: () => void
beforeEach(() => { stop = plugin.mount!(ctx) as () => void })
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

function stagger(weight = 1.2) {
  const s = Object.assign(makeCaptainState(), { foeDist: 3, hitWeight: weight })
  const cue = { fight: true, won: false, blows: 0 }
  const clock = new FaceClock(13), face = new Performance()
  function tick(dt: number) {
    const w = clock.step(dt, s, cue)
    face.step(dt, s, clock.mood, w, false, undefined, false, true)
  }
  tick(1 / 60)
  s.hits++
  s.staggers++
  s.staggerLen = staggerTime(weight)
  s.staggered = s.stunned = true
  return { s, cue, clock, face, tick }
}

it.each([24, 30, 60, 120])('holds the wince through recoil then opens eyes before control returns at %i Hz', hz => {
  const { s, clock, face, tick } = stagger()
  Object.freeze(s)
  for (let i = 0; i / hz < s.staggerLen; i++) {
    tick(1 / hz)
    if (i / hz >= 0.2 && i / hz < TIME.medium) {
      expect(clock.mood).toBe('flinch')
      expect(face.weights.lid).toBeGreaterThan(0.98)
      expect(face.open).toBeGreaterThan(0.8)
    }
    if (i / hz > 0.73) {
      expect(clock.mood).toBe('focus')
      expect(face.weights.lid).toBeLessThan(0.2)
      expect(face.open).toBeLessThan(0.15)
      expect(face.weights.jaw).toBeGreaterThan(0.85)
    }
  }
  expect(s.stunned && s.staggered).toBe(true)
})

it.each(['hits', 'blows'])('respects hit-stop and a follow-up from %s', source => {
  const { s, clock, face, cue, tick } = stagger()
  for (let i = 0; i < 36; i++) tick(1 / 60)
  expect(clock.mood).toBe('focus')
  if (source === 'hits') s.hits++
  else cue.blows++
  const held = { ...face.weights }
  tick(0)
  expect(face.weights).toEqual(held)
  tick(0.01)
  tick(0.08)
  expect(clock.mood).toBe('flinch')
  expect(face.weights.lid).toBe(1)
  s.downT = 0
  tick(0.3)
  expect(clock.mood).toBe('flinch')
  s.alive = false
  tick(0.02)
  expect(clock.mood).toBe('out')
})

it('waits for footing and keeps the recovery local to the face that saw the hit', () => {
  const { s, clock, tick } = stagger()
  const other = new FaceClock(14)
  s.grounded = false
  tick(0.01)
  tick(0.45)
  expect(clock.mood).toBe('flinch')
  s.grounded = true
  tick(0.01)
  expect(clock.mood).toBe('focus')
  other.step(0.01, s)
  other.step(0.45, s)
  expect(other.mood).toBe('flinch')
  s.staggered = false
  tick(0.01)
  expect(clock.mood).toBe('flinch')
})

it('leaves launches, guard breaks and reduced motion alone', () => {
  const launch = stagger(REACTION.weight.launch)
  const guard = stagger()
  guard.s.hits = 0
  for (const f of [launch, guard]) {
    f.tick(0.01)
    f.tick(0.55)
    expect(f.clock.mood).toBe('flinch')
  }
  stop()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  stop = plugin.mount!(ctx) as () => void
  const quiet = stagger()
  quiet.tick(0.01)
  quiet.tick(0.55)
  expect(quiet.clock.mood).toBe('flinch')
})
