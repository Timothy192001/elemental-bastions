import { afterEach, beforeEach, expect, it } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { INNER, callReserve, createInner, stepInner, zoneState } from '../src/bases/siege/inner/index.ts'
import { Tray } from '../src/features/clean-hud-orders/tray.ts'
import { StreetFight } from '../src/features/siege-after-breach/siege.ts'
import plugin from '../src/features/siege-inner-retreat/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { SiegeTactic } from '../src/features/war-gate-tactics/siege.ts'

const give = Tray.prototype.give
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Tray.prototype.give).toBe(give)
})

function breach(defender: 'stone' | 'flame' | 'gale' | 'tide' = 'stone') {
  const m = new SiegeMatch({
    player: 'attacker', attacker: defender === 'stone' ? 'flame' : 'stone', defender, seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const streets = new StreetFight(m)
  const followers = followersOf(m)
  m.phase = 'stage2_inner_citadel'
  const s = m.inner = createInner({
    layout: starterBaseLayout(defender, 3), attacker: m.o.attacker, reserve: 12, turretFire: false, relief: 0,
    survivors: ['a', 'b', 'c'].map(id => ({ id, soldiers: 6 })),
  })
  // Only the tray's rendering is stubbed. Use its real order handlers.
  const tray = Object.assign(Object.create(Tray.prototype), {
    match: m, drawer: { hidden: true }, show() {}, note: {},
  }) as Tray
  const step = () => { for (const f of followers) f.step(INNER.tick) }
  function wave() {
    s.reserveWait = 0
    expect(callReserve(s)).toBe(true)
    return s.units.at(-1)!
  }
  return { m, s, tray, streets, step, wave }
}

it.each(['stone', 'flame', 'gale', 'tide'] as const)('keeps the replacement wave in the gate court on %s', faction => {
  const { s, tray, step } = breach(faction)
  for (const u of s.units) if (u.side === 'defender') u.hp = u.soldiers = 0
  tray.give('retreat')
  s.units[0].hp = 0
  for (let t = 0; t < INNER.reserve.first + 8; t += INNER.tick) {
    stepInner(s, INNER.tick)
    step()
  }
  const fresh = s.units.at(-1)!
  expect(fresh.id).toBe('reserve-1')
  expect(fresh.order).toBe('gate-court')
  const gate = zoneState(s, 'gate-court')
  expect(Math.hypot(fresh.x - gate.x, fresh.z - gate.z)).toBeLessThan(6)
  expect(zoneState(s, 'plaza').progress).toBe(0)
})

it('receives all three waves without redirecting defender relief', () => {
  const { s, tray, step } = breach()
  tray.give('retreat')
  s.relief = 6
  for (let i = 0; i < 3; i++) {
    s.units[i].hp = 0
    s.reserveWait = s.reliefWait = 0
    stepInner(s, INNER.tick)
    step()
    expect(s.units.at(-2)).toMatchObject({ side: 'attacker', soldiers: 4, order: 'gate-court' })
    expect(s.units.at(-1)).toMatchObject({ side: 'defender', soldiers: 2, order: 'auto', post: 'plaza' })
  }
  expect(s.reserve).toBe(0)
})

it('keeps the opening tactic from undoing Retreat when the gate is secured', () => {
  const { m, s, tray, step, wave } = breach()
  const tactic = new SiegeTactic(m, 'hold')
  tactic.step(1)
  tray.give('retreat')
  zoneState(s, 'gate-court').taken = true
  const fresh = wave()
  step()
  tactic.step(1)
  expect(s.units[0].order).toBe('gate-court')
  expect(fresh.order).toBe('gate-court')
})

it('respects a detached squad on arrival and keeps the remaining reserves back after a refused order', () => {
  const { m, tray, step, wave } = breach()
  tray.give('retreat')
  const first = wave()
  expect(m.command({ command: 'attack-wall', squads: [first.id] }).ok).toBe(true)
  expect(m.command({ command: 'focus-turrets' }).ok).toBe(false)
  const second = wave()
  step()
  expect(first.order).toBe('auto')
  expect(second.order).toBe('gate-court')
})

it('yields to Focus Target, Charge and street orders, including a new Retreat', () => {
  const { m, s, tray, streets, step, wave } = breach()
  tray.give('retreat')
  tray.give('focus')
  const first = wave()
  step()
  expect(first.order).toBe('auto')
  expect(s.units[1].order).toBe('plaza')
  tray.give('retreat')
  expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
  const second = wave()
  step()
  expect(second.order).toBe('auto')
  tray.give('retreat')
  expect(streets.give('help')).toBeNull()
  expect(first.order).toBe('barracks')
  tray.give('retreat')
  expect(streets.detour).toBeNull()
})

it('leaves other matches, ordinary regroup and unmounted followers alone', () => {
  const a = breach(), b = breach()
  a.tray.give('retreat')
  expect(b.m.command({ command: 'regroup' }).ok).toBe(true)
  const other = b.wave()
  b.step()
  expect(other.order).toBe('auto')
  stop()
  const fresh = a.wave()
  a.step()
  expect(fresh.order).toBe('auto')
})
