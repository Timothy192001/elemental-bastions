import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-pincer-strength/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const begin = BattlePlans.prototype['begin']
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(BattlePlans.prototype['begin']).toBe(begin)
})

function siege(counts: number[]) {
  const match = new SiegeMatch({
    player: 'attacker', seed: 31, attacker: 'flame', defender: 'stone',
    attackers: ['a', 'b', 'c', 'd'].map(id => ({ id, troops: [{ role: 'vanguard', tier: 2, count: 6 }] })),
    defenders: [], wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  const plan = new BattlePlans(match)
  match.begin()
  match.step(0.05)
  const squads = [...match.bands.values()].filter(b => b.q.side === 'attack').sort((a, b) => b.proxy.x - a.proxy.x)
  squads.forEach((b, i) => b.q.members.splice(counts[i]))
  const orders = () => squads.map(b => match.commander.orders.get(b.id)?.command)
  return { match, plan, squads, orders }
}

it.each([
  { counts: [1, 1, 4, 6], split: 3 },
  { counts: [6, 4, 1, 1], split: 1 },
  { counts: [6, 6, 6, 6], split: 2 },
  { counts: [2, 2, 2, 4], split: 2 }, // same gap either way
])('forms and strikes in road order with $counts soldiers', ({ counts, split }) => {
  const { plan, squads, orders } = siege(counts)
  expect(plan.give('pincer')).toBeNull()
  expect(squads.map(b => plan['members'].get(b.id)?.told))
    .toEqual(counts.map((_, i) => i < split ? 'gather left' : 'gather right'))
  plan.step(PLAN.form)
  expect(orders()).toEqual(counts.map((_, i) => i < split ? 'flank-left' : 'flank-right'))
  expect(squads.map(b => b.q.members.length)).toEqual(counts)
})

it('leaves fallen squads out of a three-squad split', () => {
  const { plan, squads, orders } = siege([6, 0, 3, 3])
  expect(plan.give('pincer')).toBeNull()
  expect(plan['members'].has(squads[1].id)).toBe(false)
  plan.step(PLAN.form)
  expect(orders().filter((_, i) => i !== 1)).toEqual(['flank-left', 'flank-right', 'flank-right'])
})

it('keeps a squad on its original road if moving it would stall the other wing', () => {
  const { match, plan, squads, orders } = siege([1, 1, 4, 6])
  expect(match.command({ command: 'flank-left', squads: [squads[2].id] }).ok).toBe(true)
  expect(plan.give('pincer')).toBeNull()
  plan.step(PLAN.form)
  expect(orders()).toEqual(['flank-left', 'flank-left', 'flank-right', 'flank-right'])
})

it('does not reshuffle on losses or reclaim a squad ordered away during assembly', () => {
  const { match, plan, squads, orders } = siege([1, 1, 4, 6])
  expect(plan.give('pincer')).toBeNull()
  expect(match.command({ command: 'attack-wall', squads: [squads[0].id] }).ok).toBe(true)
  squads[3].q.members.splice(1)
  plan.step(PLAN.form)
  expect(orders()).toEqual(['attack-wall', 'flank-left', 'flank-left', 'flank-right'])
})

it('leaves the Feint lure in place even with uneven squads', () => {
  const { plan, orders } = siege([6, 4, 1, 1])
  expect(plan.give('feint')).toBeNull()
  expect(orders()).toEqual(['regroup', 'shield-march', 'regroup', 'regroup'])
})
