import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { hitSide } from '../src/game/react.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import plugin from '../src/features/directional-wince/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Performance.prototype.step).toBe(original)
})

function fighter() {
  const s = makeCaptainState()
  const clock = new FaceClock(17)
  const face = new Performance()
  const baseline = new Performance()
  const cue = { fight: true, won: false, blows: 0 }
  function tick(dt: number, quiet = false) {
    const w = clock.step(dt, s, cue)
    original.call(baseline, dt, s, clock.mood, w, false, undefined, quiet, true)
    face.step(dt, s, clock.mood, w, false, undefined, quiet, true)
    return baseline.weights.smileL - face.weights.smileL - (baseline.weights.smileR - face.weights.smileR)
  }
  return { s, face, baseline, tick, cue }
}

it.each([24, 30, 60, 120])('mirrors side hits at %i Hz and leaves blinks, gaze and jaw intact', hz => {
  const a = fighter(), b = fighter()
  for (const f of [a, b]) {
    f.tick(1 / hz)
    f.s.hitSide = hitSide(0, f === a ? 1 : -1, 0)
    f.s.hitWeight = 2.5
    f.s.hits++
  }
  let peak = 0
  for (let i = 0; i < hz / 2; i++) {
    const pull = a.tick(1 / hz)
    expect(b.tick(1 / hz)).toBeCloseTo(-pull, 10)
    peak = Math.max(peak, pull)
    const w = a.face.weights
    expect(w).toEqual({ ...a.baseline.weights, smileL: w.smileL })
    expect(a.face.open).toBe(a.baseline.open)
  }
  expect(peak).toBeGreaterThan(0.45)
  expect(peak).toBeLessThanOrEqual(0.48)
  expect(a.face.weights).toEqual(a.baseline.weights)
})

it('reads a light contact once even when its counter is hidden and holds through hit-stop', () => {
  const { s, tick, face } = fighter()
  tick(0.02)
  s.hitSide = 'right'
  s.hitWeight = 0
  s.hurt = true
  expect(tick(0.06)).toBeCloseTo(-0.24)
  const held = { ...face.weights }
  s.hitSide = 'left'
  tick(0)
  expect(face.weights).toEqual(held)
  expect(tick(0.06)).toBeLessThan(0)
  expect(tick(0.07)).toBe(0)
  expect(tick(0.03)).toBe(0)
})

it('takes over smoothly when the next blow comes from the other side', () => {
  const { s, tick } = fighter()
  tick(0.03)
  s.hitWeight = 1
  s.hitSide = 'left'
  s.hits++
  expect(tick(0.06)).toBeCloseTo(0.48)
  s.hitSide = 'right'
  s.hits++
  expect(tick(0.01)).toBeGreaterThan(0)
  expect(tick(0.05)).toBeCloseTo(-0.48)
  s.hits = 0
  expect(tick(0.01)).toBe(0)
})

it('ignores old hits, blocks, parries, front and rear blows, and reduced motion', () => {
  const { s, tick } = fighter()
  s.hitSide = 'left'
  s.hits = 4
  expect(tick(0.06)).toBe(0)
  for (const key of ['guardHits', 'parries'] as const) {
    s[key]++
    s.hurt = true
    expect(tick(0.06)).toBe(0)
    s.hurt = false
    tick(0.03)
  }
  for (const side of ['front', 'back'] as const) {
    s.hitSide = side
    s.hits++
    expect(tick(0.06)).toBe(0)
  }
  s.hitSide = 'right'
  s.hits++
  expect(tick(0.06, true)).toBe(0)
  expect(tick(0.06)).toBe(0)
  s.hits++
  expect(tick(0.06)).toBeLessThan(0)
  s.alive = false
  expect(tick(0.01)).toBe(0)
})
