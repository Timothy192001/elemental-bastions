import { afterEach, beforeEach, expect, it } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { INNER, callReserve, createInner, stepInner, zoneState } from '../src/bases/siege/inner/index.ts'
import { stands } from '../src/features/clean-hud-orders/rules.ts'
import { Tray } from '../src/features/clean-hud-orders/tray.ts'
import plugin from '../src/features/siege-focus-reserves/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { SiegeTactic } from '../src/features/war-gate-tactics/siege.ts'

const give = Tray.prototype.give
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Tray.prototype.give).toBe(give)
})

function breach() {
  const m = new SiegeMatch({
    player: 'attacker', attacker: 'stone', defender: 'flame', seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const followers = followersOf(m)
  m.phase = 'stage2_inner_citadel'
  const s = m.inner = createInner({
    layout: starterBaseLayout('flame', 3), attacker: 'stone', turretFire: false,
    survivors: ['a', 'b', 'c'].map(id => ({ id, soldiers: 4 })), reserve: INNER.reserve.max,
  })
  // Use the actual tray order and siege clock with only the display stubbed.
  const tray = Object.assign(Object.create(Tray.prototype), {
    match: m, drawer: { hidden: true }, note: { textContent: '' }, show() {},
  }) as Tray
  const tick = () => { for (const f of followers) f.step(INNER.tick) }
  const open = () => {
    zoneState(s, 'plaza').taken = true
    zoneState(s, 'citadel').open = true
    if (tray['given']) stands(m, tray['given'])
  }
  const wave = () => {
    s.reserveWait = 0
    expect(callReserve(s)).toBe(true)
    return s.units[s.units.length - 1]
  }
  return { m, s, tray, open, tick, wave }
}

it('carries Focus Target through the Plaza and into later waves, even after the first squads fall', () => {
  const { s, tray, tick, open, wave } = breach()
  tray.give('focus')
  s.units.find(u => u.id === 'a')!.hp = 0
  s.reserveWait = s.reliefWait = 0
  const start = s.units.length
  stepInner(s, INNER.tick)
  tick()
  const [first, guards] = s.units.slice(start)
  expect(first.side).toBe('attacker')
  expect(first.order).not.toBe('core')
  expect(guards.side).toBe('defender')
  open()
  tick()
  expect(first.order).toBe('core')
  expect(guards.order).toBe('auto')
  for (const u of s.units) if (u.side === 'attacker') u.soldiers = u.hp = 0
  const second = wave()
  tick()
  expect(second.order).toBe('core')
  // With the original squads gone, only the replacement can damage the core.
  s.reserve = s.relief = 0
  for (const u of s.units) if (u.side === 'defender') u.soldiers = u.hp = 0
  for (const turret of s.turrets) turret.hp = 0
  const hp = s.core.hp
  for (let i = 0; i < 45 / INNER.tick && !s.result && s.core.hp === hp; i++) {
    stepInner(s, INNER.tick)
    tick()
  }
  expect(s.core.hp).toBeLessThan(hp)
})

it.each(['flank', 'hold', 'charge'] as const)('overrides the opening %s tactic for present and future squads', tactic => {
  const { m, s, tray, tick, open, wave } = breach()
  const plan = new SiegeTactic(m, tactic)
  plan.step(0.5)
  open()
  tray.give('focus')
  wave()
  tick()
  plan.step(0.5)
  expect(plan.hands).toBe(true)
  expect(s.units.filter(u => u.side === 'attacker').map(u => u.order)).toEqual(Array(4).fill('core'))
})

it('honours a separate order on arrival, including one that keeps the default advance', () => {
  const { m, tray, tick, open, wave } = breach()
  tray.give('focus')
  const detached = wave()
  expect(m.command({ command: 'attack-wall', squads: [detached.id] }).ok).toBe(true)
  open()
  const holding = wave()
  expect(m.command({ command: 'regroup', squads: [holding.id] }).ok).toBe(true)
  const fresh = wave()
  expect(m.command({ command: 'focus-turrets', squads: [fresh.id] }).ok).toBe(false)
  tick()
  expect([detached.order, holding.order, fresh.order]).toEqual(['auto', 'gate-court', 'core'])
})

it.each(['charge', 'retreat', 'cleanup'])('stops assigning the core after %s', end => {
  const { m, tray, tick, open, wave } = breach()
  open()
  tray.give('focus')
  if (end === 'charge') m.command({ command: 'attack-wall' })
  else if (end === 'retreat') tray.give('retreat')
  else stop()
  const fresh = wave()
  tick()
  expect(fresh.order).not.toBe('core')
})

it('does not activate on a refused order or in a different siege', () => {
  const { s, tray, tick, open, wave } = breach()
  for (const u of s.units) if (u.side === 'attacker') u.soldiers = u.hp = 0
  open()
  tray.give('focus')
  const other = breach()
  other.tray.give('focus')
  const fresh = wave()
  tick()
  expect(fresh.order).toBe('auto')
})
