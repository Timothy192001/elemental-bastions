import { afterEach, beforeEach, expect, it } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../src/bases/layout/index.ts'
import { INNER, createInner, orderUnit, stepInner, strike, zoneState } from '../src/bases/siege/inner/index.ts'
import flank from '../src/features/siege-inner-flank/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let stop: () => void
beforeEach(() => { stop = flank.mount!({} as FeatureContext) as () => void })
afterEach(() => stop())

// Start at the breach, using the match's real order handling and street simulation.
function breach(counts = [6, 6, 6]) {
  const m = new SiegeMatch({
    player: 'attacker', attacker: 'stone', defender: 'flame', seed: 7,
    wallLevel: 3, turretLevel: 3, attackers: [], defenders: [], trophies: { attack: 700, defend: 700 },
  })
  const [plan] = followersOf(m)
  m.phase = 'stage2_inner_citadel'
  const s = m.inner = createInner({
    layout: starterBaseLayout('flame', 3), attacker: 'stone',
    survivors: counts.map((soldiers, i) => ({ id: 's' + i, soldiers })),
  })
  const army = s.units.filter(u => u.side === 'attacker')
  const orders = () => army.map(u => u.order)
  const issue = () => m.command({ command: 'scatter' })
  const tick = () => plan.step(INNER.tick)
  return { m, s, army, orders, issue, tick }
}

it('splits only on Flank, captures the Workshop, then rejoins the main assault', () => {
  const { m, s, orders, issue, tick } = breach()
  expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
  expect(issue().ok).toBe(true)
  expect(orders().sort()).toEqual(['auto', 'auto', 'forge'])
  for (let i = 0; i < 90 / INNER.tick && !s.result && !zoneState(s, 'forge').taken; i++) {
    stepInner(s, INNER.tick)
    tick()
  }
  expect(zoneState(s, 'forge').taken).toBe(true)
  expect(s.result).toBeNull()
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
})

it('uses the Training Ground if the guns are down and releases when relief runs out', () => {
  const { s, orders, issue, tick } = breach()
  for (const t of s.turrets) t.hp = 0
  issue()
  expect(orders().sort()).toEqual(['auto', 'auto', 'barracks'])
  s.relief = 0
  tick()
  issue()
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
})

it('skips a late march but still cuts off a partial last wave after the next one', () => {
  const { s, orders, issue, tick } = breach([6, 4])
  s.turretFire = false
  s.reliefWait = 5
  s.relief = INNER.relief.wave
  issue()
  expect(orders()).toEqual(['auto', 'auto'])
  s.relief++
  issue()
  expect(orders()).toEqual(['auto', 'barracks'])
  // A stalled squad is still at the breach as the last wave draws near.
  s.relief = 1
  s.reliefWait = INNER.capture.zone + 1
  tick()
  expect(orders()).toEqual(['auto', 'auto'])
  expect(s.relief).toBe(1)
})

it('lets a squad at the edge finish one tick before relief, but loses a tie', () => {
  const { s, army, orders, issue, tick } = breach([6, 4])
  s.turretFire = false
  const zone = zoneState(s, 'barracks')
  army[1].x = zone.x
  army[1].z = zone.z + 6
  zone.progress = 0.75
  s.relief = 1
  s.reliefWait = INNER.capture.zone / 4 + INNER.tick
  issue()
  tick()
  expect(orders()).toEqual(['auto', 'barracks'])
  s.reliefWait -= INNER.tick
  tick()
  expect(orders()).toEqual(['auto', 'auto'])

  // Replay the one-tick margin against the actual reinforcement clock.
  for (const u of s.units) if (u.side === 'defender') strike(s, { kind: 'unit', id: u.id }, u.hp)
  s.reliefWait += INNER.tick
  issue()
  for (let i = 0; i < INNER.capture.zone / 4 / INNER.tick; i++) {
    stepInner(s, INNER.tick)
    tick()
  }
  expect(zone.taken).toBe(true)
  expect(s.reliefWait).toBe(INNER.tick)
  expect(orders()).toEqual(['auto', 'auto'])
})

