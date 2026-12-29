import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import * as settings from '../src/game/settings.ts'
import plugin from '../src/features/guard-contact-expression/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 60
const original = FaceClock.prototype.step
let stop: () => void
let change: (s: settings.Settings) => void
beforeEach(() => {
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    change = fn
    return () => {}
  })
  stop = plugin.mount!({} as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

function pair() {
  const s = Object.assign(makeCaptainState(), { blocking: true, guardHits: 4, parries: 2 })
  const a = new FaceClock(12), b = new FaceClock(12)
  // Same seeded idle motion and shared input, but only a has a new contact.
  function tick(seconds = dt) {
    a.step(seconds, s)
    original.call(b, seconds, s)
  }
  for (let i = 0; i < 30; i++) tick()
  expect(a.weights).toEqual(b.weights)
  return { a, b, s, tick }
}

it.each([24, 60, 120])('distinguishes a block from a parry at %i Hz and releases both', hz => {
  const block = pair(), parry = pair()
  block.s.guardHits++
  parry.s.parries++
  for (let i = 0; i <= Math.ceil(hz * 0.26); i++) {
    block.tick(1 / hz)
    parry.tick(1 / hz)
    const w = block.a.weights, light = parry.a.weights, base = block.b.weights
    if (i === 0) {
      expect(w.lid).toBeGreaterThan(light.lid)
      expect(light.lid).toBeGreaterThan(base.lid)
      expect(w.press).toBeGreaterThan(base.press)
      expect(w.inner).toBeLessThan(base.inner)
      const held = { ...w }
      block.tick(0)
      expect(w).toEqual(held)
    }
    expect(w.yaw).toBe(base.yaw)
    expect(w.pitch).toBe(base.pitch)
    if (i / hz > 0.14) expect(light).toEqual(base)
    if (i / hz > 0.14 && i / hz < 0.21) expect(w.lid).toBeGreaterThan(base.lid)
    if (i / hz > 0.24) expect(w).toEqual(base)
  }
})

it('keeps blinks closed and never stacks repeated blocks past the available aperture', () => {
  const { a, b, s, tick } = pair()
  let shut = false
  for (let i = 0; i < 320; i++) {
    if (i % 5 === 0) s.guardHits++
    tick()
    expect(a.weights.lid).toBeLessThanOrEqual(1)
    expect(a.weights.lower).toBeLessThanOrEqual(1 - a.weights.lid + 1e-9)
    if (b.weights.lid === 1) {
      shut = true
      expect(a.weights.lid).toBe(1)
      expect(a.weights.lower).toBe(0)
    }
  }
  expect(shut).toBe(true)
})

it('cancels on a reset, counterattack, guard break or reduced motion without replay', () => {
  for (const update of [{ guardHits: 0 }, { comboStep: 0 }, { cast: 'strike' }, { staggered: true }, { alive: false }]) {
    const { a, b, s, tick } = pair()
    s.guardHits++
    tick()
    Object.assign(s, update)
    tick()
    expect(a.weights).toEqual(b.weights)
  }
  const { a, b, s, tick } = pair()
  change({ ...settings.getSettings(), reduceMotion: true })
  s.parries++
  tick()
  expect(a.weights).toEqual(b.weights)
  change({ ...settings.getSettings(), reduceMotion: false })
  tick()
  expect(a.weights).toEqual(b.weights)
})
