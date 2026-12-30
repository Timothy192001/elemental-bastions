import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PART_OF } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { wallPart } from '../src/bases/siege/walls/index.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-column-volley/register.ts'
import walls from '../src/features/siege-wall-volley/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const fire = Army.prototype.fire
const give = BattlePlans.prototype.give
const cleanup: (() => void)[] = []
beforeEach(() => {
  for (const p of [plugin, walls]) cleanup.push(p.mount!({} as FeatureContext) as () => void)
})
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  expect(Army.prototype.fire).toBe(fire)
  expect(BattlePlans.prototype.give).toBe(give)
})

function siege(road: 'center' | 'left' | 'right' = 'left', level = 4) {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: level, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  new Outwatch(m)
  m.begin()
  m.step(0.05)
  const plans = new BattlePlans(m)
  const army = new Army(m, 'low')
  const wall = wallPart(m.walls, PART_OF[m.ground.field.lanes[road].goal])!
  wall.hp *= 0.6
  // A scout beside the lead archer would normally draw the volley.
  const scout = m.bands.get('outwatch-scouts')!.q.members[0]
  scout.x = army.figures[3].x
  scout.z = army.figures[3].z + 1
  const guns = m.turrets.turrets.filter(t => m['turretLanes'].get(t.id)?.includes(road))
  return { m, army, plans, guns, scout }
}

it.each(['left', 'center', 'right'] as const)('covers the %s road through launch, even if the plan changes in flight', road => {
  const { m, army, plans, guns } = siege(road)
  expect(plans.give('column')).toBeNull()
  expect(plans.info().main).toBe(road)
  const gun = guns[0]
  const before = gun.hp
  const strike = vi.spyOn(m, 'strikeAt')
  const targets = vi.spyOn(m, 'heroTargets')
  expect(army.fire()).toBeNull()
  expect(targets).toHaveBeenCalledTimes(1)
  expect([army.tx, army.ty, army.tz]).toEqual([gun.x, gun.y * 0.72, m.ground.field.wall.faceZ])
  const target = army.target
  expect(army.give('gate')).toBeNull()
  expect(army.fire()).toMatch(/9s/)
  m.heroTargets('defender')
  for (let i = 0; i < 60; i++) army.step(0.05)
  expect(strike).toHaveBeenCalledTimes(1)
  expect(strike.mock.calls[0].slice(0, 3)).toEqual(['attacker', target, 42])
  expect(gun.hp).toBeLessThan(before)
  expect(m.counter.focus).toBeNull()
})

it('concentrates on the weaker gun until it falls, then covers the same road', () => {
  const { army, plans, guns } = siege('center')
  expect(plans.give('column')).toBeNull()
  guns[1].hp = 1
  expect(army.fire()).toBeNull()
  expect(army.tx).toBe(guns[1].x)
  for (let i = 0; i < 181; i++) army.step(0.05)
  expect(guns[1].hp).toBe(0)
  expect(army.fire()).toBeNull()
  expect(army.tx).toBe(guns[0].x)
})

it.each([false, true])('responds to a turret aiming at a marching squad only while it belongs to the column (detached %s)', detached => {
  const { m, army, plans, guns } = siege('center')
  expect(plans.give('column')).toBeNull()
  const id = m.scene.squads[0].id
  guns[0].hp = 10
  guns[1].phase = 'windup'
  guns[1].target = id
  if (detached) expect(m.command({ command: 'flank-right', squads: [id] }).ok).toBe(true)
  expect(army.fire()).toBeNull()
  expect(army.tx).toBe(guns[detached ? 0 : 1].x)
})

it.each(['focus', 'assault', 'replaced', 'routed', 'no battery', 'feint', 'plain order'])('preserves ordinary aim for %s', reason => {
  const { m, army, plans, scout } = siege('right', reason === 'no battery' ? 1 : 4)
  if (reason === 'plain order') expect(m.command({ command: 'shield-march', lane: 'right' }).ok).toBe(true)
  else expect(plans.give(reason === 'feint' ? 'feint' : 'column')).toBeNull()
  if (reason === 'focus') expect(m.command({ command: 'focus-turrets', squads: [m.scene.squads[0].id] }).ok).toBe(true)
  if (reason === 'assault') {
    plans.step(PLAN.column)
    expect(plans.part).toBe('strike')
  }
  if (reason === 'replaced') expect(army.give('charge')).toBeNull()
  if (reason === 'routed') for (const s of m.scene.squads) m.bands.get(s.id)!.q.broken = true
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(scout.id)
})

it('keeps covering the road once the column sets off and a repeat plan is refused', () => {
  const { m, army, plans, guns } = siege()
  expect(plans.give('column')).toBeNull()
  for (let i = 0; i < 400; i++) {
    m.step(0.05)
    plans.step(0.05)
    if (m.scene.squads.some(s => m.commander.orders.get(s.id)?.task === 'march')) break
  }
  expect(m.scene.squads.some(s => m.commander.orders.get(s.id)?.task === 'march')).toBe(true)
  expect(plans.give('column')).toBeTruthy()
  expect(army.fire()).toBeNull()
  expect(army.tx).toBe(guns[0].x)
})
