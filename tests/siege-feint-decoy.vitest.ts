import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { COMMANDS, cooldownLeft } from '../src/bases/siege/commands/index.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import decoy from '../src/features/siege-feint-decoy/register.ts'
import cooldown from '../src/features/siege-plan-cooldown/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const { give } = BattlePlans.prototype
const begin = BattlePlans.prototype['begin']
let stop: () => void
beforeEach(() => {
  const unmount = [decoy, cooldown].map(p => p.mount!({} as FeatureContext) as () => void)
  stop = () => { for (const off of unmount.splice(0).reverse()) off() }
})
afterEach(() => {
  stop()
  expect(BattlePlans.prototype.give).toBe(give)
  expect(BattlePlans.prototype['begin']).toBe(begin)
})

function siege() {
  const m = new SiegeMatch({
    seed: 7, player: 'attacker', attacker: 'flame', defender: 'stone', wallLevel: 3, turretLevel: 3,
    attackers: Array.from({ length: 4 }, (_, i) => ({
      id: String(i), troops: [{ role: 'vanguard' as const, tier: 2 as const, count: 6 }],
    })),
    defenders: [], trophies: { attack: 700, defend: 700 },
  })
  extend(m)
  const p = new BattlePlans(m)
  m.begin()
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) {
      m.step(0.05)
      p.step(0.05)
      m.events.length = 0
    }
  }
  run(0.05)
  const ids = [...m.scene.squads].sort((a, b) => b.x - a.x).map(s => s.id)
  const order = (id: string) => m.commander.orders.get(id)!
  const march = (squads: string[]) => expect(m.command({ command: 'shield-march', lane: 'left', squads }).ok).toBe(true)
  return { m, p, run, ids, order, march }
}

it('sends the nearest ready squad down the gate road and keeps it ahead on the long approach', () => {
  const { m, p, run, ids, order, march } = siege()
  march([ids[1]])
  expect(p.give('feint')).toBeNull()
  expect(order(ids[2])).toMatchObject({ command: 'shield-march', target: { id: 'gate' } })
  expect(ids.map(id => order(id).command)).toEqual(['regroup', 'regroup', 'shield-march', 'regroup'])
  expect(cooldownLeft(m.commander, 'shield-march', [ids[1]])).toBeCloseTo(COMMANDS['shield-march'].cooldown)
  run(PLAN.form + 0.1)
  expect(p.part).toBe('strike')
  for (const id of ids) if (id !== ids[2]) {
    expect(order(id).target?.id).toBe('weak-left')
    expect(m.bands.get(id)!.proxy.z).toBeLessThan(m.bands.get(ids[2])!.proxy.z)
  }
})

it('uses the other road when the gate itself is the main target', () => {
  const { m, p, ids, order, march } = siege()
  const gate = m.walls.parts.find(part => part.id === 'war-gate')!
  gate.hp *= 0.5
  march([ids[1]])
  expect(p.give('feint')).toBeNull()
  expect(order(ids[0])).toMatchObject({ command: 'shield-march', target: { id: 'weak-left' } })
  expect(order(ids[1]).command).toBe('regroup')
})

it('leaves a running Shield March intact when nobody can lead', () => {
  const { m, p, ids } = siege()
  expect(p.give('column')).toBeNull()
  const before = p.info()
  const last = m['last']
  const group = m.commander.plans.get(ids[0])!.group
  expect(p.give('feint')).toBe('Ready in 20 s.')
  expect(p.info()).toEqual(before)
  expect(m['last']).toBe(last)
  for (const id of ids) expect(m.commander.plans.get(id)!.group).toBe(group)
})

it('reports the first available shield and accepts the order as soon as it returns', () => {
  const { m, p, run, ids, order, march } = siege()
  expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
  march([ids[3]])
  run(3.2)
  march(ids.slice(0, 3))
  expect(p.give('feint')).toBe('Ready in 17 s.')
  expect(p.plan).toBeNull()
  run(17)
  expect(p.give('feint')).toBeNull()
  expect(order(ids[3]).target?.id).toBe('gate')
  expect(order(ids[3]).command).toBe('shield-march')
})

it('preserves the normal decoy, individual orders and the reverse cooldown check', () => {
  const { m, p, ids, order, run } = siege()
  expect(p.give('feint')).toBeNull()
  expect(order(ids[1]).target?.id).toBe('gate')
  expect(p.give('feint')).toBe('Under way already.')
  expect(p.give('column')).toBe('Ready in 20 s.')
  expect(m.command({ command: 'focus-turrets', squads: [ids[1]] }).ok).toBe(true)
  run(1)
  expect(order(ids[1]).command).toBe('focus-turrets')
  expect(p.plan).toBe('feint')
})

it('ignores fallen squads and keeps the normal refusal with only one squad left', () => {
  const { m, p, ids, march } = siege()
  march(ids.slice(0, 2))
  for (const id of ids.slice(2)) m.bands.get(id)!.q.members.length = 0
  expect(p.give('feint')).toBe('Ready in 20 s.')
  m.bands.get(ids[1])!.q.members.length = 0
  expect(p.give('feint')).toBe('It takes two squads.')
  m.phase = 'stage2_inner_citadel'
  expect(p.give('feint')).toBe('Only before the walls.')
})
