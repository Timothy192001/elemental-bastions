import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PART_OF } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { wallPart } from '../src/bases/siege/walls/index.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import { PLAN } from '../src/features/siege-battle-plans/rules.ts'
import plugin from '../src/features/siege-wall-volley/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const fire = Army.prototype.fire
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(Army.prototype.fire).toBe(fire)
})

function siege() {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  new Outwatch(m)
  m.begin()
  m.step(0.05)
  const army = new Army(m, 'low')
  const wall = (lane: 'left' | 'right' | 'center') => wallPart(m.walls, PART_OF[m.ground.field.lanes[lane].goal])!
  return { m, army, wall }
}

it.each(['left', 'right'] as const)('supports the %s flank and locks the shot until impact', side => {
  const { m, army, wall } = siege()
  const other = side === 'left' ? 'right' : 'left'
  const first = wall(side), second = wall(other)
  const before = first.hp, untouched = second.hp
  const hit = vi.spyOn(m, 'strikeAt')
  expect(army.give(side)).toBeNull()
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((first.box.minX + first.box.maxX) / 2)
  expect(army.tz).toBe(first.box.minZ)
  const target = army.target
  expect(army.give(other)).toBeNull()
  expect(army.fire()).toMatch(/9s/)
  expect(army.target).toBe(target)
  expect(hit).not.toHaveBeenCalled()
  for (let i = 0; i < 61; i++) army.step(0.05)
  expect(hit).toHaveBeenCalledTimes(1)
  expect(hit.mock.calls[0].slice(0, 3)).toEqual(['attacker', target, 42])
  expect(first.hp).toBeLessThan(before)
  expect(second.hp).toBe(untouched)
  for (let i = 0; i < 121; i++) army.step(0.05)
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((second.box.minX + second.box.maxX) / 2)
})

it('keeps the army flank when a detachment takes the opposite road', () => {
  const { m, army, wall } = siege()
  expect(army.give('left')).toBeNull()
  expect(m.command({ command: 'flank-right', squads: [m.scene.squads[0].id] }).ok).toBe(true)
  army.step(0.05)
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((wall('left').box.minX + wall('left').box.maxX) / 2)
})

it('lets an explicit gate order replace the flank even if a repeat flank is refused', () => {
  const { army, wall } = siege()
  expect(army.give('right')).toBeNull()
  expect(army.give('gate')).toBeNull()
  expect(army.give('right')).toMatch(/Ready/)
  expect(army.fire()).toBeNull()
  expect(army.tx).toBeCloseTo((wall('center').box.minX + wall('center').box.maxX) / 2)
})

it.each(['Pincer', 'plain attack', 'turret focus', 'fallen wall', 'last squad reassigned'])('leaves normal targeting intact for %s', reason => {
  const { m, army, wall } = siege()
  if (reason === 'Pincer') {
    const plan = new BattlePlans(m)
    expect(plan.give('pincer')).toBeNull()
    plan.step(PLAN.form)
    expect(plan.part).toBe('strike')
  } else if (reason === 'plain attack') {
    expect(m.command({ command: 'attack-wall' }).ok).toBe(true)
  } else {
    expect(army.give('left')).toBeNull()
    if (reason === 'fallen wall') wall('left').hp = 0
    if (reason === 'turret focus') {
      expect(m.command({ command: 'focus-turrets', squads: [m.scene.squads[0].id] }).ok).toBe(true)
      expect(m.counter.focus).not.toBeNull()
    }
    if (reason === 'last squad reassigned') {
      for (const squad of m.scene.squads) expect(m.command({ command: 'regroup', squads: [squad.id] }).ok).toBe(true)
    }
  }
  const control = new Army(m, 'low')
  control.order = army.order
  expect(fire.call(control)).toBeNull()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(control.target)
})
