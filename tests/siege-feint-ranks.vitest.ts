import { afterEach, beforeEach, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { roads } from '../src/features/siege-bf-battle-line-ai/ground.ts'
import { Lines } from '../src/features/siege-bf-battle-line-ai/lines.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import contact from '../src/features/siege-feint-contact/register.ts'
import muster from '../src/features/siege-feint-muster/register.ts'
import plugin from '../src/features/siege-feint-ranks/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const issue = BattlePlans.prototype['issue']
const read = Lines.prototype['read']
const dt = 1 / 20
let remove: (() => void)[]
beforeEach(() => {
  remove = [contact, muster, plugin].map(p => p.mount!({} as FeatureContext) as () => void)
})
afterEach(() => {
  for (const stop of remove.reverse()) stop()
  expect(BattlePlans.prototype['issue']).toBe(issue)
  expect(Lines.prototype['read']).toBe(read)
})

function siege(lane: typeof roads[number] = 'left') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  extend(m)
  m.begin()
  m.step(dt)
  const plan = new BattlePlans(m)
  const orders = new Orders(m)
  const lines = new Lines(m, [], [], 'low', orders)
  const road = m.ground.field.lanes[lane]
  m.sectionShare = id => id === road.goal ? 0.5 : 1
  expect(plan.give('feint')).toBeNull()
  const main = m.scene.squads.filter(s => m.commander.orders.get(s.id)?.command === 'regroup')
  expect(main).toHaveLength(3)
  const id = main.find(s => m.commander.plans.get(s.id)?.rank === 2)!.id
  const rear = lines['byId'].get(id)!
  const end = { ...m.commander.plans.get(id)!.end }
  expect(end.z).toBeLessThan(road.line[1].z - 8)
  const tick = () => {
    m.step(dt)
    plan.step(dt)
    orders.step()
    lines.step(dt)
    m.events.length = 0
  }
  return { m, plan, orders, lines, road, main, id, rear, end, tick }
}

it.each(roads)('brings the third squad to its own slot on the %s road before the strike', lane => {
  const { m, plan, main, lines, rear, end, tick, road } = siege(lane)
  tick()
  for (const s of main) {
    const unit = lines['byId'].get(s.id)!
    expect(roads[unit.lane]).toBe(lane)
    expect(unit.hold).toEqual(m.commander.plans.get(s.id)!.end)
  }
  for (let i = 0; i < 28 / dt; i++) tick()
  expect(plan.part).toBe('gather')
  expect(Math.abs(rear.band.proxy.z - end.z)).toBeLessThan(5)
  expect(Math.abs(rear.band.proxy.x - end.x)).toBeLessThan(8)
  expect(m.scene.squads.filter(s => m.commander.orders.get(s.id)?.command === 'shield-march')).toHaveLength(1)
  for (let i = 0; i < 20 / dt && plan.part === 'gather'; i++) tick()
  expect(plan.part).toBe('strike')
  for (const s of main) expect(m.commander.orders.get(s.id)?.target?.id).toBe(road.goal)
})

it('keeps a manual Hold at camp even though it also uses regroup', () => {
  const { orders, rear, id, tick, m } = siege()
  tick()
  m.commander.clock += 30
  expect(orders.give('hold', id)).toBeNull()
  for (let i = 0; i < 10; i++) tick()
  expect(rear.action).toBe('hold')
  expect(rear.hold.z).toBeLessThan(m.ground.field.camp.maxZ + 10)
})

it('leaves a squad already beyond its rally slot at its forward post', () => {
  const { rear, end, lines } = siege()
  rear.band.proxy.z = end.z + 24
  lines.step(dt)
  expect(rear.hold.z).toBeGreaterThan(end.z + 12)
})
