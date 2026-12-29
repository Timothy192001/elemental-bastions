import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { giveExtra } from '../src/features/clean-hud-orders/rules.ts'
import handoff from '../src/features/siege-focus-handoff/register.ts'
import plugin from '../src/features/siege-focused-volley/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Army.prototype.fire
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Army.prototype.fire).toBe(original)
})

function siege() {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(1 / 30)
  return m
}

function aim(a: Army) {
  return [a.target, a.tx, a.ty, a.tz]
}

function advance(a: Army, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) a.step(1 / 30)
}

it.each(['low', 'medium', 'high'] as const)('lands one %s volley on the turret picked by Focus Target', tier => {
  const m = siege()
  const a = new Army(m, tier)
  const order = giveExtra(m, 'focus', command => {
    const result = m.command({ command })
    return result.ok ? null : result.reason
  })
  expect(order).toMatchObject({ id: 'focus' })
  const turret = m.turrets.turrets.find(t => t.id === m.counter.focus)!
  const hp = turret.hp
  const targets = vi.spyOn(m, 'heroTargets')
  const strike = vi.spyOn(m, 'strikeAt')
  expect(a.fire()).toBeNull()
  expect(targets).toHaveBeenCalledTimes(1)
  expect([a.tx, a.ty, a.tz]).toEqual([turret.x, turret.y, turret.z])
  // Other callers reuse the target list while the arrows are in flight.
  m.heroTargets('defender')
  advance(a, 2)
  expect(turret.hp).toBe(hp)
  advance(a, 1)
  expect(strike).toHaveBeenCalledTimes(1)
  expect(turret.hp).toBeLessThan(hp)
  expect(m.turrets.turrets.filter(t => t.hp < hp)).toEqual([turret])
})

it('keeps a launched shot on its mark and follows the handoff on the next volley', () => {
  const leave = handoff.mount!({} as FeatureContext)
  try {
    const m = siege()
    const followers = followersOf(m)
    const a = new Army(m, 'medium')
    const first = m.turrets.turrets[2]
    expect(m.command({ command: 'focus-turrets', target: first.id }).ok).toBe(true)
    expect(a.fire()).toBeNull()
    expect(a.tx).toBe(first.x)
    const shot = aim(a)
    expect(m.strikeAt('attacker', a.target, 10000, 0, 0, 0)).toBe(true)
    m.step(1 / 30)
    for (const follower of followers) follower.step(1 / 30)
    const next = m.turrets.turrets.find(t => t.id === m.counter.focus)!
    expect(next.id).not.toBe(first.id)
    const hp = next.hp
    expect(a.fire()).toContain('ready')
    expect(aim(a)).toEqual(shot)
    advance(a, 10)
    expect(next.hp).toBe(hp)
    expect(a.fire()).toBeNull()
    expect(a.tx).toBe(next.x)
    advance(a, 3)
    expect(next.hp).toBeLessThan(hp)
  } finally { leave?.() }
})

it('uses the original shot without a live focus, including after a new order', () => {
  const m = siege()
  const fallback = new Army(m, 'low')
  expect(original.call(fallback)).toBeNull()
  const first = m.turrets.turrets[0]
  expect(m.command({ command: 'focus-turrets', target: first.id }).ok).toBe(true)
  expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
  expect(m.counter.focus).toBeNull()
  for (const id of [null, 'missing', first.id]) {
    m.counter.focus = id
    if (id === first.id) first.hp = 0
    const a = new Army(m, 'low')
    expect(a.fire()).toBeNull()
    expect(aim(a)).toEqual(aim(fallback))
  }
})
