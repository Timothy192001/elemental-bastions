import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'
import { DRIVE } from '../src/game/motion-drive.ts'
import * as settings from '../src/game/settings.ts'
import { Eyes } from '../src/features/astra-face-realism/motion.ts'
import coverage from '../src/features/eye-blink-frame-coverage/register.ts'
import { FaceClock, NO_CUE } from '../src/features/hero-facial-expressions/mood.ts'
import timing from '../src/features/strike-blink-timing/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = FaceClock.prototype.step
const dt = 1 / 60
const ctx = { phase: 'play', mode: 'duel', element: 'fire' } as FeatureContext
let stop: () => void, undo: () => void

beforeEach(() => {
  undo = coverage.mount!(ctx) as () => void
  stop = timing.mount!(ctx) as () => void
})
afterEach(() => {
  stop()
  undo()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

function due() {
  const face = new FaceClock(26)
  const s = makeCaptainState()
  face.step(dt, s)
  face['nextBlink'] = dt / 2
  s.comboStep = 0
  s.comboDur = COMBOS.earth[0].dur
  return { face, s }
}

it('waits through each authored contact and starts once on the first recovery frame', () => {
  for (const chain of [...Object.values(COMBOS), [DRIVE.swing]]) {
    chain.forEach((hit, step) => {
      const { face, s } = due()
      s.comboStep = step
      s.comboDur = hit.dur
      for (s.comboT = 0; s.comboT < hit.hitAt; s.comboT += dt) face.step(dt, s)
      s.comboT = hit.hitAt
      face.step(dt, s)
      expect(face.blinks).toBe(0)
      s.comboT += dt
      face.step(0, s)
      expect(face.blinks).toBe(0)
      face.step(dt / 4, s)
      expect(face.blinks).toBe(1)
      for (let i = 0; i < 30; i++) face.step(dt, s)
      expect(face.blinks).toBe(1)
      expect(face.blink).toBe(0)
    })
  }
})

it.each([24, 30, 60, 120])('moves a seeded blink intact into recovery at %i Hz', hz => {
  const frame = 1 / hz
  const s = makeCaptainState()
  const face = new FaceClock(14)
  const eyes = new Eyes(14, 'air')
  const tick = () => {
    face.step(frame, s)
    eyes.step(face, frame, false)
    return face.weights.lid
  }
  const first = Math.ceil(face['nextBlink'] / frame)
  for (let i = 1; i < first; i++) tick()
  s.comboStep = 3
  const hit = COMBOS.air[3]
  s.comboDur = hit.dur
  for (s.comboT = 0; s.comboT <= hit.hitAt; s.comboT += frame) expect(tick()).toBeLessThan(0.3)
  expect(face.blinks).toBe(0)
  let peak = 0
  for (; s.comboT < hit.dur; s.comboT += frame) peak = Math.max(peak, tick())
  expect(peak).toBe(1)
  expect(face.weights.lid).toBeLessThan(0.3)
  expect(face.blinks).toBe(1)
})

it('keeps both sources of startle immediate and never queues a second blink', () => {
  for (const viaCue of [true, false]) {
    const { face, s } = due()
    face.step(dt, s)
    const cue = { ...NO_CUE }
    if (viaCue) cue.blows++
    else s.hits++
    face.step(dt, s, cue)
    expect(face.mood).toBe('flinch')
    expect(face.blinks).toBe(1)
    s.comboStep = -1
    for (let i = 0; i < 35; i++) face.step(dt, s, cue)
    expect(face.blinks).toBe(1)
  }
})

it('releases on interruption and leaves a blink in progress alone', () => {
  const { face, s } = due()
  face.step(dt, s)
  s.comboStep = -1
  face.step(dt, s)
  expect(face.blinks).toBe(1)
  s.comboStep = 0
  for (let i = 0; i < 5; i++) face.step(dt, s)
  expect(face.blink).toBe(1)
})

it('keeps unrecognized strikes, reduced motion and non-match clocks on their original schedule', () => {
  const { face, s } = due()
  s.comboDur = 0.99
  face.step(dt, s)
  expect(face.blinks).toBe(1)
  stop()
  stop = timing.mount!({ ...ctx, phase: 'menu' }) as () => void
  const preview = due()
  preview.face.step(dt, preview.s)
  expect(preview.face.blinks).toBe(1)
  stop()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  stop = timing.mount!(ctx) as () => void
  const quiet = due()
  quiet.face.step(dt, quiet.s)
  expect(quiet.face.blinks).toBe(1)
})
