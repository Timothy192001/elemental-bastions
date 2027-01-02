import { afterEach, beforeEach, expect, it } from 'vitest'
import { PART_OF } from '../src/bases/integration/stage3/ground.ts'
import { wallPart } from '../src/bases/siege/walls/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-pincer-wings/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const give = BattlePlans.prototype.give
const fire = Army.prototype.fire
const advance = Army.prototype['advance'], place = Army.prototype['place']
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(BattlePlans.prototype.give).toBe(give)
  expect(Army.prototype.fire).toBe(fire)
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

function pincer() {
  const battle = siege()
  const { m, plan } = battle
  expect(plan.give('pincer')).toBeNull()
  const wall = (side: 'left' | 'right') => wallPart(m.walls, PART_OF[m.ground.field.lanes[side].goal])!
  const strike = () => {
    plan.step(PLAN.form)
    expect(plan.part).toBe('strike')
  }
  return { ...battle, left: wall('left'), right: wall('right'), strike }
}

it.each(['left', 'right'] as const)('sends the Pincer volley to the weaker %s wall and holds aim through impact', side => {
  const battle = pincer()
  const { army, run, strike } = battle
  strike()
  const weak = battle[side], other = side === 'left' ? battle.right : battle.left
  weak.hp *= 0.7
  const hp = weak.hp
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((weak.box.minX + weak.box.maxX) / 2)
  expect(army.tz).toBe(weak.box.minZ)
  const target = army.target
  other.hp *= 0.4
  const untouched = other.hp
  expect(army.fire()).toMatch(/ready in/i)
  expect(army.target).toBe(target)
  run(3)
  expect(weak.hp).toBeLessThan(hp)
  expect(other.hp).toBe(untouched)
  run(6.1)
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((other.box.minX + other.box.maxX) / 2)
})

it.each(['left', 'right'] as const)('breaks a tie for the closer %s wing', side => {
  const battle = pincer()
  const { m, army, strike } = battle
  strike()
  const box = battle[side].box, center = (box.minX + box.maxX) / 2
  const lead = m.scene.squads.find(s => m.commander.orders.get(s.id)?.command === 'flank-' + side)!
  lead.x = center
  lead.z = box.minZ - 3
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo(center)
})

it.each(['reassigned', 'lost', 'breached'])('skips a weaker side once it is %s', reason => {
  const { m, army, strike, left, right } = pincer()
  strike()
  left.hp *= 0.4
  const ids = m.scene.squads.filter(s => m.commander.orders.get(s.id)?.command === 'flank-left').map(s => s.id)
  if (reason === 'reassigned') expect(m.command({ command: 'attack-wall', squads: ids }).ok).toBe(true)
  if (reason === 'lost') for (const id of ids) m.bands.get(id)!.q.members.length = 0
  if (reason === 'breached') left.hp = 0
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((right.box.minX + right.box.maxX) / 2)
})

it.each(['forming', 'turret focus', 'new army order'])('preserves ordinary targeting during %s', reason => {
  const { m, army, strike } = pincer()
  if (reason !== 'forming') strike()
  if (reason === 'turret focus') expect(m.command({ command: 'focus-turrets', squads: [m.scene.squads[0].id] }).ok).toBe(true)
  if (reason === 'new army order') expect(army.give('charge')).toBeNull()
  const before = new Army(m, 'low')
  expect(fire.call(before)).toBeNull()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(before.target)
})
