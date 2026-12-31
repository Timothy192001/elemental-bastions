import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import { guide } from '../src/features/siege-bf-lane-orders/ranks.ts'
import plugin from '../src/features/siege-detached-hold/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const move = Army.prototype['move'], give = Orders.prototype.give
let off: () => void
beforeEach(() => { off = plugin.mount!({} as FeatureContext) as () => void })
afterEach(() => {
  off()
  expect(Army.prototype['move']).toBe(move)
  expect(Orders.prototype.give).toBe(give)
})

function siege(tier: 'low' | 'medium' | 'high' = 'low') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  m.begin()
  m.step(1 / 30)
  const a = new Army(m, tier), o = new Orders(m)
  guide(o, [a])
  const run = (n: number) => { for (let i = 0; i < n; i++) a.step(1 / 30) }
  return { m, a, o, run }
}

it.each(['low', 'medium', 'high'] as const)('stops only the selected company during Charge on %s', tier => {
  const { m, a, o, run } = siege(tier)
  expect(o.give('charge')).toBeNull()
  run(60)
  const before = a.figures.map(f => f.z)
  expect(o.give('hold', 'a2')).toBeNull()
  expect(m.commander.orders.get('a2')?.command).toBe('regroup')
  expect(o.find('a2')?.lane).toBeNull()
  run(150)
  const stopped = a.figures.filter((f, i) => Math.abs(f.z - before[i]) < 1)
  expect(stopped).toHaveLength(a.size / 4)
  expect(a.figures.filter((f, i) => f.z > before[i] + 10)).toHaveLength(3 * a.size / 4)
  expect(a.order).toBe('charge')
  expect(o.give('gate', 'a2')).toBeNull()
  const held = stopped.map(f => f.z)
  run(240)
  expect(stopped.every((f, i) => f.z > held[i] + 5)).toBe(true)
})

// Compare against the same march without Rally. This checks membership
// against the lane guide itself, including files sent via a crossing.
it.each(['a1', 'a2', 'a3', 'a4'])('keeps exactly the same files when %s switches from Rally to Hold', id => {
  const { m, a, o, run } = siege()
  m.hero = { up: true, x: 0, z: m.ground.field.camp.maxZ, yaw: 0 }
  expect(o.give('charge')).toBeNull()
  run(30)
  expect(o.give('rally', id)).toBeNull()
  run(1)
  const control = siege()
  expect(control.o.give('charge')).toBeNull()
  control.run(31)
  const selected = a.figures.map((_, i) => a['goalZ'][i] !== control.a['goalZ'][i] || a['goalX'][i] !== control.a['goalX'][i])
  expect(selected.filter(Boolean)).toHaveLength(a.size / 4)
  const before = a.figures.map(f => f.z)
  expect(o.give('hold', id)).toBeNull()
  run(2)
  expect(o.give('hold', id)).toMatch(/Ready/)
  run(100)
  expect(a.figures.map((f, i) => Math.abs(f.z - before[i]) < 1)).toEqual(selected)
})

it('releases held files on a new army order, even outside the lane drawer', () => {
  const { m, a, o, run } = siege()
  expect(o.give('charge')).toBeNull()
  run(20)
  expect(o.give('hold', 'a1')).toBeNull()
  run(30)
  const before = a.figures.map(f => f.z)
  expect(m.command({ command: 'attack-wall', target: 'gate' }).ok).toBe(true)
  run(110)
  expect(a.figures.every((f, i) => f.z > before[i] + 3)).toBe(true)
})

it('keeps the shoulder clear for the hero, then returns to the same spot', () => {
  const { m, a, o, run } = siege()
  expect(o.give('charge')).toBeNull()
  run(60)
  const f = a.figures[8]
  const { x, z } = f
  expect(o.give('hold', 'a1')).toBeNull()
  m.hero = { up: true, x: x - 0.1, z, yaw: 0 }
  run(30)
  expect(f.x - x).toBeGreaterThan(1)
  m.hero.up = false
  run(60)
  expect(Math.abs(f.x - x)).toBeLessThan(0.35)
  expect(Math.abs(f.z - z)).toBeLessThan(0.35)
})

it('keeps a second Hold when the first squad falls', () => {
  const { m, a, o, run } = siege()
  expect(o.give('charge')).toBeNull()
  run(45)
  expect(o.give('hold', 'a1')).toBeNull()
  expect(o.give('hold', 'a3')).toBeNull()
  const before = a.figures.map(f => f.z)
  run(70)
  const stopped = () => a.figures.filter((f, i) => Math.abs(f.z - before[i]) < 1)
  expect(stopped()).toHaveLength(a.size / 2)
  m.bands.get('a1')!.q.members.length = 0
  run(70)
  expect(stopped()).toHaveLength(a.size / 4)
})

it('leaves a squad holding an assigned road in its usual formation', () => {
  const { a, o, run } = siege()
  expect(o.give('right', 'a1')).toBeNull()
  expect(o.give('hold', 'a1')).toBeNull()
  expect(o.find('a1')?.lane).toBe('right')
  run(1)
  const control = siege()
  expect(control.o.give('right', 'a1')).toBeNull()
  off()
  expect(control.o.give('hold', 'a1')).toBeNull()
  control.run(1)
  expect(a['goalX']).toEqual(control.a['goalX'])
  expect(a['goalZ']).toEqual(control.a['goalZ'])
})
