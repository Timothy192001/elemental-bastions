import { afterEach, beforeEach, expect, it } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { INNER, callReserve, createInner, orderUnit, stepInner, zoneState, type InnerZoneId } from '../src/bases/siege/inner/index.ts'
import { giveExtra } from '../src/features/clean-hud-orders/rules.ts'
import plugin from '../src/features/siege-rally-escort/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => stop())

function breach(defender: 'flame' | 'gale' | 'stone' | 'tide' = 'flame') {
  const m = new SiegeMatch({
    player: 'attacker', attacker: defender === 'stone' ? 'flame' : 'stone', defender, seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const [escort] = followersOf(m)
  m.phase = 'stage2_inner_citadel'
  const s = m.inner = createInner({
    layout: starterBaseLayout(defender, 3), attacker: m.o.attacker,
    survivors: ['a', 'b', 'c'].map(id => ({ id, soldiers: 6 })),
  })
  const visit = (id: InnerZoneId, dt = INNER.tick) => {
    const z = zoneState(s, id)
    m.hero = { x: -z.x, z: -z.z, up: true, yaw: 0 }
    escort.step(dt)
  }
  visit('gate-court')
  const rally = (squads?: string[]) => m.command({ command: 'follow-hero', squads })
  const army = s.units.filter(u => u.side === 'attacker')
  return { m, s, army, visit, rally, escort, orders: () => army.map(u => u.order) }
}

it.each(['flame', 'gale', 'stone', 'tide'] as const)('escorts through the %s streets and captures the Workshop', defender => {
  const { s, visit, rally, orders, escort } = breach(defender)
  expect(rally().ok).toBe(true)
  expect(orders()).toEqual(['gate-court', 'gate-court', 'gate-court'])
  visit('forge')
  const workshop = zoneState(s, 'forge')
  for (let i = 0; i < 75 / INNER.tick && !workshop.taken && !s.result; i++) {
    stepInner(s, INNER.tick)
    escort.step(INNER.tick)
  }
  expect(workshop.taken).toBe(true)
  visit('plaza')
  expect(orders()).toContain('plaza')
  visit('citadel')
  expect(orders()).not.toContain('citadel')
  zoneState(s, 'citadel').open = true
  escort.step(INNER.tick)
  expect(orders()).toContain('citadel')
})

function reinforce(s: ReturnType<typeof createInner>) {
  s.reserve = INNER.reserve.wave
  s.reserveWait = 0
  expect(callReserve(s)).toBe(true)
  return s.units[s.units.length - 1]
}

it('brings a replacement wave into the moving escort after losses', () => {
  const { m, s, army, rally, visit, escort } = breach()
  rally()
  visit('forge')
  m.command({ command: 'regroup', squads: ['b'] })
  army[0].hp = 0
  s.reserve = INNER.reserve.wave
  s.reserveWait = s.reliefWait = 0
  const start = s.units.length
  stepInner(s, INNER.tick)
  escort.step(INNER.tick)
  const [wave, guards] = s.units.slice(start)
  expect(wave.order).toBe('forge')
  visit('barracks')
  expect(wave.order).toBe('barracks')
  expect(guards.side).toBe('defender')
  expect(guards.order).toBe('auto')
  expect(army[1].order).toBe('gate-court')
  giveExtra(m, 'retreat', () => null)
  visit('plaza')
  expect(wave.order).toBe('gate-court')
  expect(Object.getOwnPropertyDescriptor(wave, 'order')?.writable).toBe(true)
})

it('shares the last post while the hero is down and follows again after recovery', () => {
  const { m, s, rally, visit, escort } = breach()
  rally()
  visit('forge')
  m.hero!.up = false
  const wave = reinforce(s)
  escort.step(0)
  expect(wave.order).toBe('auto')
  escort.step(INNER.tick)
  expect(wave.order).toBe('forge')
  visit('plaza')
  expect(wave.order).toBe('plaza')
})

it('keeps fresh squads out of a private Rally, including after an army order ends', () => {
  const { m, s, rally, visit } = breach()
  rally()
  giveExtra(m, 'focus', () => null)
  rally(['a'])
  const wave = reinforce(s)
  visit('forge')
  expect(wave.order).toBe('auto')
})

it('respects a separate advance given before the first escort tick', () => {
  const { m, s, rally, visit } = breach()
  rally()
  const wave = reinforce(s)
  expect(m.command({ command: 'attack-wall', squads: [wave.id] }).ok).toBe(true)
  visit('forge')
  expect(wave.order).toBe('auto')
  const next = reinforce(s)
  visit('plaza')
  expect(next.order).toBe('plaza')
})

it('keeps assignments separate when another squad joins or leaves', () => {
  const { m, s, visit, rally, orders } = breach()
  rally(['a', 'b'])
  visit('barracks')
  expect(orders()).toEqual(['barracks', 'barracks', 'auto'])
  expect(rally(['missing']).ok).toBe(false)
  expect(m.command({ command: 'regroup', squads: ['b'] }).ok).toBe(true)
  rally(['a', 'c'])
  visit('forge')
  expect(orders()).toEqual(['forge', 'gate-court', 'forge'])
  orderUnit(s, 'c', 'forge')
  visit('plaza')
  expect(orders()).toEqual(['plaza', 'gate-court', 'forge'])
  m.command({ command: 'attack-wall' })
  visit('barracks')
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
})

it('honours Retreat and Focus Target even when already at the ordered destination', () => {
  const { m, visit, rally, orders } = breach()
  rally()
  giveExtra(m, 'retreat', () => null)
  visit('plaza')
  expect(orders()).toEqual(['gate-court', 'gate-court', 'gate-court'])
  rally()
  giveExtra(m, 'focus', () => null)
  visit('forge')
  expect(orders()).toEqual(['plaza', 'plaza', 'plaza'])
})

it('holds the previous objective between districts, during pauses and while the hero is down', () => {
  const { m, visit, rally, escort, orders } = breach()
  rally()
  m.hero!.z = -14
  escort.step(0.2)
  expect(orders()[0]).toBe('gate-court')
  visit('plaza', 0)
  expect(orders()[0]).toBe('gate-court')
  m.hero!.up = false
  escort.step(0.2)
  expect(orders()[0]).toBe('gate-court')
  visit('plaza')
  expect(orders()[0]).toBe('plaza')
})

it('returns ordinary writable orders on teardown', () => {
  const { army, visit, rally, orders } = breach()
  rally()
  visit('forge')
  stop()
  visit('plaza')
  expect(orders()).toEqual(['forge', 'forge', 'forge'])
  for (const u of army) expect(Object.getOwnPropertyDescriptor(u, 'order')?.writable).toBe(true)
})

it('releases the old escort on a rematch and ignores orders from the previous fight', () => {
  const first = breach()
  first.rally()
  const second = breach('gale')
  second.rally(['b'])
  first.rally()
  first.visit('plaza')
  second.visit('forge')
  expect(first.orders()).toEqual(['gate-court', 'gate-court', 'gate-court'])
  expect(second.orders()).toEqual(['auto', 'forge', 'auto'])
})
