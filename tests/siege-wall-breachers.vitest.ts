import { afterEach, beforeEach, expect, it } from 'vitest'
import { PART_OF } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { wallPart } from '../src/bases/siege/walls/index.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { giveExtra } from '../src/features/clean-hud-orders/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import plugin from '../src/features/siege-wall-breachers/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const step = Army.prototype.step
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Army.prototype.step).toBe(step)
})

function siege(tier: 'low' | 'medium' | 'high' = 'low') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(0.05)
  const army = new Army(m, tier)
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) army.step(0.05)
  }
  return { m, army, run, fronts: army['fronts'], lanes: m.ground.field.lanes }
}

it.each([['left', 'low', 'line'], ['right', 'medium', 'wedge'], ['center', 'high', 'phalanx']] as const)(
  'brings the %s breachers to the damaged section on Focus Target (%s, %s)', (road, tier, shape) => {
    const { m, army, run, lanes } = siege(tier)
    army.shape = shape
    const target = lanes[road].goal
    wallPart(m.walls, PART_OF[target])!.hp *= 0.5
    for (const gun of m.turrets.turrets) gun.hp = 0
    expect(giveExtra(m, 'focus', () => 'Unexpected turret order')).toMatchObject({ id: 'focus' })
    run(26)
    for (const squad of m.scene.squads) expect(m.commander.orders.get(squad.id)?.target?.id).toBe(target)
    const face = m.ground.field.wall.faceZ
    for (const f of army.figures) {
      if (f.role !== 'breacher') continue
      if (!f.squad.startsWith(road)) expect(f.z).toBeLessThan(face - 10)
    }
    const lead = army.figures.find(f => f.role === 'breacher' && f.squad.startsWith(road))!
    expect(lead.z).toBeGreaterThan(face - 4)
    expect(lead.z).toBeLessThan(face)
    expect(Math.abs(lead.x - lanes[road].line.at(-1)!.x)).toBeLessThan(7)
    expect(army.order).toBe('gate')
    expect(army.shape).toBe(shape)
  },
)

it.each(['column', 'feint'] as const)('follows the main strike of %s and yields to Hold', id => {
  const { m, army, run, fronts, lanes } = siege()
  wallPart(m.walls, PART_OF[lanes.right.goal])!.hp *= 0.4
  const plan = new BattlePlans(m)
  expect(plan.give(id)).toBeNull()
  run(1)
  plan.step(id === 'column' ? PLAN.column : PLAN.form)
  expect(m['last']).toMatchObject({ command: 'attack-wall', target: lanes.right.goal })
  const start = fronts.slice()
  run(1)
  expect(fronts[2] - start[2]).toBeCloseTo(6)
  expect(fronts[0] - start[0]).toBeCloseTo(3.7)
  // Feint uses Regroup to assemble. Let its cooldown expire on the match clock.
  for (let i = 0; i < 100; i++) m.step(0.05)
  expect(army.give('hold')).toBeNull()
  const held = fronts.slice()
  run(1)
  expect(fronts).toEqual(held)
})

it('ignores a rejected switch and keeps untargeted attacks independent', () => {
  const a = siege(), b = siege()
  expect(a.m.command({ command: 'attack-wall', target: a.lanes.left.goal }).ok).toBe(true)
  expect(a.m.command({ command: 'attack-wall', target: a.lanes.right.goal }).ok).toBe(false)
  expect(b.m.command({ command: 'attack-wall' }).ok).toBe(true)
  a.run(1)
  b.run(1)
  expect(a.fronts[1]).toBeGreaterThan(a.fronts[2])
  expect(b.army.order).toBe('charge')
  expect(b.fronts[0]).toBe(b.fronts[1])
  expect(b.fronts[1]).toBe(b.fronts[2])
})

it('restores the tray order even if equipment fails during the step', () => {
  const { army, lanes, m } = siege()
  expect(m.command({ command: 'attack-wall', target: lanes.right.goal }).ok).toBe(true)
  army.afterStep = () => { throw new Error('equipment') }
  expect(() => army.step(0.05)).toThrow('equipment')
  expect(army.order).toBe('gate')
})
