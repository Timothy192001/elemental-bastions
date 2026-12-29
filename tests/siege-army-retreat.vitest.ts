import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Tray } from '../src/features/clean-hud-orders/tray.ts'
import plugin from '../src/features/siege-army-retreat/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const step = Army.prototype.step, give = Tray.prototype.give
let stop: () => void
beforeEach(() => { stop = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Army.prototype.step).toBe(step)
  expect(Tray.prototype.give).toBe(give)
})

function march(tier: 'low' | 'medium' | 'high' = 'low', selected = false) {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(1 / 30)
  const army = new Army(m, tier)
  const squads = selected ? [m.scene.squads[0].id] : undefined
  // Use the real Retreat handler and commander, with only the page and wheel stubbed.
  const tray = Object.assign(Object.create(Tray.prototype), {
    match: m, drawer: { hidden: true }, note: { textContent: '' }, given: null, show() {},
    command() {
      const result = m.command({ command: 'regroup', squads })
      return result.ok ? null : result.reason
    },
  }) as Tray
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 30; i++) army.step(1 / 30)
  }
  const roads = () => [0, 4, 8].map(i => army.figures[i].z)
  expect(army.give('charge')).toBeNull()
  run(6)
  return { m, army, tray, run, roads }
}

it.each([['low', 'line'], ['medium', 'wedge'], ['high', 'phalanx']] as const)(
  'walks every %s rank back along its road in %s formation', (tier, shape) => {
    const { army, m, tray, run, roads } = march(tier)
    army.shape = shape
    run(3)
    const before = roads()
    const rally = m.commander.ground.rally
    tray.give('retreat')
    expect(m.commander.ground.rally).toBe(rally)
    expect(tray['given']?.order).toBe(m['last'])
    army.step(0)
    expect(roads()).toEqual(before)
    army.step(1 / 30)
    expect(army.order).not.toBe('hold')
    expect(army.figures.every(f => f.pace < 7.2)).toBe(true)
    run(3)
    for (const [i, z] of roads().entries()) expect(z).toBeLessThan(before[i] - 8)
    run(18)
    const field = m.ground.field
    expect(army.figures.every(f => f.z < field.camp.maxZ + 10 && f.z >= field.bounds.minZ)).toBe(true)
    expect(army.shape).toBe(shape)
    expect(army.brace).toBe(shape === 'phalanx' ? 1 : 0)
  },
)

it('keeps an accepted Hold in place when Retreat is refused on cooldown', () => {
  const { army, m, tray, run, roads } = march()
  expect(army.give('hold')).toBeNull()
  const hold = m['last']
  run(2)
  const before = roads()
  tray.give('retreat')
  expect(m['last']).toBe(hold)
  expect(tray['given']).toBeNull()
  run(3)
  expect(roads()).toEqual(before)
  expect(army.brace).toBe(1)
})

it('allows a new army order to interrupt the withdrawal', () => {
  const { army, tray, run, roads } = march()
  tray.give('retreat')
  run(3)
  const before = roads()
  expect(army.give('gate')).toBeNull()
  run(3)
  expect(army.order).toBe('gate')
  expect(roads()[0]).toBeGreaterThan(before[0] + 8)
})

it('leaves the advance intact when only a selected squad withdraws', () => {
  const { m, army, tray, run, roads } = march('low', true)
  const id = m.scene.squads[0].id
  const before = roads()
  tray.give('retreat')
  run(3)
  expect(m.commander.orders.get(id)?.command).toBe('regroup')
  expect(army.order).toBe('charge')
  for (const [i, z] of roads().entries()) expect(z).toBeGreaterThan(before[i] + 8)
})
