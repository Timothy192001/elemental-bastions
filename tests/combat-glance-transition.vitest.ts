import { afterEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import * as settings from '../src/game/settings.ts'
import { Eyes } from '../src/features/astra-face-realism/motion.ts'
import plugin from '../src/features/combat-glance-transition/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', mode: 'duel', paused: false }
const original = FaceClock.prototype['stepEyes']
let stop: () => void
function mount() {
  stop = plugin.mount!(ctx as FeatureContext) as () => void
}

afterEach(() => {
  stop()
  ctx.paused = false
  vi.restoreAllMocks()
  expect(FaceClock.prototype['stepEyes']).toBe(original)
})

const idle = Object.freeze(Object.assign(makeCaptainState(), { foeDist: Infinity }))
const near = Object.freeze(Object.assign(makeCaptainState(), { foeDist: 4 }))

it.each([30, 60, 120])('settles like a focused face without rerolling the glance at %i Hz', hz => {
  mount()
  const dt = 1 / hz
  // The same seed looks well to one side for more than a second.
  const a = new FaceClock(1), b = new FaceClock(1)
  const eyes = new Eyes(1, 'fire'), focused = new Eyes(1, 'fire')
  for (let i = 0; i < hz; i++) {
    a.step(dt, i < hz / 2 ? idle : near)
    b.step(dt, near)
    eyes.step(a, dt, false)
    focused.step(b, dt, false)
    if (i === hz / 2 - 1) expect(a.weights.yaw).toBeGreaterThan(0.05)
    if (i === hz / 2) expect(a.weights.yaw).toBeGreaterThan(b.weights.yaw)
  }
  expect(a.weights.yaw).toBeCloseTo(b.weights.yaw, 3)
  expect(a.weights.pitch).toBeCloseTo(b.weights.pitch, 3)
  expect(a['look']).toBe(b['look'])
  expect(a['drift']).toEqual(b['drift'])
  for (let i = 0; i < 6 * hz; i++) {
    a.step(dt, near)
    b.step(dt, near)
    expect(a.blink).toBe(b.blink)
  }
  expect(a.blinks).toBeGreaterThan(0)
  expect(a['aim']).toEqual(b['aim'])
})

it('leaves the other face alone and scales only once through repeated range crossings', () => {
  mount()
  const a = new FaceClock(3), b = new FaceClock(3)
  a.step(0.1, idle)
  b.step(0.1, idle)
  const wide = b['aim'].slice()
  a.step(0, near)
  expect(a['aim']).toEqual(wide)
  a.step(0.1, near)
  const target = a['aim'].slice()
  expect(target[0]).toBeGreaterThan(wide[0])
  a.step(0.1, idle)
  a.step(0.1, near)
  b.step(0.1, idle)
  expect(a['aim']).toEqual(target)
  expect(b['aim']).toEqual(wide)
  a.step(0.01, { ...near, hits: 1 })
  expect(a.mood).toBe('flinch')
  expect(a.blinks).toBe(1)
})

it.each(['pause', 'reduced motion'])('keeps the existing target during %s', reason => {
  ctx.paused = reason === 'pause'
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: !ctx.paused })
  mount()
  const face = new FaceClock(1)
  face.step(0.1, idle)
  const wide = face['aim'].slice()
  face.step(0.1, near)
  expect(face['aim']).toEqual(wide)
})
