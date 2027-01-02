import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { KIT } from '../src/game/kit.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'
import { POUND, poundSpeed } from '../src/game/pound-pose.ts'
import { TECH } from '../src/game/techniques.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import cast from '../src/features/cast-effort/register.ts'
import plugin from '../src/features/ground-pound-exhale/register.ts'
import gaze from '../src/features/ground-pound-gaze/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import landing from '../src/features/landing-expression/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
const ctx = { phase: 'play' } as FeatureContext
let cleanup: (() => void)[]
beforeEach(() => {
  cleanup = [cast, plugin, gaze, landing].map(p => p.mount!(ctx) as () => void)
})
afterEach(() => {
  for (const off of cleanup.reverse()) off()
  expect(Performance.prototype.step).toBe(original)
})

function dive() {
  const s = makeCaptainState()
  s.grounded = false
  s.pounding = true
  s.height = 3
  s.cast = TECH.clip.quake
  s.castLead = TECH.lead.quake
  const clock = new FaceClock(13)
  const face = new Performance()
  function frame(dt: number) {
    const w = clock.step(dt, s)
    face.step(dt, s, clock.mood, w, false, undefined, false, true)
    s.cast = ''
  }
  return { s, face, frame }
}

it.each([24, 30, 60, 120])('times one release to touchdown from different heights at %i Hz', hz => {
  for (const height of [KIT.pound.minHeight + 0.1, 3, 8]) {
    const { s, face, frame } = dive()
    const dt = 1 / hz
    const mv = Object.assign(makeMoveState(), { grounded: false, y: height })
    const intent = { wantX: 0, wantZ: 0, faceX: 0, faceZ: 1, jump: false, dodge: false }
    let releases = 0
    for (let i = 1; i <= hz; i++) {
      mv.vy = poundSpeed(i * dt, KIT.pound.dive)
      stepMove(mv, intent, dt)
      s.vy = mv.vy
      s.height = mv.y
      s.grounded = mv.grounded
      s.pounding = !mv.grounded
      if (s.grounded) s.landKind = 'heavy'
      const before = face.open
      frame(dt)
      if (face.open > 0.1 && before <= 0.1) releases++
      if (mv.grounded) break
      expect(face.open).toBeLessThan(0.7)
      if (i * dt >= POUND.coil * 0.65 && (mv.vy >= 0 || mv.y > -mv.vy * POUND.drop)) {
        expect(face.weights.press).toBeCloseTo(1)
        expect(face.open).toBe(0)
        expect(face.weights.pitch).toBeCloseTo(-0.12)
      }
    }
    expect(s.grounded).toBe(true)
    expect(face.open).toBeGreaterThan(0.8)
    expect(face.weights.press).toBe(0)
    expect(face.weights.stretch).toBeGreaterThan(0.85)
    frame(0)
    expect(face.open).toBeGreaterThan(0.8)
    for (let i = 0; i < hz / 2; i++) {
      s.landed = i < 2
      const before = face.open
      frame(dt)
      expect(face.open).toBeLessThanOrEqual(before)
    }
    expect(face.open).toBe(0)
    expect(releases).toBe(1)
  }
})

it('preserves a blink and keeps the dive with its own face on shared input', () => {
  const { s, face } = dive()
  const other = new Performance()
  const w = Object.freeze({ ...new FaceClock(13).step(1, s), lid: 1, lower: 0 })
  const cue = s.cast
  face.step(0.05, s, 'focus', w, false, undefined, false, true)
  expect(s.cast).toBe(cue)
  expect(face.weights.lid).toBe(1)
  Object.assign(s, { cast: '', pounding: false, grounded: true, landKind: 'heavy' })
  for (const p of [other, face]) p.step(0.02, s, 'focus', w, false, undefined, false, true)
  expect(other.open).toBe(0)
  expect(face.open).toBeGreaterThan(0.8)
  expect(face.weights.lid).toBe(1)
})

it.each(['quiet', 'flinch', 'soft', 'cancel', 'combo', 'cast'])('yields to %s without replaying the impact', reason => {
  const { s, face, frame } = dive()
  frame(0.05)
  frame(0.05)
  s.pounding = false
  s.grounded = reason !== 'cancel'
  s.landKind = reason === 'soft' ? 'soft' : 'heavy'
  if (reason === 'combo') s.comboStep = 0
  if (reason === 'cast') s.cast = TECH.clip.quake
  const w = new FaceClock(13).step(1, s)
  const control = new Performance()
  const args: Parameters<Performance['step']> = [
    0.02, s, reason === 'flinch' ? 'flinch' : 'focus', w, false, undefined, reason === 'quiet', true,
  ]
  original.call(control, ...args)
  face.step(...args)
  expect(face.open).toBe(control.open)
  expect(face.weights.press).toBe(control.weights.press)
  Object.assign(s, { grounded: true, landKind: 'heavy', comboStep: -1, cast: '' })
  frame(0.02)
  expect(face.open).toBeLessThan(0.8)
})
