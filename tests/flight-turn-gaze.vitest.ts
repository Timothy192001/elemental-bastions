import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { FLIGHT_FEEL } from '../src/game/flight-feel.ts'
import { FLIGHT } from '../src/game/move.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import plugin from '../src/features/flight-turn-gaze/register.ts'
import wind from '../src/features/flight-wind-squint/register.ts'
import { restWeights } from '../src/features/hero-facial-expressions/face-shape.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
const ctx = { phase: 'play', paused: false }
let off: () => void
beforeEach(() => {
  ctx.phase = 'play'
  ctx.paused = false
  off = plugin.mount!(ctx as FeatureContext) as () => void
})
afterEach(() => {
  off()
  expect(Performance.prototype.step).toBe(original)
})

function rider(profile = FLIGHT.air) {
  const s = makeCaptainState()
  s.flying = profile.kind
  s.grounded = false
  s.flightT = 1
  s.speed = profile.speed
  s.turnRate = 2
  const face = new Performance()
  const base = restWeights()
  const tick = (dt = 1 / 60, layer = face) => {
    layer.step(dt, s, 'focus', base, false, undefined, false, true)
    return layer.weights.yaw
  }
  return { face, s, base, tick }
}

it.each(Object.values(FLIGHT))('leads the $kind roll, reverses smoothly and settles back on the glance', profile => {
  const { s, base, tick } = rider(profile)
  base.yaw = 0.02
  const lead = base.yaw - tick(0.05)
  expect(lead / 0.12).toBeGreaterThan(1 - Math.exp(-0.05 * FLIGHT_FEEL.bankEase))
  expect(tick(0.25)).toBeCloseTo(-0.1, 3)
  s.turnRate = -2
  expect(tick()).toBeLessThan(base.yaw)
  expect(tick(0.3)).toBeCloseTo(0.14, 3)
  s.turnRate = 0
  expect(tick()).toBeGreaterThan(base.yaw)
  expect(tick(0.8)).toBe(base.yaw)
})

it('uses the gentler glide bank and eases in at takeoff and low speed', () => {
  const jet = rider(FLIGHT.fire), glide = rider()
  jet.s.turnRate = glide.s.turnRate = 0.5
  expect(glide.tick()).toBeGreaterThan(jet.tick())
  const launch = rider(), slow = rider()
  launch.s.flightT = FLIGHT_FEEL.takeoff / 2
  slow.s.speed = 1
  expect(launch.tick(0.5)).toBeCloseTo(-0.06, 4)
  expect(Math.abs(slow.tick(0.5))).toBeLessThan(0.01)
})

it('keeps separate clocks on shared input and holds through hit-stop', () => {
  const { s, tick } = rider()
  const other = new Performance()
  const first = tick(0.1)
  s.turnRate *= -1
  expect(tick(0.1, other)).toBeCloseTo(-first)
  expect(tick(0)).toBe(first)
  s.turnRate = 0
  expect(tick()).toBeLessThan(0)
  expect(tick(1 / 60, other)).toBeGreaterThan(0)
})

it.each([30, 60, 120])('preserves wind squint, full blinks and the iris limit at %i Hz', fps => {
  const stop = wind.mount!(ctx as FeatureContext) as () => void
  try {
    const { face, s, base, tick } = rider()
    const straight = new Performance()
    base.pitch = -0.03
    base.yaw = -0.06
    for (let i = 0; i < fps; i++) {
      base.lid = i === fps / 2 ? 1 : 0.1
      s.turnRate = 2
      tick(1 / fps)
      s.turnRate = 0
      tick(1 / fps, straight)
      expect({ ...face.weights, yaw: base.yaw }).toEqual(straight.weights)
      if (base.lid === 1) expect(face.weights.lid).toBe(1)
    }
    expect(face.weights.yaw).toBe(-0.17)
    expect(face.weights.lid).toBeGreaterThan(base.lid)
    expect(base.yaw).toBe(-0.06)
  } finally { stop() }
})

it.each(['storm', 'ground', 'dodge', 'tumble', 'cast', 'flinch', 'quiet', 'pause', 'menu'])(
  'drops the turn without replay after %s', reason => {
    const { face, s, base, tick } = rider(FLIGHT.water)
    expect(tick()).toBeLessThan(0)
    if (reason === 'storm') s.flightT = -1
    if (reason === 'ground') s.grounded = true
    if (reason === 'dodge') s.dodging = true
    if (reason === 'tumble') s.tumble = 0
    ctx.paused = reason === 'pause'
    ctx.phase = reason === 'menu' ? 'menu' : 'play'
    face.step(1 / 60, s, reason === 'flinch' ? 'flinch' : 'calm', base, reason === 'cast', undefined, reason === 'quiet', false)
    expect(face.weights.yaw).toBe(base.yaw)
    Object.assign(s, { turnRate: 0, flightT: 1, grounded: false, dodging: false, tumble: -1 })
    ctx.paused = false
    ctx.phase = 'play'
    expect(tick()).toBe(base.yaw)
  },
)
