import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Orders, sides, type Side } from '../src/features/siege-bf-lane-orders/orders.ts'
import { guide } from '../src/features/siege-bf-lane-orders/ranks.ts'
import plugin from '../src/features/siege-charge-continuity/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const give = Orders.prototype.give, step = Army.prototype.step
let off: () => void
beforeEach(() => { off = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  off()
  expect(Orders.prototype.give).toBe(give)
  expect(Army.prototype.step).toBe(step)
})

function march(side: Side) {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(1 / 30)
  const a = new Army(m, 'high'), o = new Orders(m)
  guide(o, [a])
  expect(o.give(side)).toBeNull()
  function run(n: number) {
    for (let i = 0; i < n; i++) {
      m.commander.clock += 1 / 30
      a.step(1 / 30)
    }
  }
  run(250)
  return { m, a, o, run }
}

function sameMarch(a: Army, control: Army) {
  expect(a['goalZ']).toEqual(control['goalZ'])
  expect(a['goalX']).toEqual(control['goalX'])
  expect(a.figures.map(f => [f.x, f.z])).toEqual(control.figures.map(f => [f.x, f.z]))
}

it.each(sides)('keeps all files on course when the army repeats %s', side => {
  const { m, a, o, run } = march(side), control = march(side)
  const previous = o.find('a4')!.request
  expect(o.give(side)).toBeNull()
  expect(o.find('a4')!.request).not.toBe(previous)
  expect(m['told'].get('a4')).toBe(o.find('a4')!.request)
  expect(o.give(side)).toMatch(/Ready/)
  run(1)
  control.run(1)
  sameMarch(a, control.a)
  run(60)
  control.run(60)
  sameMarch(a, control.a)
})

it('tracks separate starting points through individual and shared orders, then Charge', () => {
  const { a, o, run } = march('left'), control = march('left')
  expect(o.give('left', 'a4')).toBeNull()
  run(250)
  control.run(250)
  sameMarch(a, control.a)
  expect(o.give('left')).toBeNull()
  run(1)
  control.run(1)
  sameMarch(a, control.a)
  expect(o.give('charge', 'a4')).toBeNull()
  expect(control.o.give('charge', 'a4')).toBeNull()
  run(30)
  control.run(30)
  sameMarch(a, control.a)
})

it('only preserves the continuing squads when one changes roads', () => {
  const { o, a, run } = march('gate'), control = march('gate')
  for (const group of [{ o, run }, control]) {
    expect(group.o.give('right', 'a4')).toBeNull()
    group.run(100)
  }
  expect(o.give('gate')).toBeNull()
  expect(control.o.give('gate', 'a4')).toBeNull()
  run(45)
  control.run(45)
  sameMarch(a, control.a)
})
