import { afterEach, beforeEach, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { MATCH, SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import charge from '../src/features/siege-charge-reserves/register.ts'
import reserves from '../src/features/siege-reserve-orders/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

let stop: () => void
let leave: () => void
beforeEach(() => {
  stop = charge.mount!({} as FeatureContext) as () => void
  leave = reserves.mount!({} as FeatureContext) as () => void
})
afterEach(() => { leave(); stop() })

function siege() {
  const company = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 6 }] })
  const m = new SiegeMatch({
    seed: 11, attacker: 'flame', defender: 'stone', player: 'attacker',
    attackers: [...'abcdef'].map(company), defenders: ['g', 'h'].map(company),
    wallLevel: 2, turretLevel: 2, trophies: { attack: 700, defend: 700 },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  followersOf(m)
  m.begin()
  const tick = () => { m.step(0.05); m.events.length = 0 }
  tick()
  const ids = m.scene.squads.map(s => s.id)
  const order = (id: string) => m.commander.orders.get(id)!
  const army = new Army(m, 'low')
  function lose(...fallen: string[]) {
    for (const id of fallen) {
      for (const s of [...m.bands.get(id)!.q.members]) {
        for (let i = 0; i < 40 && s.alive; i++) m.strikeAt('defender', s.id, 1e4, 0, s.x, s.z + 1)
      }
    }
    tick()
    tick()
    return m.scene.squads.filter(s => !ids.includes(s.id)).map(s => s.id)
  }
  function checkOrders() {
    for (let i = 0; i < MATCH.idle * 20; i++) tick()
  }
  return { m, ids, army, lose, order, checkOrders }
}

it('fills both empty roads in the same reserve check without rerouting the surviving squads', () => {
  const { m, ids, army, lose, order, checkOrders } = siege()
  expect(army.give('charge')).toBeNull()
  const last = m['last']
  expect(last?.command).toBe('scatter')
  const gate = ids.filter(id => order(id).target?.id === 'gate')
  const group = m.commander.plans.get(gate[0])!.group
  const incoming = lose(...ids.filter(id => !gate.includes(id)))
  expect(incoming).toHaveLength(2)
  for (const id of incoming) expect(order(id).task).toBe('hold')
  checkOrders()
  expect(incoming.map(id => order(id).target?.id).sort()).toEqual(['weak-left', 'weak-right'])
  for (const id of incoming) expect(order(id).task).toBe('advance')
  for (const id of gate) expect(m.commander.plans.get(id)?.group).toBe(group)
  expect(m['last']).toBe(last)
})

it('counts surviving troops and respects a separate squad order and a rejected repeat', () => {
  const { m, army, ids, order, lose, checkOrders } = siege()
  expect(army.give('charge')).toBeNull()
  const [a, b] = ids.filter(id => order(id).target?.id === 'gate')
  const flank = ids.find(id => order(id).target?.id === 'weak-right')!
  const s = m.bands.get(flank)!.q.members[0]
  for (let i = 0; i < 40 && s.alive; i++) m.strikeAt('defender', s.id, 1e4, 0, s.x, s.z + 1)
  expect(m.command({ command: 'attack-wall', target: 'gate', squads: [a] }).ok).toBe(true)
  const last = m['last']
  expect(m.command({ command: 'scatter' }).ok).toBe(false)
  const [reserve] = lose(b)
  checkOrders()
  expect(order(reserve).target?.id).toBe('weak-right')
  expect(order(a).target?.id).toBe('gate')
  expect(m['last']).toBe(last)
})

it('leaves a reinforcement with its own order and honors a later Hold', () => {
  const { m, army, ids, order, lose, checkOrders } = siege()
  expect(army.give('charge')).toBeNull()
  const [a, b] = lose(ids[0], ids[1])
  expect(m.command({ command: 'flank-left', squads: [a] }).ok).toBe(true)
  checkOrders()
  expect(order(a).command).toBe('flank-left')
  expect(order(b).command).toBe('attack-wall')
  expect(army.give('hold')).toBeNull()
  checkOrders()
  for (const id of [a, b]) expect(order(id).command).not.toBe('attack-wall')
})

it('does not expand a squad-only Scatter or act after teardown', () => {
  for (const all of [false, true]) {
    const { m, ids, order, lose, checkOrders } = siege()
    if (all) stop()
    expect(m.command({ command: 'scatter', squads: all ? undefined : ids.slice(0, 2) }).ok).toBe(true)
    const [reserve] = lose(ids[0])
    checkOrders()
    expect(order(reserve).task).toBe('hold')
  }
})
