import { afterEach, beforeEach, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { laneAt } from '../src/features/siege-bf-battle-line-ai/ground.ts'
import { Lines } from '../src/features/siege-bf-battle-line-ai/lines.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import { FieldArmy } from '../src/features/siege-field-army/siege.ts'
import plugin from '../src/features/siege-local-hold/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const read = Lines.prototype['read'], send = Lines.prototype['send']
let off: ReturnType<NonNullable<typeof plugin.mount>>
beforeEach(() => { off = plugin.mount!({ mode: 'siege' } as FeatureContext) })
afterEach(() => {
  off?.()
  expect(Lines.prototype['read']).toBe(read)
  expect(Lines.prototype['send']).toBe(send)
})

function setup() {
  const m = new SiegeMatch({
    seed: 11, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    player: 'attacker', trophies: { attack: 800, defend: 800 }, wallLevel: 4, turretLevel: 4,
  })
  extend(m)
  const watch = new Outwatch(m), field = new FieldArmy(m)
  m.hero = { up: true, x: 0, z: -162, yaw: 0 }
  m.begin()
  const orders = new Orders(m)
  const lines = new Lines(m, [watch, field], [], 'low', orders)
  function run(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      m.step(0.05)
      orders.step()
      lines.step(0.05)
    }
  }
  run(4)
  return { m, orders, lines, run }
}

it.each([['a1', 'left'], ['a4', 'right']] as const)('stops %s crossing to the %s wing and keeps its next charge aimed', (id, side) => {
  const { m, orders, lines, run } = setup()
  try {
    expect(orders.give(side, id)).toBeNull()
    run(8)
    const u = lines['byId'].get(id)!
    const { x, z } = u.band.proxy
    expect(orders.give('hold', id)).toBeNull()
    run(4)
    const goal = { ...u.route[0] }
    expect(Math.abs(goal.x - x)).toBeLessThan(1)
    expect(Math.abs(goal.z - z)).toBeLessThan(1)
    expect(u.lane).toBe(laneAt(m.ground.field, goal.x, goal.z))
    expect(orders.give('hold', id)).toMatch(/Ready/)
    run(60)
    expect(u.route[0]).toEqual(goal)
    expect(Math.abs(u.band.proxy.x - x)).toBeLessThan(3)
    expect(orders.give('charge', id)).toBeNull()
    run(4)
    expect(u.action).toBe('charge')
    expect(u.lane).toBe(side === 'left' ? 1 : 2)
    expect(m.commander.plans.get(id)?.target?.id).toBe(m.ground.field.lanes[side].goal)
  } finally { lines.dispose() }
})

it('tests distance on both axes and keeps a fixed destination after a shove', () => {
  const { orders, lines } = setup()
  try {
    const u = lines['byId'].get('a1')!
    const post = lines.lanes[u.lane].posts[1]
    const spot = { x: post.x + 6, z: post.z + 6 }
    Object.assign(u.band.proxy, spot)
    expect(orders.give('hold', 'a1')).toBeNull()
    lines.step(0.2)
    expect(u.route[0]).toEqual(spot)
    Object.assign(u.band.proxy, post)
    lines.step(0.2)
    expect(u.route[0]).toEqual(spot)
    expect(u.anchor).toBeNull()
  } finally { lines.dispose() }
})

it('keeps nearby cover and formation spacing, even on an army-wide Hold', () => {
  const { orders, lines } = setup()
  try {
    const first = lines['byId'].get('a2')!, second = lines['byId'].get('a3')!
    const post = lines.lanes[0].posts[1]
    first.band.proxy.x = second.band.proxy.x = post.x
    first.band.proxy.z = second.band.proxy.z = post.z - 2
    expect(orders.give('hold')).toBeNull()
    lines.step(0.2)
    expect(first.anchor).toBe(post)
    expect(first.route[0].z).toBe(post.z)
    expect(second.route[0].z).toBeCloseTo(post.z - 2.7)
  } finally { lines.dispose() }
})

it('keeps separate positions for All and lets a broken squad fall back', () => {
  const { orders, lines } = setup()
  try {
    const a = lines['byId'].get('a2')!, b = lines['byId'].get('a3')!
    const post = lines.lanes[0].posts[1]
    const left = { x: post.x + 18, z: post.z }
    const right = { x: post.x - 18, z: post.z }
    Object.assign(a.band.proxy, left)
    Object.assign(b.band.proxy, right)
    expect(orders.give('hold')).toBeNull()
    lines.step(0.2)
    expect(a.route[0]).toEqual(left)
    expect(b.route[0]).toEqual(right)
    a.band.q.broken = true
    lines.step(0.2)
    a.band.q.broken = false
    lines.step(0.2)
    expect(a.retreat).toBe(true)
    expect(a.route[0]).toEqual(a.home)
    expect(b.route[0]).toEqual(right)
  } finally { lines.dispose() }
})
