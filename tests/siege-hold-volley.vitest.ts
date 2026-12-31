import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { TROOPS } from '../src/bases/integration/stage3/troops.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import plugin from '../src/features/siege-hold-volley/register.ts'
import walls from '../src/features/siege-wall-volley/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const { give, fire } = Army.prototype
const laneOrder = Orders.prototype.give
const cleanup: (() => void)[] = []
beforeEach(() => {
  for (const p of [plugin, walls]) cleanup.push(p.mount!({} as FeatureContext) as () => void)
})
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  expect(Army.prototype.give).toBe(give)
  expect(Army.prototype.fire).toBe(fire)
  expect(Orders.prototype.give).toBe(laneOrder)
})

function siege(tier: 'low' | 'medium' | 'high' = 'low') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  new Outwatch(m)
  m.begin()
  m.step(0.05)
  const army = new Army(m, tier)
  const squad = m.bands.get(m.scene.squads[0].id)!
  const scouts = m.bands.get('outwatch-scouts')!.q.members
  const bow = m.bands.get('outwatch-wing1')!.q.members[0]
  // The default shot is right beside the lead archer. The threatened
  // soldier is on the other road, far from that archer and his own leader.
  const bait = scouts[0], blade = scouts[1]
  const flank = squad.q.members.at(-1)!
  Object.assign(bait, { x: army.figures[3].x, z: army.figures[3].z + 0.1 })
  Object.assign(flank, { x: 32, z: FACE - 18 })
  Object.assign(blade, { x: flank.x, z: flank.z + 1.5 })
  Object.assign(bow, { x: flank.x, z: flank.z + 12 })
  return { m, army, squad, flank, bait, blade, bow }
}

it.each(['low', 'medium', 'high'] as const)('covers the closest contact on %s and commits just one shot', tier => {
  const { m, army, blade, bait } = siege(tier)
  const impact = vi.spyOn(m, 'strikeAt')
  expect(army.give('hold')).toBeNull()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blade.id)
  expect([army.tx, army.tz]).toEqual([blade.x, blade.z])
  expect(army.give('charge')).toBeNull()
  expect(army.fire()).toMatch(/9s/)
  m.heroTargets('defender')
  for (let i = 0; i < 60; i++) army.step(0.05)
  expect(impact).toHaveBeenCalledTimes(1)
  expect(impact.mock.calls[0].slice(0, 3)).toEqual(['attacker', blade.id, 42])
  expect(blade.hp).toBeLessThan(blade.maxHp)
  expect(bait.hp).toBe(bait.maxHp)
})

it('covers a ranged attacker beyond melee reach, even after the squad has settled', () => {
  const { m, army, squad, flank, bow, blade } = siege()
  expect(army.give('hold')).toBeNull()
  Object.assign(m.commander.orders.get(squad.id)!, { command: null, task: 'hold' })
  blade.z = flank.z + TROOPS.reach + 0.1
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bow.id)
})

it('stays with the remaining line after one squad is reassigned and a repeat Hold fails', () => {
  const { m, army, blade } = siege()
  expect(army.give('hold')).toBeNull()
  expect(m.command({ command: 'flank-left', squads: [m.scene.squads[1].id] }).ok).toBe(true)
  army.step(0.05)
  expect(army.give('hold')).toMatch(/Ready/)
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blade.id)
})

it.each(['regroup', 'detached', 'broken', 'focus', 'out of reach', 'behind wall', 'stunned', 'charge'])(
  'leaves the original target alone for %s', reason => {
    const { m, army, squad, blade, flank, bow, bait } = siege()
    if (reason === 'regroup') expect(m.command({ command: 'regroup' }).ok).toBe(true)
    else expect(army.give('hold')).toBeNull()
    if (reason === 'detached') expect(m.command({ command: 'attack-wall', squads: [squad.id] }).ok).toBe(true)
    if (reason === 'broken') squad.q.broken = true
    if (reason === 'focus') expect(m.command({ command: 'focus-turrets', squads: [m.scene.squads[1].id] }).ok).toBe(true)
    if (reason === 'charge') expect(army.give('charge')).toBeNull()
    if (reason === 'out of reach') {
      blade.z = flank.z + TROOPS.reach + 0.1
      bow.z = flank.z + TROOPS.range + 0.1
    }
    if (reason === 'behind wall') {
      flank.z = FACE - 0.5
      blade.z = bow.z = FACE + 0.5
    }
    if (reason === 'stunned') blade.stunT = bow.stunT = 1
    expect(army.fire()).toBeNull()
    expect(army.target).toBe(bait.id)
  },
)

it('recognizes a champion in striking distance and ignores a routed guard', () => {
  const { m, army, flank } = siege()
  expect(army.give('hold')).toBeNull()
  m.bands.get('outwatch-scouts')!.q.broken = true
  const enemy = m.champions.find(c => c.side === 'defender')!
  Object.assign(enemy, { x: flank.x, z: flank.z + 2.7 })
  expect(army.fire()).toBeNull()
  expect([army.tx, army.tz, army.ty]).toEqual([enemy.x, enemy.z, 1.44])
})

it('ignores a closer fighter striking a squad that left Hold', () => {
  const { m, army, blade } = siege()
  expect(army.give('hold')).toBeNull()
  const id = m.scene.squads[1].id
  expect(m.command({ command: 'attack-wall', squads: [id] }).ok).toBe(true)
  const other = m.bands.get(id)!.q.members[0]
  const closer = m.bands.get('outwatch-scouts')!.q.members[2]
  Object.assign(closer, { x: other.x, z: other.z + 0.5 })
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blade.id)
})

it('covers All from Squad lanes through a detachment and a refused replacement', () => {
  const { m, army, blade } = siege()
  const orders = new Orders(m)
  expect(orders.give('hold', '')).toBeNull()
  expect(orders.give('right', m.scene.squads[1].id)).toBeNull()
  expect(orders.give('center')).toMatch(/Ready/)
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blade.id)
  expect(army.fire()).toMatch(/9s/)
})

it('drops a squad from lane Hold coverage as soon as it leaves', () => {
  const { m, army, squad, bait } = siege()
  const orders = new Orders(m)
  expect(orders.give('hold')).toBeNull()
  expect(orders.give('left', squad.id)).toBeNull()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bait.id)
})

it('does not mistake Center for Hold when a single squad breaks away to hold', () => {
  const { m, army, bait } = siege()
  const orders = new Orders(m)
  expect(orders.give('center')).toBeNull()
  // The lane drawer restores the previous army request after a detachment.
  m.commander.clock += 5
  expect(orders.give('hold', m.scene.squads[1].id)).toBeNull()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bait.id)
})

it('keeps a refused lane Hold from reinterpreting a previous regroup', () => {
  const { m, army, bait } = siege()
  expect(m.command({ command: 'regroup' }).ok).toBe(true)
  expect(new Orders(m).give('hold')).toMatch(/Ready/)
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bait.id)
})
