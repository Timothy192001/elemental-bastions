import { Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BALANCE, addBalance, makeBalance, stepBalance } from '../src/game/balance.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { CombatRunner, type CombatHost } from '../src/game/combat-run.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import * as settings from '../src/game/settings.ts'
import contact from '../src/features/guard-contact-expression/register.ts'
import strain from '../src/features/guard-strain/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', mode: 'duel', paused: false }
const original = FaceClock.prototype.step
const clear = CombatRunner.prototype.clear
const cleanup: (() => void)[] = []
let change: (s: settings.Settings) => void

beforeEach(() => {
  Object.assign(ctx, { phase: 'play', mode: 'duel', paused: false })
  vi.spyOn(KitRunner.prototype, 'clear').mockImplementation(() => {})
  vi.spyOn(HeroFace, 'find').mockImplementation(root => ({ root, clock: new FaceClock(12) } as HeroFace))
  cleanup.push(contact.mount!(ctx as FeatureContext) as () => void)
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    change = fn
    return () => {}
  })
  cleanup.push(strain.mount!(ctx as FeatureContext) as () => void)
})

afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  expect(FaceClock.prototype.step).toBe(original)
  expect(CombatRunner.prototype.clear).toBe(clear)
  expect(vi.isMockFunction(KitRunner.prototype.clear)).toBe(true)
  expect(vi.isMockFunction(HeroFace.find)).toBe(true)
  vi.restoreAllMocks()
})

function duel(hz = 60) {
  const s = Object.assign(makeCaptainState(), { blocking: true, foeDist: 2 })
  const fight = new CombatRunner({} as CombatHost)
  const unit = (id: number) => ({ id, alive: true, figure: { anim: { root: new Object3D() } } })
  const a = unit(5), b = unit(9)
  const first = HeroFace.find(a.figure.anim.root)!.clock
  const second = HeroFace.find(b.figure.anim.root)!.clock
  const roster = [b, a]
  KitRunner.prototype.clear.call({ host: { units: () => roster } } as unknown as KitRunner)
  fight.clear()
  const bar = makeBalance('hero', true)
  fight.bal.set(a.id, bar)
  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      first.step(1 / hz, s)
      second.step(1 / hz, s)
    }
  }
  tick(hz / 2)
  expect(first.weights).toEqual(second.weights)
  return { s, a, b, bar, fight, first, second, tick }
}

it.each([24, 60, 120])('builds through contact and eases with actual guard recovery at %i Hz', hz => {
  const { bar, first, second, tick, s } = duel(hz)
  const w = first.weights, base = second.weights
  addBalance(bar, bar.max * BALANCE.reset)
  tick()
  expect(w).toEqual(base)
  addBalance(bar, bar.max * (BALANCE.warn - BALANCE.reset))
  s.guardHits++
  tick()
  expect(w.inner - base.inner).toBeGreaterThan(0)
  expect(w.inner - base.inner).toBeLessThan(0.17)
  tick(hz / 2)
  expect(w.inner - base.inner).toBeCloseTo(0.48, 2)
  expect(w.stretch - base.stretch).toBeGreaterThan(0.5)
  expect(w.press).toBeGreaterThan(base.press)
  expect(w.lower).toBeGreaterThan(base.lower)
  expect(w.yaw).toBe(base.yaw)
  expect(w.pitch).toBe(base.pitch)
  const held = { ...w }
  expect(first.step(0, s)).toEqual(held)
  for (let i = 0; i < hz * 3; i++) {
    stepBalance(bar, 1 / hz, { guarding: true, attacking: false, staggered: false, hpShare: 1 })
    tick()
    if (i === Math.round(hz * 1.6)) expect(w.stretch).toBeGreaterThan(base.stretch)
  }
  expect(w).toEqual(base)
})

it('keeps full blinks, releases a lowered guard and follows a reassigned body', () => {
  const { bar, a, b, first, second, tick, s } = duel()
  addBalance(bar, bar.max * BALANCE.warn)
  first['nextBlink'] = second['nextBlink'] = 0
  tick(6)
  expect(first.weights).toMatchObject({ lid: 1, lower: 0 })
  tick(30)
  s.blocking = false
  tick()
  expect(first.weights.inner).toBeGreaterThan(second.weights.inner)
  tick(42)
  expect(first.weights).toEqual(second.weights)
  s.blocking = true
  tick(30)
  const figure = a.figure
  a.figure = b.figure
  b.figure = figure
  tick()
  expect(first.weights.stretch).toBe(0)
  expect(second.weights.stretch).toBeGreaterThan(0)
  expect(second.weights.stretch).toBeLessThan(0.1)
})

it('yields immediately to breaks, clean hits, attacks, reduced motion and match resets', () => {
  const { bar, fight, s, first, second, tick } = duel()
  function reset(cancel: () => void) {
    tick(24)
    expect(first.weights.inner).toBeGreaterThan(second.weights.inner)
    cancel()
    tick()
    expect(first.weights).toEqual(second.weights)
  }
  addBalance(bar, bar.max * BALANCE.warn)
  reset(() => { ctx.mode = 'city' })
  ctx.mode = 'trial2'
  reset(() => { ctx.paused = true })
  ctx.paused = false
  reset(() => { fight.depth = false })
  fight.depth = true
  reset(() => { s.comboStep = 0 })
  s.comboStep = -1
  reset(() => change({ ...settings.getSettings(), reduceMotion: true }))
  change(settings.getSettings())
  reset(() => { s.hits++ })
  tick(18)
  reset(() => { addBalance(bar, bar.max) })
  stepBalance(bar, bar.brokenLen, { guarding: false, attacking: false, staggered: true, hpShare: 1 })
  tick()
  expect(first.weights).toEqual(second.weights)
  addBalance(bar, bar.max * 0.35)
  reset(() => fight.clear())
})
