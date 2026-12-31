import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TIME } from '../src/combat/hit-reactions/config.ts'
import { animateWithReactions, reactionOf } from '../src/combat/hit-reactions/index.ts'
import { CaptainAnimator, makeCaptainState } from '../src/game/captain.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import directional from '../src/features/directional-wince/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/soft-hit-expression/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', paused: false }
const original = Performance.prototype.step
const cleanup: (() => void)[] = []

function fighter() {
  const clock = new FaceClock(31)
  const face = new Performance(), control = new Performance()
  const cue = { fight: true, blows: 0, won: false }
  const root = new Group()
  const animator = Object.create(CaptainAnimator.prototype) as CaptainAnimator
  const s = Object.assign(makeCaptainState(), { foeDist: 2, hitWeight: 0 })
  let quiet = false, seen = -1
  function draw(dt: number, input: typeof s) {
    seen = input.hits
    const w = clock.step(dt, input, cue)
    baseline.call(control, dt, input, clock.mood, w, false, undefined, quiet, true)
    face.step(dt, input, clock.mood, w, false, undefined, quiet, true)
  }
  draws.set(animator, draw)
  function tick(dt: number, input = s) {
    animateWithReactions(animator, root, dt, input, { x: 0, z: 0 }, () => 'fire', null)
    return face.weights.lid - control.weights.lid
  }
  return { face, control, s, tick, clock, cue, animator, draw,
    reduce() { quiet = true }, get seen() { return seen } }
}

const draws = new WeakMap<CaptainAnimator, (dt: number, s: ReturnType<typeof makeCaptainState>) => void>()
let baseline: typeof original
beforeEach(() => {
  ctx.paused = false
  ctx.phase = 'play'
  vi.spyOn(CaptainAnimator.prototype, 'update').mockImplementation(function (this: CaptainAnimator, dt, s) {
    draws.get(this)!(dt, s)
  })
  cleanup.push(directional.mount!(ctx as FeatureContext) as () => void)
  baseline = Performance.prototype.step
  cleanup.push(plugin.mount!(ctx as FeatureContext) as () => void)
})

afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  expect(Performance.prototype.step).toBe(original)
  expect(vi.isMockFunction(CaptainAnimator.prototype.update)).toBe(true)
  vi.restoreAllMocks()
})

it.each([24, 30, 60, 120])('follows the hidden light reaction and releases with the body at %i Hz', hz => {
  const f = fighter()
  const dt = 1 / hz
  for (let i = 0; i < hz / 2; i++) f.tick(dt)
  f.s.hits++
  f.s.hitSide = 'left'
  f.s.hurt = true
  f.tick(dt)
  expect(f.seen).toBe(0)
  expect(f.s.hits).toBe(1)
  expect(reactionOf(f.animator)?.blow?.tier).toBe('light')
  f.s.hurt = false
  let peak = 0, at = 0
  for (let i = 1; i <= Math.ceil(TIME.light * hz); i++) {
    const delta = f.tick(dt)
    const w = f.face.weights, ref = f.control.weights
    if (delta > peak) {
      peak = delta
      at = i * dt
    }
    expect(w.lower).toBeLessThanOrEqual(1 - w.lid + 1e-9)
    expect(w.yaw).toBe(ref.yaw)
    expect(w.pitch).toBe(ref.pitch)
    expect(w.smileL).toBe(ref.smileL)
    expect(f.face.open).toBe(f.control.open)
    expect(f.clock.blinks).toBe(0)
  }
  expect(peak).toBeGreaterThan(0.29)
  expect(Math.abs(at - 0.065)).toBeLessThan(dt)
  expect(f.face.weights).toEqual(f.control.weights)
  expect(f.face.cheek).toBe(f.control.cheek)
})

it('scales the squeeze, holds through hit-stop and preserves a complete blink', () => {
  const a = fighter(), b = fighter()
  for (const f of [a, b]) {
    f.tick(0.02)
    f.s.hits++
    f.s.hitWeight = f === a ? 0 : 0.8
    f.tick(0.02)
    f.tick(0.065)
  }
  expect(b.face.weights.lid).toBeGreaterThan(a.face.weights.lid + 0.15)
  expect(b.face.weights.inner).toBeGreaterThan(a.face.weights.inner)
  expect(b.face.cheek).toBeGreaterThan(a.face.cheek)
  const hold = { ...b.face.weights }
  b.tick(0)
  expect(b.face.weights).toEqual(hold)
  a.clock['nextBlink'] = 0
  a.tick(0.01)
  a.tick(0.08)
  expect(a.face.weights).toMatchObject({ lid: 1, lower: 0 })
})

it('keeps a shared input local to the actor and leaves unconfirmed hurt pulses alone', () => {
  const a = fighter(), b = fighter()
  a.tick(0.02)
  a.s.hits++
  a.tick(0.02)
  b.tick(0.02, a.s)
  a.s.hurt = true
  expect(a.tick(0.06)).toBeGreaterThan(0.3)
  expect(b.tick(0.06, a.s)).toBe(0)
  a.draw(0.01, a.s)
  expect(a.face.weights).toEqual(a.control.weights)
})

it('leaves full damage reactions, victory, defeat, reduced motion and paused scenes intact', () => {
  for (const kind of ['heavy', 'cue', 'won', 'out', 'quiet', 'paused', 'menu']) {
    ctx.phase = 'play'
    ctx.paused = false
    const f = fighter()
    f.tick(0.02)
    f.s.hits++
    if (kind === 'heavy') f.s.hitWeight = 1.2
    if (kind === 'cue') f.cue.blows++
    if (kind === 'won') f.cue.won = true
    if (kind === 'out') f.s.alive = false
    if (kind === 'quiet') f.reduce()
    if (kind === 'paused') ctx.paused = true
    if (kind === 'menu') ctx.phase = 'menu'
    f.tick(0.02)
    f.tick(0.065)
    expect(f.face.weights).toEqual(f.control.weights)
    expect(f.face.cheek).toBe(f.control.cheek)
  }
})
