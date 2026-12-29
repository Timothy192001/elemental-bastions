import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-pincer-wings/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const give = BattlePlans.prototype.give
const advance = Army.prototype['advance'], place = Army.prototype['place']
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(BattlePlans.prototype.give).toBe(give)
  expect(Army.prototype['advance']).toBe(advance)
  expect(Army.prototype['place']).toBe(place)
})

function siege(tier: 'low' | 'medium' | 'high' = 'low') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(1 / 20)
  const army = new Army(m, tier)
  const plan = new BattlePlans(m)
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) army.step(1 / 20)
  }
  return { m, army, plan, run, fronts: army['fronts'] }
}

it.each([['low', 'line'], ['medium', 'wedge'], ['high', 'phalanx']] as const)(
  'forms both %s wings and brings both breacher teams to the wall in %s', (tier, shape) => {
    const { m, army, plan, run, fronts } = siege(tier)
    army.shape = shape
    const start = fronts[0]
    expect(plan.give('pincer')).toBeNull()
    army.step(0)
    expect(fronts[1]).toBe(start)
    run(8)
    const { lanes, wall } = m.ground.field
    expect(fronts[0]).toBe(start)
    expect(fronts[1]).toBe(lanes.left.line[1].z)
    expect(fronts[2]).toBe(lanes.right.line[1].z)

    // Use the plan's own formation deadline to release both parties.
    plan.step(PLAN.form)
    expect(plan.part).toBe('strike')
    run(1)
    const pace = shape === 'phalanx' ? 0.78 : 1
    expect(fronts[0] - start).toBeCloseTo(3.7 * pace)
    expect(fronts[1] - lanes.left.line[1].z).toBeCloseTo(6 * pace)
    expect(fronts[2] - lanes.right.line[1].z).toBeCloseTo(6 * pace)
    run(19)
    for (const i of [6, 10]) {
      const f = army.figures[i]
      expect(f.role).toBe('breacher')
      expect(f.z).toBeGreaterThan(wall.faceZ - 4)
      expect(f.z).toBeLessThan(wall.faceZ)
      expect(f.x * (i === 6 ? 1 : -1)).toBeGreaterThan(25)
    }
    expect(army.shape).toBe(shape)
  },
)

it('keeps the remaining wing after a detachment and yields to an army order', () => {
  const { m, army, plan, fronts, run } = siege()
  expect(plan.give('pincer')).toBeNull()
  plan.step(PLAN.form)
  run(1)
  const left = m.scene.squads.filter(s => m.commander.orders.get(s.id)?.command === 'flank-left')
  expect(m.command({ command: 'attack-wall', squads: left.map(s => s.id) }).ok).toBe(true)
  run(2)
  expect(army.order).toBe('right')
  expect(fronts[2]).toBeGreaterThan(fronts[1] + 4)
  expect(army.give('charge')).toBeNull()
  expect(plan.plan).toBeNull()
  const before = fronts.slice()
  run(1)
  for (let i = 0; i < 3; i++) expect(fronts[i] - before[i]).toBeCloseTo(5.6)
})

it('leaves a separate siege on its own flank and never recalls an advanced wing', () => {
  const a = siege(), b = siege()
  expect(a.army.give('charge')).toBeNull()
  a.run(7)
  const before = a.fronts.slice()
  expect(a.plan.give('pincer')).toBeNull()
  a.run(1)
  expect(a.fronts).toEqual(before)
  a.plan.step(PLAN.form)
  a.run(1)
  expect(b.army.give('left')).toBeNull()
  b.run(2)
  expect(b.fronts[1]).toBeGreaterThan(b.fronts[2] + 4)
  expect(b.fronts[0]).toBe(b.fronts[2])
})
