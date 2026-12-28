import { afterEach, beforeEach, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { MATCH, SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { tileNow } from '../src/features/clean-hud-orders/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-reserve-orders/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 20
const company = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 6 }] })
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => stop())

function siege(player: 'attacker' | 'defender' = 'attacker') {
  const m = new SiegeMatch({
    seed: 7, attacker: 'flame', defender: 'stone', player,
    attackers: ['a', 'b', 'c', 'd', 'e', 'f'].map(company), defenders: ['g', 'h'].map(company),
    wallLevel: 2, turretLevel: 2, trophies: { attack: 700, defend: 700 },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const plans = new BattlePlans(m)
  const original = m.command
  followersOf(m)
  m.begin()
  const tick = () => {
    m.step(dt)
    plans.step(dt)
    m.events.length = 0
  }
  tick()
  const active = () => [...m.bands.values()].filter(b => b.q.side === 'attack' && b.q.members.length)
  const order = (id: string) => m.commander.orders.get(id)
  function replaceSquad() {
    const before = active()
    for (const s of [...before.at(-1)!.q.members]) {
      for (let i = 0; i < 40 && s.alive; i++) m.strikeAt('defender', s.id, 1e4, 0, s.x, s.z + 1)
    }
    for (let i = 0; i < MATCH.idle / dt + 4; i++) tick()
    const reserve = active().find(b => !before.includes(b))!
    expect(reserve).toBeDefined()
    return order(reserve.id)
  }
  return { m, plans, original, ids: active().map(b => b.id), order, replaceSquad }
}

it('keeps a targeted wall assault going when a squad is sent around the other side', () => {
  const { m, ids, order, replaceSquad } = siege()
  expect(m.command({ command: 'attack-wall', target: 'weak-left' }).ok).toBe(true)
  expect(m.command({ command: 'flank-right', squads: [ids[0]] }).ok).toBe(true)
  expect(replaceSquad()).toMatchObject({ command: 'attack-wall', target: { id: 'weak-left' } })
  expect(order(ids[0])).toMatchObject({ command: 'flank-right', target: { id: 'weak-right' } })
  expect(tileNow(m)).toBe('flank')
})

it('keeps the most recent accepted army order across multiple assignments and a refusal', () => {
  const { m, ids, order, replaceSquad } = siege()
  expect(m.command({ command: 'flank-right' }).ok).toBe(true)
  expect(m.command({ command: 'regroup', squads: ids.slice(0, 2) }).ok).toBe(true)
  expect(replaceSquad()?.command).toBe('flank-right')
  expect(m.command({ command: 'shield-march', lane: 'left' }).ok).toBe(true)
  expect(m.command({ command: 'focus-turrets', squads: [ids[1]] }).ok).toBe(true)
  expect(m.command({ command: 'shield-march', lane: 'center' })).toMatchObject({ ok: false, reason: 'cooldown' })
  expect(replaceSquad()).toMatchObject({ command: 'shield-march', target: { id: 'weak-left' } })
  expect(order(ids[1])?.command).toBe('focus-turrets')
})

it('respects a regroup even when the player sends a detachment ahead', () => {
  const { m, ids, order, replaceSquad } = siege()
  expect(m.command({ command: 'regroup' }).ok).toBe(true)
  expect(m.command({ command: 'attack-wall', squads: [ids[1]] }).ok).toBe(true)
  expect(replaceSquad()?.task).toBe('hold')
  expect(order(ids[1])?.command).toBe('attack-wall')
})

it('allows an active battle plan to assign the incoming squad itself', () => {
  const { m, plans, replaceSquad } = siege()
  expect(m.command({ command: 'flank-right' }).ok).toBe(true)
  expect(plans.give('pincer')).toBeNull()
  expect(replaceSquad()?.command).toBe('regroup')
  expect(plans.plan).toBe('pincer')
})

it('keeps the opening fallback until an army order is given', () => {
  const { m, ids, replaceSquad } = siege()
  expect(m.command({ command: 'flank-left', squads: [ids[0]] }).ok).toBe(true)
  expect(replaceSquad()?.command).toBe('flank-left')
})

it('leaves defense and later matches after teardown untouched', () => {
  const defense = siege('defender')
  expect(defense.m.command).toBe(defense.original)
  stop()
  const next = siege()
  expect(next.m.command).toBe(next.original)
})
