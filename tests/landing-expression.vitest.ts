import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import landing from '../src/features/landing-expression/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { isDodging, makeMoveState, stepMove } from '../src/game/move.ts'
import * as settings from '../src/game/settings.ts'

const original = FaceClock.prototype.step
let stop: () => void
let change: (s: settings.Settings) => void

beforeEach(() => {
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    change = fn
    return () => {}
  })
  stop = landing.mount!({ phase: 'play' } as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

function pair() {
  const state = Object.assign(makeCaptainState(), { grounded: false, height: 0.4, vy: -14 })
  const face = new FaceClock(42), control = new FaceClock(42)
  function tick(dt = 1 / 60) {
    const w = face.step(dt, state)
    const ref = original.call(control, dt, state)
    expect(w.yaw).toBe(ref.yaw)
    expect(w.pitch).toBe(ref.pitch)
    return w.press - ref.press
  }
  return { state, face, control, tick }
}

// Let the real movement rules choose the landing. Do not expose its kind
// to the face until the fighter actually touches the ground.
function drop(height: number, speed: number, hz: number) {
  const { state, tick } = pair()
  const body = Object.assign(makeMoveState(), { y: height, grounded: false, vx: speed })
  const intent = { wantX: speed, wantZ: 0, faceX: 1, faceZ: 0, jump: false, dodge: false }
  const dt = 1 / hz
  let lead = 0, last = 0
  for (let i = 0; i < 2 * hz; i++) {
    stepMove(body, intent, dt)
    Object.assign(state, { height: body.y, vy: body.vy, grounded: body.grounded, speed, dodging: isDodging(body),
      landKind: body.landKind, landImpact: body.landImpact })
    const amount = tick(dt)
    if (body.grounded) {
      // The renderer missed the one-tick landed flag.
      for (let n = 0; n < hz / 2; n++) tick(dt)
      expect(tick(dt)).toBe(0)
      return { kind: body.landKind, lead, last, contact: amount }
    }
    if (amount > 0) lead += dt
    last = amount
  }
  throw Error('No touchdown')
}

it.each([24, 60, 120])('braces just before impact and continues into compression at %i Hz', hz => {
  const hard = drop(2, 0, hz), heavy = drop(9, 0, hz)
  expect(hard.kind).toBe('hard')
  expect(heavy.kind).toBe('heavy')
  for (const fall of [hard, heavy]) {
    expect(fall.lead).toBeGreaterThan(0.08)
    expect(fall.lead).toBeLessThanOrEqual(0.17)
    expect(fall.last).toBeGreaterThan(0.15)
    expect(fall.contact).toBeGreaterThanOrEqual(fall.last)
  }
  expect(heavy.last).toBeGreaterThan(hard.last)
})

it.each([[0.5, 0, 'soft'], [2, 7, 'runout'], [6, 7, 'roll']] as const)(
  'leaves a %s m fall at %s m/s alone for a %s landing', (height, speed, kind) => {
    expect(drop(height, speed, 60)).toEqual({ kind, lead: 0, last: 0, contact: 0 })
  },
)

it('keeps full blinks shut and freezes with the body', () => {
  const { face, control, tick } = pair()
  let shut = false
  for (let i = 0; i < 360; i++) {
    tick()
    if (control.weights.lid === 1) {
      expect(face.weights.lid).toBe(1)
      expect(face.weights.lower).toBe(0)
      shut = true
    }
  }
  expect(shut).toBe(true)
  const held = { ...face.weights }
  tick(0)
  expect(face.weights).toEqual(held)
})

it('drops anticipation on a new jump, air dodge, flight, hit or reduced motion', () => {
  const { state, tick } = pair()
  expect(tick()).toBeGreaterThan(0)
  state.vy = 5
  expect(tick()).toBe(0)
  state.vy = -14
  state.dodging = true
  expect(tick()).toBe(0)
  state.dodging = false
  state.flying = 'glide'
  expect(tick()).toBe(0)
  state.flying = ''
  state.stunned = true
  expect(tick()).toBe(0)
  state.stunned = false
  expect(tick()).toBeGreaterThan(0)
  change({ ...settings.getSettings(), reduceMotion: true })
  expect(tick()).toBe(0)
})

it('uses the current dive and the actual touchdown even when two faces share input', () => {
  const { state, tick } = pair()
  state.landKind = 'heavy'
  state.speed = 7
  expect(tick()).toBe(0)
  state.pounding = true
  expect(tick()).toBeGreaterThan(0.3)

  // The other fighter's first visible pose is the landing itself.
  const other = new FaceClock(42)
  state.pounding = false
  state.grounded = state.landed = true
  state.height = state.vy = 0
  expect(tick()).toBeGreaterThan(other.step(1 / 60, state).press)
  state.landed = false
  for (let i = 0; i < 30; i++) tick()
  expect(tick()).toBe(0)
})
