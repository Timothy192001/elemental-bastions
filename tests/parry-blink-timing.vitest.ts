import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { dropGuard, makeGuard, stepGuard } from '../src/game/guard.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import * as settings from '../src/game/settings.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock, NO_CUE } from '../src/features/hero-facial-expressions/mood.ts'
import timing from '../src/features/parry-blink-timing/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const { update } = HeroFace.prototype
const { clear } = KitRunner.prototype
const dt = 1 / 60
let stop: () => void

beforeEach(() => {
  vi.spyOn(KitRunner.prototype, 'clear').mockImplementation(() => {})
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(HeroFace.prototype.update).toBe(update)
  expect(KitRunner.prototype.clear).toBe(clear)
})

function fighter() {
  const root = new Group()
  const clock = new FaceClock(26)
  // Run the real face update without any vertex buffers to upload.
  const face: HeroFace = Object.assign(Object.create(HeroFace.prototype), { root, clock, worn: [] })
  return { figure: { anim: { root } }, grd: makeGuard(), clock, face }
}

function setup() {
  const ctx = { phase: 'play' }
  stop = timing.mount!(ctx as FeatureContext) as () => void
  const a = fighter(), b = fighter()
  const units = [a, b]
  KitRunner.prototype.clear.call({ host: { units: () => units } } as unknown as KitRunner)
  const s = makeCaptainState()
  for (const f of units) {
    f.face.update(dt, s)
    f.clock['nextBlink'] = dt / 2
    stepGuard(f.grd, true, dt)
  }
  s.blocking = true
  return { a, b, s, ctx }
}

it.each([24, 30, 60, 120])('waits only for the active window at %i Hz', hz => {
  const { a, b, s } = setup()
  const frame = 1 / hz
  // One guard was tapped twice. The other has an extended window.
  for (const f of [a, b]) stepGuard(f.grd, false, frame)
  stepGuard(a.grd, true, frame)
  stepGuard(b.grd, true, frame, 0.06)
  expect(a.grd.parryT).toBeLessThan(b.grd.parryT)
  for (let i = 0; i < hz; i++) {
    for (const f of [a, b]) {
      const left = f.grd.parryT
      f.face.update(frame, s)
      expect(f.clock.blinks).toBe(left > 0 ? 0 : 1)
      expect(f.grd.parryT).toBe(left)
      stepGuard(f.grd, true, frame)
    }
  }
  expect(a.clock.blink).toBe(0)
  expect(b.clock.blink).toBe(0)
})

it('releases a pending blink on cancellation and never interrupts it on a new press', () => {
  const { a, s } = setup()
  a.face.update(dt, s)
  dropGuard(a.grd)
  s.blocking = false
  a.face.update(0, s)
  expect(a.clock.blinks).toBe(0)
  a.face.update(dt, s)
  stepGuard(a.grd, false, dt)
  stepGuard(a.grd, true, dt)
  s.blocking = true
  for (let i = 0; i < 5; i++) a.face.update(dt, s)
  expect(a.clock.blink).toBe(1)
  expect(a.clock.blinks).toBe(1)
})

it('lets a hit startle the defender immediately, without a second blink on release', () => {
  const { a, s } = setup()
  const cue = { ...NO_CUE, blows: 1 }
  a.face.update(dt, s, cue)
  expect(a.clock.mood).toBe('flinch')
  expect(a.clock.blinks).toBe(1)
  s.blocking = false
  for (let i = 0; i < 30; i++) a.face.update(dt, s, cue)
  expect(a.clock.blinks).toBe(1)
})

it('leaves unmatched faces and previews alone', () => {
  const { a, b, s, ctx } = setup()
  a.figure.anim.root = new Group()
  a.face.update(dt, s)
  expect(a.clock.blinks).toBe(1)
  ctx.phase = 'menu'
  b.face.update(dt, s)
  expect(b.clock.blinks).toBe(1)
})

it('respects reduced motion', () => {
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  const { a, s } = setup()
  a.face.update(dt, s)
  expect(a.clock.blinks).toBe(1)
})