it('rechecks capture strength after losses and counts help already on site', () => {
  const { m, s, army, orders, issue, tick } = breach([6, 4])
  s.turretFire = false
  issue()
  const zone = zoneState(s, 'barracks')
  army[1].x = zone.x
  army[1].z = zone.z
  s.relief = 1
  s.reliefWait = INNER.capture.zone + 1
  strike(s, { kind: 'unit', id: army[1].id }, 2 * army[1].each)
  m.hero = { x: -zone.x, z: -zone.z, up: true, yaw: 0 }
  tick()
  expect(orders()).toEqual(['auto', 'barracks'])
  m.hero.up = false
  tick()
  expect(orders()).toEqual(['auto', 'auto'])
})

it('keeps the larger force on the main route and recalls the last surviving squad', () => {
  const { army, orders, issue, tick } = breach([6, 4])
  issue()
  expect(orders()).toEqual(['auto', 'forge'])
  army[0].soldiers = 0
  tick()
  expect(orders()).toEqual(['auto', 'auto'])
  issue()
  expect(orders()).toEqual(['auto', 'auto'])
})

it.each(['forge', 'barracks'] as const)('recalls a wing bound for %s only once it outnumbers the main force', target => {
  const { s, army, orders, issue, tick } = breach([6, 4])
  if (target === 'barracks') s.turretFire = false
  issue()
  // Partial progress from an earlier push is no reason to keep marching.
  zoneState(s, target).progress = 0.5
  const main = { kind: 'unit', id: army[0].id } as const
  strike(s, main, 2 * army[0].each)
  tick()
  expect(orders()).toEqual(['auto', target])
  strike(s, main, army[0].each)
  tick()
  expect(orders()).toEqual(['auto', 'auto'])
  // A fresh Flank can send the smaller squad instead.
  issue()
  expect(orders()).toEqual([target, 'auto'])
})

it.each(['contested', 'alone'])('continues an active capture until the wing is %s', reason => {
  const { s, army, issue, tick } = breach([6, 4])
  issue()
  const zone = zoneState(s, 'forge')
  const wing = army[1]
  wing.x = zone.x
  wing.z = zone.z
  zone.progress = 0.9
  strike(s, { kind: 'unit', id: army[0].id }, 5 * army[0].each)
  tick()
  expect(wing.order).toBe('forge')
  if (reason === 'contested') zone.contested = true
  else strike(s, { kind: 'unit', id: army[0].id }, army[0].each)
  tick()
  expect(wing.order).toBe('auto')
})

it('honours later orders, including one that names the same destination', () => {
  const { m, s, army, issue, tick } = breach()
  issue()
  const u = army.find(unit => unit.order === 'forge')!
  m.hero = { x: -zoneState(s, 'forge').x, z: -zoneState(s, 'forge').z, up: true, yaw: 0 }
  expect(m.command({ command: 'follow-hero', squads: [u.id] }).ok).toBe(true)
  zoneState(s, 'forge').taken = true
  tick()
  expect(u.order).toBe('forge')
  issue()
  const wing = army.find(unit => unit.order === 'barracks')!
  orderUnit(s, wing.id, 'gate-court')
  tick()
  expect(wing.order).toBe('gate-court')
})

it('preserves individual orders, unreachable routes, late advances and non-player sieges', () => {
  const { m, s, orders, issue } = breach()
  expect(m.command({ command: 'scatter', squads: ['s0', 's1'] }).ok).toBe(true)
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
  s.time = INNER.limit - 1
  issue()
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
  s.time = 0
  s.fields.forge.fill(Infinity)
  s.fields.barracks.fill(Infinity)
  issue()
  expect(orders()).toEqual(['auto', 'auto', 'auto'])
  expect(followersOf({ o: { player: 'defender' } } as SiegeMatch)).toEqual([])
  expect(followersOf({ o: { player: null } } as SiegeMatch)).toEqual([])
})
