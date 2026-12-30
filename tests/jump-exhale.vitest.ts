import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { makeMoveState, MOVE, stepMove } from '../src/game/move.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/jump-exhale/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
let stop: () => void
beforeEach(() => { stop = plugin.mount!({ phase: 'play' } as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Performance.prototype.step).toBe(original)
})

function fighter() {
  const s = Object.assign(makeCaptainState(), { foeDist: 3 })
  const w = Object.freeze({ ...new FaceClock(9).step(1, s), yaw: 0.15, pitch: -0.08 })
  return { s, w, face: new Performance() }
}

it.each([24, 30, 60, 120])('braces on the crouch and exhales once per push at %i Hz', hz => {
  const { s, w, face } = fighter()
  const dt = 1 / hz
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 0, faceX: 0, faceZ: 1, jump: false, dodge: false }
  let press = 0, first = 0, boost = 0, breaths = 0
  for (let i = 0; i < hz * 2; i++) {
    intent.jump = i === 0 || i === Math.round(0.55 * hz)
    stepMove(mv, intent, dt)
    s.crouching = mv.crouchT >= 0
    s.grounded = mv.grounded
    s.jumped = mv.jumped
    s.doubleJumped = mv.doubleJumped
    s.vy = mv.vy
    const shut = face.open < 0.15
    face.step(dt, s, 'focus', w, false, undefined, false, true)
    if (s.crouching) press = Math.max(press, face.weights.press)
    if (shut && face.open >= 0.15) breaths++
    if (mv.airJumpsUsed) boost = Math.max(boost, face.open)
    else first = Math.max(first, face.open)
    expect(face.weights.yaw).toBe(w.yaw)
    expect(face.weights.pitch).toBe(w.pitch)
    if (s.vy < -2) {
      expect(face.open).toBeLessThan(0.05)
      expect(face.weights.press).toBeCloseTo(w.press)
    }
  }
  expect(press).toBeGreaterThan(0.95)
  expect(first).toBeGreaterThan(0.3)
  expect(boost).toBeGreaterThan(first + 0.1)
  expect(boost).toBeLessThan(0.65)
  expect(breaths).toBe(2)
  expect(face.weights).toEqual(w)
})

it('reads a missed launch after a crouch without mistaking another fighter’s rise for a jump', () => {
  const { s, w, face } = fighter()
  const other = new Performance()
  s.crouching = true
  face.step(0.06, s, 'focus', w, false, undefined, false, true)
  s.crouching = s.grounded = false
  s.vy = MOVE.jumpSpeed - 0.09 * MOVE.gravity
  for (const f of [face, other]) f.step(0.04, s, 'focus', w, false, undefined, false, true)
  expect(face.open).toBeGreaterThan(0.3)
  expect(other.open).toBe(0)
  expect(other.weights).toEqual(w)
})

it('preserves full eyelid closure and freezes the whole expression through hit-stop', () => {
  const { s, w, face } = fighter()
  Object.assign(s, { grounded: false, doubleJumped: true, vy: MOVE.doubleJumpSpeed - 2 })
  face.step(0.08, s, 'calm', { ...w, lid: 1, lower: 0 }, false, undefined, false, false)
  expect(face.open).toBeGreaterThan(0.4)
  expect(face.weights).toMatchObject({ lid: 1, lower: 0 })
  const held = { ...face.weights }
  const open = face.open
  s.grounded = true
  face.step(0, s, 'flinch', w, false, undefined, false, false)
  expect(face.open).toBe(open)
  expect(face.weights).toEqual(held)
})

it.each(['quiet', 'cast', 'hit', 'roll', 'flight', 'dive', 'flip', 'guard', 'combo'])('yields to %s without replaying the jump', reason => {
  const { s, w, face } = fighter()
  const control = new Performance()
  s.grounded = false
  s.jumped = true
  s.vy = MOVE.jumpSpeed - 1
  if (reason === 'roll') s.dodging = true
  if (reason === 'flight') s.flying = 'glide'
  if (reason === 'dive') s.pounding = true
  if (reason === 'flip') s.flipped = true
  if (reason === 'guard') s.blocking = true
  if (reason === 'combo') s.comboStep = 0
  const args: Parameters<Performance['step']> = [0.04, s, reason === 'hit' ? 'flinch' : 'focus', w, reason === 'cast', undefined, reason === 'quiet', true]
  face.step(...args)
  original.call(control, ...args)
  expect(face).toEqual(control)
  Object.assign(s, makeCaptainState(), { grounded: false, vy: MOVE.jumpSpeed - 2 })
  face.step(0.04, s, 'focus', w, false, undefined, false, true)
  original.call(control, 0.04, s, 'focus', w, false, undefined, false, true)
  expect(face).toEqual(control)
})

it.each(['hit', 'cast'])('hands an active boost to a %s and never resumes the old effort', reason => {
  const { s, w, face } = fighter()
  s.grounded = false
  s.doubleJumped = true
  s.vy = MOVE.doubleJumpSpeed - 2
  face.step(0.08, s, 'focus', w, false, undefined, false, true)
  expect(face.open).toBeGreaterThan(0.4)
  const control = new Performance()
  Object.assign(control, face, { weights: { ...face.weights } })
  s.doubleJumped = false
  for (let i = 0; i < 5; i++) {
    const args: Parameters<Performance['step']> = [
      1 / 60, s, i === 0 && reason === 'hit' ? 'flinch' : 'focus', w,
      i === 0 && reason === 'cast', undefined, false, true,
    ]
    original.call(control, ...args)
    face.step(...args)
    expect(face).toEqual(control)
    s.vy -= MOVE.gravity / 60
  }
})
