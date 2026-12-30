import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { COMMANDS } from '../src/bases/siege/commands/index.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-pincer-staging/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const issue = BattlePlans.prototype['issue']
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(BattlePlans.prototype['issue']).toBe(issue)
})

function siege(side: 'left' | 'right', depth: number) {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(0.05)
  const plan = new BattlePlans(m)
  const own = [...m.bands.values()].filter(b => b.q.side === 'attack')
  const wing = own.filter(b => (b.proxy.x > 0) === (side === 'left'))
  const other = own.filter(b => !wing.includes(b))
  const node = m.commander.nodes.get(side + '-' + depth)!
  function move(b: typeof wing[number], x: number, z: number) {
    for (const s of b.q.members) {
      s.x += x - b.proxy.x
      s.z += z - b.proxy.z
      s.tx = s.x
      s.tz = s.z
    }
    b.proxy.x = x
    b.proxy.z = z
  }
  wing.forEach((b, i) => move(b, node.x, node.z + 3 * i))
  const end = (b: typeof wing[number]) => m.commander.plans.get(b.id)!.end.z
  return { m, plan, node, wing, other, end, move }
}

it.each(['left', 'right'] as const)('keeps the advanced %s wing near its post until both sides strike', side => {
  const { m, plan, wing, other, end, node } = siege(side, 3)
  const rally = m.commander.ground.rally
  expect(plan.give('pincer')).toBeNull()
  expect(plan.part).toBe('gather')
  expect(m.commander.ground.rally).toBe(rally)
  for (const b of wing) expect(Math.abs(end(b) - node.z)).toBeLessThan(PLAN.near)
  const opposite = side === 'left' ? 'right' : 'left'
  for (const b of other) expect(Math.abs(end(b) - m.ground.field.lanes[opposite].line[1].z)).toBeLessThan(PLAN.near)

  for (let i = 0; i < 180; i++) {
    m.step(0.05)
    plan.step(0.05)
    m.events.length = 0
  }
  for (const b of wing) expect(b.proxy.z).toBeGreaterThan(node.z - PLAN.near)
  plan.step(PLAN.form)
  for (const b of wing) expect(m.commander.orders.get(b.id)?.command).toBe('flank-' + side)
  for (const b of other) expect(m.commander.orders.get(b.id)?.command).toBe('flank-' + opposite)
})

it.each(['left', 'right'] as const)('uses the last %s road point reached by both squads', side => {
  const { plan, m, wing, move, end, node } = siege(side, 4)
  const road = m.commander.nodes.get(side + '-2')!
  move(wing[0], road.x, road.z)
  expect(plan.give('pincer')).toBeNull()
  for (const b of wing) expect(Math.abs(end(b) - road.z)).toBeLessThan(PLAN.near)
  expect(end(wing[1])).toBeLessThan(node.z)
})

it('keeps the gathering off the assault point and respects the existing regroup cooldown', () => {
  const { m, plan, wing, end } = siege('left', 4)
  const squad = wing[0].id
  expect(m.command({ command: 'regroup', squads: [squad] }).ok).toBe(true)
  const prior = end(wing[0])
  expect(plan.give('pincer')).toBeNull()
  expect(end(wing[0])).toBe(prior)
  expect(m.commander.orders.get(wing[1].id)?.command).not.toBe('regroup')
  m.commander.clock += COMMANDS.regroup.cooldown
  plan.step(PLAN.look)
  const road = m.commander.nodes.get('left-3')!
  for (const b of wing) expect(Math.abs(end(b) - road.z)).toBeLessThan(PLAN.near)
})

it('leaves the first junction in place for a wing still coming out of camp', () => {
  const { m, plan, wing, move, end } = siege('right', 2)
  const start = m.commander.nodes.get('right-0')!
  move(wing[0], start.x, start.z)
  expect(plan.give('pincer')).toBeNull()
  for (const b of wing) expect(Math.abs(end(b) - m.ground.field.lanes.right.line[1].z)).toBeLessThan(PLAN.near)
})

it('falls back to the normal rally on a closed route and preserves a direct order', () => {
  const { m, plan, wing } = siege('left', 2)
  const command = m.command
  const attempts: string[] = []
  m.command = request => {
    if (request.command === 'regroup' && request.squads?.includes(wing[0].id)) {
      const post = m.commander.ground.rally![0]
      attempts.push(post)
      if (post === 'left-2') return { ok: false, reason: 'no-way', wait: 0 }
    }
    return command.call(m, request)
  }
  expect(plan.give('pincer')).toBeNull()
  expect(attempts).toEqual(['left-2', 'left-1'])
  expect(m.command({ command: 'focus-turrets', squads: [wing[0].id] }).ok).toBe(true)
  plan.step(PLAN.form)
  expect(m.commander.orders.get(wing[0].id)?.command).toBe('focus-turrets')
})
