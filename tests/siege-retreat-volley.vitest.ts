import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { TROOPS } from '../src/bases/integration/stage3/troops.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Tray } from '../src/features/clean-hud-orders/tray.ts'
import retreat from '../src/features/siege-retreat-volley/register.ts'
import hold from '../src/features/siege-hold-volley/register.ts'
import rally from '../src/features/siege-rally-cover/register.ts'
import impact from '../src/features/siege-volley-impact/register.ts'
import walls from '../src/features/siege-wall-volley/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const fire = Army.prototype.fire
const give = Tray.prototype.give
const cleanup: (() => void)[] = []
beforeEach(() => {
  for (const plugin of [retreat, hold, rally, impact, walls]) cleanup.push(plugin.mount!({} as FeatureContext) as () => void)
})
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  expect(Army.prototype.fire).toBe(fire)
  expect(Tray.prototype.give).toBe(give)
})

function siege(tier: 'low' | 'medium' | 'high' = 'low', selected = false) {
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
  const guards = m.bands.get('outwatch-scouts')!
  const [blocker, pursuer] = guards.q.members
  const bait = m.bands.get('outwatch-pass1')!.q.members[0]
  Object.assign(bait, { x: army.figures[3].x, z: army.figures[3].z + 0.1 })
  const edge = squad.q.members.at(-1)!
  Object.assign(edge, { x: 25, z: FACE - 30 })
  // Exercise the tray and command path without a page or wheel.
  const tray: Tray = Object.assign(Object.create(Tray.prototype), {
    match: m, drawer: { hidden: true }, note: { textContent: '' }, show() {},
    command() {
      const squads = selected ? [m.scene.squads[0].id] : undefined
      const result = m.command({ command: 'regroup', squads })
      return result.ok ? null : result.reason
    },
  })
  const plan = m.commander.plans.get(m.scene.squads[0].id)!
  function withdraw() {
    tray.give('retreat')
    expect(plan.order.command).toBe('regroup')
    const x = plan.order.x - edge.x, z = plan.order.z - edge.z
    const scale = 5 / Math.sqrt(x * x + z * z)
    Object.assign(blocker, { x: edge.x + scale * x, z: edge.z + scale * z })
  }
  return { m, army, guards, bait, blocker, pursuer, edge, squad, tray, plan, withdraw }
}

it.each(['low', 'medium', 'high'] as const)('covers the route with one committed shot on %s', tier => {
  const { m, army, blocker, bait, withdraw } = siege(tier)
  const hit = vi.spyOn(m, 'strikeAt')
  withdraw()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blocker.id)
  expect([army.tx, army.ty, army.tz]).toEqual([blocker.x, 1.8 * 0.72, blocker.z])
  expect(army.give('gate')).toBeNull()
  expect(army.fire()).toMatch(/9s/)
  m.heroTargets('defender')
  for (let i = 0; i < 60; i++) army.step(0.05)
  expect(hit).toHaveBeenCalledTimes(1)
  expect(hit.mock.calls[0].slice(0, 3)).toEqual(['attacker', blocker.id, 42])
  expect(blocker.hp).toBeLessThan(blocker.maxHp)
  expect(bait.hp).toBe(bait.maxHp)
})

it('covers the route over a trailing pursuer after a detachment and a refused repeat tap', () => {
  const { m, army, edge, pursuer, blocker, withdraw, tray } = siege()
  withdraw()
  Object.assign(pursuer, { x: edge.x, z: edge.z + 1 })
  expect(m.command({ command: 'flank-left', squads: [m.scene.squads[1].id] }).ok).toBe(true)
  tray.give('retreat')
  expect(m['last']?.command).toBe('flank-left')
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blocker.id)
})

it('prioritizes an archer covering the next stretch over a glancing melee threat', () => {
  const { m, army, edge, plan, withdraw } = siege()
  withdraw()
  const bow = m.bands.get('outwatch-wing1')!.q.members[0]
  const dx = plan.order.x - edge.x, dz = plan.order.z - edge.z
  const scale = 16 / Math.sqrt(dx * dx + dz * dz)
  Object.assign(bow, { x: edge.x + scale * dx, z: edge.z + scale * dz })
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bow.id)
})

it('leaves an army volley alone when only a selected squad retreats', () => {
  const { army, bait, withdraw } = siege('low', true)
  withdraw()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bait.id)
})

it('keeps Hold cover after a refused Retreat', () => {
  const { army, edge, blocker, tray } = siege()
  expect(army.give('hold')).toBeNull()
  tray.give('retreat')
  Object.assign(blocker, { x: edge.x, z: edge.z + 1 })
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(blocker.id)
})

it.each(['plain regroup', 'refused', 'reassigned', 'focus', 'arrived', 'broken', 'routed', 'fallen', 'wall', 'stunned',
  'too far', 'behind', 'off road', 'past waypoint', 'other side'])('leaves the original shot alone for %s', reason => {
  const { m, army, edge, blocker, bait, guards, squad, tray, withdraw, plan } = siege()
  if (reason === 'plain regroup' || reason === 'refused') {
    expect(m.command({ command: 'regroup' }).ok).toBe(true)
    if (reason === 'refused') tray.give('retreat')
    Object.assign(blocker, { x: edge.x, z: edge.z + 1 })
  } else withdraw()
  if (reason === 'reassigned') expect(m.command({ command: 'flank-left', squads: [m.scene.squads[0].id] }).ok).toBe(true)
  if (reason === 'focus') expect(m.command({ command: 'focus-turrets', squads: [m.scene.squads[1].id] }).ok).toBe(true)
  if (reason === 'arrived') plan.arrived = true
  if (reason === 'broken') squad.q.broken = true
  if (reason === 'routed') guards.q.broken = true
  if (reason === 'fallen') edge.alive = false
  if (reason === 'wall') guards.onWall = true
  if (reason === 'stunned') blocker.stunT = 1
  if (reason === 'too far') {
    blocker.x += blocker.x - edge.x
    blocker.z += blocker.z - edge.z
  }
  if (reason === 'behind') Object.assign(blocker, { x: edge.x, z: edge.z + 3 })
  if (reason === 'off road') {
    plan.order.x = edge.x
    Object.assign(blocker, { x: edge.x + TROOPS.reach + 0.1, z: edge.z - 3 })
  }
  if (reason === 'past waypoint') {
    Object.assign(plan.order, { x: edge.x, z: edge.z - 3 })
    Object.assign(blocker, { x: edge.x, z: edge.z - 6 })
  }
  if (reason === 'other side') {
    edge.z = FACE + 0.5
    Object.assign(blocker, { x: edge.x, z: FACE - 0.5 })
  }
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bait.id)
})
