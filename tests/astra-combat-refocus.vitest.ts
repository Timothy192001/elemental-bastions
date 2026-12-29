import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { animateWithReactions, reactionOf } from '../src/combat/hit-reactions/index.ts'
import { makeCaptainState, type CaptainAnimator, type CaptainState } from '../src/game/captain.ts'
import { downTime, REACT } from '../src/game/react.ts'
import * as settings from '../src/game/settings.ts'
import plugin from '../src/features/astra-combat-refocus/register.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = {} as FeatureContext
const original = FaceClock.prototype.step
const rise = REACT.down.fall + REACT.down.lie
let stop: () => void
beforeEach(() => { stop = plugin.mount!(ctx) as () => void })
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

it.each([24, 30, 60, 120])('opens the eyes and releases the jaw during both get-ups at %i Hz', hz => {
  for (const element of ['earth', 'air'] as const) {
    const s = Object.assign(makeCaptainState(), { foeDist: 3, hitWeight: 1 })
    const clock = new FaceClock(71), face = new Performance()
    const root = new Group()
    const animator = {
      motion: {},
      update(dt: number, body: CaptainState) {
        const t = body.downT
        const w = clock.step(dt, body)
        face.step(dt, body, clock.mood, w, false, undefined, false, true)
        expect(body.downT).toBe(t)
      },
    } as unknown as CaptainAnimator
    const pose = () => animateWithReactions(animator, root, 1 / hz, s, { x: 0, z: 0 }, () => element, null)
    pose()
    s.stunned = true
    s.hits++
    for (let i = 0; i < downTime() * hz; i++) {
      s.downT = i / hz
      pose()
      expect(s.stunned).toBe(true)
      expect(s.downT).toBe(i / hz)
      if (s.downT >= 0.25 && s.downT < rise) {
        expect(face.weights.lid).toBeGreaterThan(0.98)
        expect(face.open).toBeGreaterThan(0.8)
      }
      if (s.downT >= rise + 0.4) {
        expect(clock.mood).toBe('focus')
        expect(face.weights.lid).toBeLessThan(0.25)
        expect(face.open).toBeLessThan(0.15)
      }
    }
    expect(reactionOf(animator)?.getUp).toBe(element === 'earth' ? 'roll' : 'kipup')
  }
})

it('keeps a fresh hit, hit-stop, a second fall and defeat in charge of the face', () => {
  const s = Object.assign(makeCaptainState(), { downT: rise, stunned: true, foeDist: 2 })
  const clock = new FaceClock(13)
  clock.step(0.1, s)
  expect(clock.mood).toBe('focus')
  s.hits++
  const held = { ...clock.weights }
  expect(clock.step(0, s)).toEqual(held)
  clock.step(0.03, s)
  expect(clock.mood).toBe('flinch')
  expect(clock.step(0.08, s).lid).toBe(1)
  clock.step(0.25, s)
  expect(clock.mood).toBe('focus')
  s.downT = 0
  clock.step(0.03, s)
  expect(clock.mood).toBe('flinch')
  s.downT = rise
  s.alive = false
  clock.step(0.03, s)
  expect(clock.mood).toBe('out')
})

it('keeps the roll window local to each face and bounded by the get-up', () => {
  const a = new FaceClock(1), b = new FaceClock(2)
  const s = Object.assign(makeCaptainState(), { stunned: true, foeDist: 2, downT: rise - 0.02 })
  a.step(0.02, s)
  s.downT = -1
  a.step(0.02, s)
  b.step(0.02, s)
  expect(a.mood).toBe('focus')
  expect(b.mood).toBe('flinch')
  for (let i = 0; i < 40; i++) a.step(0.02, s)
  expect(a.mood).toBe('flinch')
})

it('preserves a stagger and respects reduced motion', () => {
  const clock = new FaceClock(9)
  const s = Object.assign(makeCaptainState(), { downT: rise, stunned: true, staggered: true, foeDist: 2 })
  clock.step(0.02, s)
  expect(clock.mood).toBe('flinch')
  stop()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  stop = plugin.mount!(ctx) as () => void
  s.staggered = false
  clock.step(0.02, s)
  expect(clock.mood).toBe('flinch')
})
