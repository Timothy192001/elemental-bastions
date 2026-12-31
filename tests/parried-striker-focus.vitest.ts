import { Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { CombatRunner, type CombatHost } from '../src/game/combat-run.ts'
import { GUARD } from '../src/game/guard.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import * as settings from '../src/game/settings.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/parried-striker-focus/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', mode: 'duel', paused: false }
const update = HeroFace.prototype.update
const parry = CombatRunner.prototype.balanceParry
let stop: () => void
let change: (s: settings.Settings) => void
beforeEach(() => {
  ctx.paused = false
  vi.spyOn(KitRunner.prototype, 'clear').mockImplementation(() => {})
  vi.spyOn(settings, 'onSettingsChange').mockImplementation(fn => {
    change = fn
    return () => {}
  })
  stop = plugin.mount!(ctx as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  expect(HeroFace.prototype.update).toBe(update)
  expect(CombatRunner.prototype.balanceParry).toBe(parry)
  expect(vi.isMockFunction(KitRunner.prototype.clear)).toBe(true)
  vi.restoreAllMocks()
})

function duel(hz = 60) {
  const unit = (id: number) => ({
    id, kind: 'hero' as const, player: id === 1, alive: true, figure: { anim: { root: new Object3D() } },
    hitsN: 0, hp: 100, maxHp: 100, guarding: false, attacking: false, staggered: false,
  })
  const a = unit(1), b = unit(2)
  const host = { units: () => [b, a], player: () => null, broken: vi.fn() }
  const combat = new CombatRunner(host as unknown as CombatHost)
  KitRunner.prototype.clear.call({ host } as unknown as KitRunner)
  const face = (u: typeof a): HeroFace => Object.assign(Object.create(HeroFace.prototype), {
    root: u.figure.anim.root, worn: [], clock: new FaceClock(12),
  })
  const attacker = face(a), defender = face(b)
  const expression = new Performance()
  const s = Object.assign(makeCaptainState(), { foeDist: 2 })
  const tick = (n = 1, dt = 1 / hz) => {
    for (let i = 0; i < n; i++) {
      combat.update(dt)
      attacker.update(dt, s)
      expression.step(dt, s, attacker.clock.mood, attacker.clock.weights, false, undefined, false, true)
      defender.update(dt, s)
    }
  }
  tick(hz / 2)
  s.stunned = true
  return { a, b, combat, attacker, defender, expression, s, tick }
}

it.each([24, 60, 120])('keeps the initial wince, then reopens only the striker’s eyes at %i Hz', hz => {
  for (const perfect of [false, true]) {
    const { a, b, combat, attacker, defender, expression, s, tick } = duel(hz)
    combat.balanceParry(b, a, perfect, false)
    Object.freeze(s)
    tick(Math.floor(0.1 * hz))
    expect(expression.weights.lid).toBeGreaterThan(0.9)
    const held = { ...expression.weights }
    tick(8, 0)
    expect(expression.weights).toEqual(held)
    tick(Math.floor(0.4 * hz))
    expect(attacker.clock.mood).toBe('focus')
    expect(expression.weights.lid).toBeLessThan(0.2)
    expect(defender.clock.mood).toBe('flinch')
    expect(s.stunned).toBe(true)
    tick(Math.ceil(((perfect ? GUARD.perfectStagger : GUARD.parryStagger) - 0.5) * hz) + 2)
    expect(attacker.clock.mood).toBe('flinch')
  }
})

it('leaves projectile parries, broken Balance and unrelated stuns alone', () => {
  const { a, b, combat, attacker, tick } = duel()
  combat.balanceParry(b, null, true, false)
  tick(24)
  expect(attacker.clock.mood).toBe('flinch')
  combat.balanceAdd(a, b.id, 100)
  combat.balanceParry(b, a, false, false)
  expect(combat.isBroken(a.id)).toBe(true)
  tick(24)
  expect(attacker.clock.mood).toBe('flinch')
})

it('lets natural blinks finish and yields to a fresh counterattack', () => {
  const { a, b, s, combat, attacker, tick } = duel()
  combat.balanceParry(b, a, true, false)
  tick(15)
  attacker.clock['nextBlink'] = 0
  tick(6)
  expect(attacker.clock.mood).toBe('focus')
  expect(attacker.clock.weights).toMatchObject({ lid: 1, lower: 0 })
  s.hits = ++a.hitsN
  tick(20)
  expect(attacker.clock.mood).toBe('flinch')
})

it('drops recovery on reassignment, reset, interruption or reduced motion', () => {
  for (const cancel of ['swap', 'reset', 'hit', 'quiet', 'end']) {
    const { a, b, s, combat, attacker, tick } = duel()
    combat.balanceParry(b, a, true, false)
    tick(16)
    expect(attacker.clock.mood).toBe('focus')
    if (cancel === 'swap') a.figure = b.figure
    if (cancel === 'reset') combat.resetFighter(a.id)
    if (cancel === 'hit') combat.balanceAdd(a, b.id, 5)
    if (cancel === 'quiet') change({ ...settings.getSettings(), reduceMotion: true })
    if (cancel === 'end') s.stunned = false
    tick()
    change(settings.getSettings())
    s.stunned = true
    tick()
    expect(attacker.clock.mood).toBe('flinch')
  }
})

it('uses combat time even when only a few face updates run', () => {
  const { a, b, combat, attacker, s } = duel()
  combat.balanceParry(b, a, true, false)
  combat.update(0.08)
  for (let i = 0; i < 24; i++) attacker.update(1 / 60, s)
  expect(attacker.clock.mood).toBe('flinch')
  combat.update(0.72)
  attacker.update(1 / 60, s)
  expect(attacker.clock.mood).toBe('focus')
  s.staggered = true
  attacker.update(1 / 60, s)
  expect(attacker.clock.mood).toBe('flinch')
})

it('ignores disabled Balance and refuses to replay parries from a pause', () => {
  const { a, b, combat, attacker, tick } = duel()
  combat.depth = false
  combat.balanceParry(b, a, false, false)
  tick(20)
  expect(attacker.clock.mood).toBe('flinch')
  combat.depth = true
  ctx.paused = true
  combat.balanceParry(b, a, true, false)
  ctx.paused = false
  tick(20)
  expect(attacker.clock.mood).toBe('flinch')
})
