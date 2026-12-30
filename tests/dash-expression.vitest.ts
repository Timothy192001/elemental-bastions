import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { makeMoveState, MOVE, stepMove } from '../src/game/move.ts'
import { DASH_FX } from '../src/game/punch-fx.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import plugin from '../src/features/dash-expression/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
const ctx = { phase: 'play', paused: false }
let stop: () => void
beforeEach(() => {
  ctx.phase = 'play'
  ctx.paused = false
  stop = plugin.mount!(ctx as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  expect(Performance.prototype.step).toBe(original)
})

function fighter() {
  const s = Object.assign(makeCaptainState(), { foeDist: 2 })
  const w = Object.freeze({ ...new FaceClock(21).step(1, s), yaw: 0.13, pitch: -0.06 })
  return { s, w, face: new Performance() }
}

it.each([24, 30, 60, 120])('braces before one exhale on the movement clock at %i Hz', hz => {
  for (const mode of ['forward', 'back', 'air', 'charge']) {
    const { s, w, face } = fighter()
    const mv = makeMoveState()
    if (mode === 'air') { mv.y = 3; mv.grounded = false }
    if (mode === 'charge') mv.vz = MOVE.chargeFrom + 1
    const dt = 1 / hz
    let peak = 0, at = 0, breaths = 0, press = 0
    for (let i = 0; i < hz; i++) {
      const charge = mode === 'charge'
      stepMove(mv, {
        faceX: 0, faceZ: 1, wantX: 0, wantZ: 0, jump: false,
        dash: !charge && i === 0, dashBack: mode === 'back', dodge: charge && i === 0, slide: charge, charge,
      }, dt)
      s.grounded = mv.grounded
      s.speed = Math.abs(mv.vz)
      s.dashT = mv.charging ? mv.slideT : mv.dashT
      s.dashBack = mv.dashBack
      const was = face.open
      face.step(dt, s, 'focus', w, false, undefined, false, true)
      if (s.dashT >= 0 && s.dashT < DASH_FX.burst / 2) press = Math.max(press, face.weights.press)
      if (face.open > 0.15 && was <= 0.15) breaths++
      if (face.open > peak) { peak = face.open; at = s.dashT }
      expect(face.weights.yaw).toBe(w.yaw)
      expect(face.weights.pitch).toBe(w.pitch)
    }
    expect(press).toBeGreaterThan(0.97)
    expect(breaths).toBe(1)
    expect(Math.abs(at - DASH_FX.burst)).toBeLessThan(dt)
    expect(peak).toBeCloseTo(mode === 'back' ? 0.283 : 0.36, 1)
    expect(face.open).toBeLessThan(0.001)
  }
})

it('squints more against the front plume, keeps full blinks and holds at hit-stop', () => {
  const { face, s, w } = fighter()
  s.dashT = DASH_FX.burst / 3
  face.step(0.02, s, 'calm', w, false, undefined, false, false)
  const forward = face.weights.lid
  s.dashBack = true
  face.step(0.02, s, 'calm', w, false, undefined, false, false)
  expect(face.weights.lid).toBeGreaterThan(forward)
  face.step(0.02, s, 'focus', { ...w, lid: 1, lower: 0 }, false, undefined, false, true)
  expect(face.weights).toMatchObject({ lid: 1, lower: 0 })
  const held = { ...face.weights }
  s.dashT = DASH_FX.burst
  face.step(0, s, 'focus', w, false, undefined, false, true)
  expect(face.weights).toEqual(held)
  expect(face.open).toBe(0)
})

it('does not queue a release after a dash jump', () => {
  const { s, w, face } = fighter()
  const mv = makeMoveState()
  const dt = 1 / 60
  const intent = { faceX: 0, faceZ: 1, wantX: 0, wantZ: 0, jump: false, dodge: false, dash: true }
  for (let i = 0; i < 20 && mv.dashT < MOVE.dashJumpCancel; i++) {
    stepMove(mv, intent, dt)
    intent.dash = false
    s.dashT = mv.dashT
    face.step(dt, s, 'focus', w, false, undefined, false, true)
  }
  expect(mv.dashT).toBeGreaterThanOrEqual(MOVE.dashJumpCancel)
  stepMove(mv, { ...intent, jump: true }, dt)
  expect(mv.jumped).toBe(true)
  s.grounded = mv.grounded
  s.dashT = mv.dashT
  expect(s.dashT).toBe(-1)
  const before = face.open
  face.step(dt, s, 'focus', w, false, undefined, false, true)
  expect(face.open).toBeLessThan(before)
  expect(face.weights.press).toBe(w.press)
})

it.each(['sprint', 'counter', 'cast', 'guard', 'dodge', 'charging', 'hit', 'win', 'paused', 'menu', 'quiet'])(
  'leaves the original face intact during %s', reason => {
    const { face, s, w } = fighter()
    s.dashT = reason === 'sprint' ? -1 : DASH_FX.burst
    s.speed = 8
    if (reason === 'counter') s.comboStep = 1
    s.blocking = reason === 'guard'
    s.dodging = reason === 'dodge'
    s.charging = reason === 'charging'
    ctx.paused = reason === 'paused'
    if (reason === 'menu') ctx.phase = 'menu'
    const control = new Performance()
    const args: Parameters<Performance['step']> = [
      0.05, s, reason === 'hit' ? 'flinch' : reason === 'win' ? 'smirk' : 'focus',
      w, reason === 'cast', undefined, reason === 'quiet', true,
    ]
    original.call(control, ...args)
    face.step(...args)
    expect(face).toEqual(control)
  },
)
