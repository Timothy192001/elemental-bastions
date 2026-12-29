import { afterEach, beforeEach, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { callReserve, orderUnit, zoneState } from '../src/bases/siege/inner/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { STREETS } from '../src/features/siege-after-breach/rules.ts'
import { StreetFight } from '../src/features/siege-after-breach/siege.ts'
import relief from '../src/features/siege-split-relief/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const send = StreetFight.prototype['send']
let stop: () => void
beforeEach(() => { stop = relief.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(StreetFight.prototype['send']).toBe(send)
})

function split(lost: 'forge' | 'barracks' = 'forge') {
  const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 3 as const, count: 6 }] })
  const match = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men),
    defenders: ['f', 'g'].map(men), wallLevel: 1, turretLevel: 1, player: 'attacker',
    trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const fight = new StreetFight(match)
  match.begin()
  match.step(0.05)
  match['enter']()
  const s = match.inner!
  expect(fight.give('split')).toBeNull()
  const own = s.units.filter(u => u.side === 'attacker')
  for (const u of own) if (u.order === lost) u.hp = 0
  s.reserve = 0
  match.step(0.1)
  const left = own.filter(u => u.soldiers > 0)
  expect(left).toHaveLength(2)
  return { s, fight, left }
}

it.each(['forge', 'barracks'] as const)('sends one squad by the quicker street route to %s', lost => {
  const { s, fight, left } = split(lost)
  const goal = zoneState(s, lost)
  const [stay, go] = left
  go.x = goal.x
  go.z = goal.z
  fight.step(STREETS.look)
  expect(go.order).toBe(lost)
  expect(stay.order).not.toBe(lost)
  fight.step(STREETS.look)
  expect(fight['sent'].get(go.id)).toBe(lost)
  goal.taken = true
  fight.step(STREETS.look)
  expect(go.order).toBe(stay.order)
})

it('keeps the only crew on a capture even if the other squad needs longer', () => {
  const { s, fight, left } = split()
  const site = zoneState(s, 'barracks')
  const [crew, spare] = left
  crew.x = site.x
  crew.z = site.z
  spare.speed *= 0.1
  fight.step(STREETS.look)
  expect(crew.order).toBe('barracks')
  expect(spare.order).toBe('forge')
})

it('leaves both survivors in place when a fresh reserve covers the loss', () => {
  const { s, fight, left } = split()
  s.reserve = 4
  s.reserveWait = 0
  expect(callReserve(s)).toBe(true)
  fight.step(STREETS.look)
  expect(s.units.at(-1)!.order).toBe('forge')
  expect(left.map(u => u.order)).toEqual(['barracks', 'barracks'])
})

it('respects a separate command and never empties the remaining side', () => {
  const { s, fight, left } = split()
  orderUnit(s, left[0].id, 'gate-court')
  fight.step(STREETS.look)
  expect(left.map(u => u.order)).toEqual(['gate-court', 'barracks'])
})

it('keeps the original route if the other side is cut off', () => {
  const { s, fight, left } = split()
  s.fields.forge.fill(Infinity)
  fight.step(STREETS.look)
  expect(left.map(u => u.order)).toEqual(['barracks', 'barracks'])
})
