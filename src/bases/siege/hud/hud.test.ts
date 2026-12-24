import assert from 'node:assert/strict'
import { wheelPick, wheelSpot } from '../../../game/move-wheel.ts'
import { sampleSiege } from './lab/sample.ts'
import {
  ORDERS, ORDER_RING, RING_ITEMS, clearPicks, fitMap, giveOrder, headline, inReach, newPicks, orderRequest, prunePicks,
  screenLane, share, stepPick, tapLane, tapSquad, tapStance, tapTrap, wallLook, type OrderId, type SquadView,
} from './rules.ts'

function test(name: string, fn: () => void): void {
  fn()
  console.log(`ok - ${name}`)
}
const fresh = (side: 'attack' | 'defend') => ({ v: sampleSiege(side), p: newPicks() })
const squad = (v: { squads: readonly SquadView[] }, id: string): SquadView => v.squads.find((s) => s.id === id) as SquadView

test('the ring holds every order, and a drag toward one finds it', () => {
  assert.equal(ORDER_RING.length, 8)
  ORDER_RING.forEach((_, i) => {
    const at = wheelSpot(i, RING_ITEMS, 100)
    assert.equal(wheelPick(at.x, at.y, RING_ITEMS), i)
  })
  const x = (id: OrderId): number => wheelSpot(ORDER_RING.indexOf(id), RING_ITEMS, 100).x
  assert.ok(x('flank-left') < -60 && x('flank-right') > 60, 'left lies left, right lies right')
  assert.equal(wheelPick(5, 5, RING_ITEMS), -1, 'a still finger picks nothing')
})

test('nothing chosen orders everybody; chosen squads are named', () => {
  const { v, p } = fresh('attack')
  assert.deepEqual(orderRequest(p, v, 'regroup'), { command: 'regroup' })
  tapSquad(p, v, 'a')
  tapSquad(p, v, 'c')
  assert.deepEqual(orderRequest(p, v, 'scatter'), { command: 'scatter', squads: ['a', 'c'] })
  tapSquad(p, v, 'a')
  assert.deepEqual(p.squads, ['c'])
  tapSquad(p, v, 'd')
  assert.deepEqual(p.squads, ['c'], 'a fallen squad cannot be chosen')
})

test('a chosen road aims the three orders that use one, once', () => {
  const { v, p } = fresh('attack')
  tapLane(p, v, 'left')
  assert.deepEqual(orderRequest(p, v, 'shield-march'), { command: 'shield-march', lane: 'left' })
  assert.deepEqual(orderRequest(p, v, 'attack-wall'), { command: 'attack-wall', target: 'weak-left' })
  assert.deepEqual(orderRequest(p, v, 'focus-turrets'), { command: 'focus-turrets', target: 't4' })
  assert.deepEqual(orderRequest(p, v, 'flank-right'), { command: 'flank-right' })
  giveOrder(p, v, 'regroup')
  assert.equal(p.lane, 'left', 'an order without a road leaves the road chosen')
  assert.deepEqual(giveOrder(p, v, 'attack-wall'), { action: { type: 'order', request: { command: 'attack-wall', target: 'weak-left' } } })
  assert.equal(p.lane, null)
  tapLane(p, v, 'left')
  tapLane(p, v, 'left')
  assert.equal(p.lane, null, 'a second tap lets go')
})

test('orders that make no sense say why', () => {
  const { v, p } = fresh('attack')
  v.lanes[0].wall = 0
  tapLane(p, v, 'left')
  assert.ok('say' in orderRequest(p, v, 'attack-wall'))
  for (const t of v.turrets) t.up = false
  assert.ok('say' in orderRequest(p, v, 'focus-turrets'))
  v.stage = 'inner'
  for (const id of ORDER_RING) assert.equal('say' in orderRequest(p, v, id), !ORDERS[id].inside, id)
  v.stage = 'closed'
  for (const id of ORDER_RING) assert.ok('say' in orderRequest(p, v, id))
  const d = fresh('defend')
  assert.ok('say' in orderRequest(d.p, d.v, 'regroup'))
})

test('a defender sends a squad down a road', () => {
  const { v, p } = fresh('defend')
  assert.deepEqual(tapLane(p, v, 'right'), { action: { type: 'deploy', squad: 'c', lane: 'right' } }, 'the first in reserve when none is chosen')
  tapSquad(p, v, 'a')
  tapSquad(p, v, 'b')
  assert.deepEqual(p.squads, ['b'], 'one at a time')
  assert.ok('say' in (tapLane(p, v, 'left') ?? {}), 'already there')
  assert.deepEqual(tapLane(p, v, 'right'), { action: { type: 'deploy', squad: 'b', lane: 'right' } })
  assert.deepEqual(p.squads, [])
  squad(v, 'c').lane = squad(v, 'd').lane = 'left'
  assert.ok('say' in (tapLane(p, v, 'right') ?? {}), 'no reserve left')
})

test('a defender lays traps where there is room', () => {
  const { v, p } = fresh('defend')
  tapSquad(p, v, 'a')
  tapTrap(p, v, 'sinkpit')
  assert.equal(p.trap, 'sinkpit')
  assert.deepEqual(p.squads, [], 'a trap or a squad, not both')
  assert.ok('say' in (tapLane(p, v, 'right') ?? {}), 'no room there')
  assert.equal(p.trap, 'sinkpit', 'and it is still in hand')
  assert.deepEqual(tapLane(p, v, 'center'), { action: { type: 'trap', trap: 'sinkpit', lane: 'center' } })
  assert.equal(p.trap, null)
  tapTrap(p, v, 'cinder-cache')
  assert.equal(p.trap, null, 'none left')
  v.stage = 'inner'
  tapTrap(p, v, 'sinkpit')
  assert.equal(p.trap, null)
})

test('the stance goes back and forth, for the defender only', () => {
  const { v } = fresh('defend')
  assert.deepEqual(tapStance(v), { action: { type: 'stance', stance: 'sally' } })
  v.stance = 'sally'
  assert.deepEqual(tapStance(v), { action: { type: 'stance', stance: 'lockdown' } })
  assert.equal(tapStance(fresh('attack').v), null)
})

test('what is gone is let go of', () => {
  const { v, p } = fresh('attack')
  tapSquad(p, v, 'a')
  tapSquad(p, v, 'b')
  tapLane(p, v, 'left')
  squad(v, 'a').soldiers = 0
  prunePicks(p, v)
  assert.deepEqual(p, { squads: ['b'], lane: 'left', trap: null })
  v.stage = 'inner'
  prunePicks(p, v)
  assert.equal(p.lane, null)
  clearPicks(p)
  assert.deepEqual(p, newPicks())
})

test('one key walks through every choice and back to none', () => {
  const a = fresh('attack')
  const seen: string[] = []
  for (let i = 0; i < 4; i++) {
    stepPick(a.p, a.v)
    seen.push(a.p.squads.join())
  }
  assert.deepEqual(seen, ['a', 'b', 'c', ''], 'the fallen are passed over')
  const d = fresh('defend')
  const got: string[] = []
  for (let i = 0; i < 7; i++) {
    stepPick(d.p, d.v)
    got.push(d.p.trap ?? d.p.squads.join())
  }
  assert.deepEqual(got, ['a', 'b', 'c', 'd', 'sinkpit', 'bramble-snare', ''])
})

test('the map has your side at the bottom and the roads where the buttons are', () => {
  for (const side of ['attack', 'defend'] as const) {
    const { v } = fresh(side)
    const f = fitMap(v.bounds, side, 92, 92)
    const at = (x: number, z: number) => [f.ax * x + f.az * z + f.a0, f.bx * x + f.bz * z + f.b0]
    for (const [x, z] of [[-60, -62], [60, 58]]) for (const c of at(x, z)) assert.ok(c >= 2.9 && c <= 89.1, `${side} ${c}`)
    const [, camp] = at(0, -58)
    const [, wall] = at(0, 50)
    assert.equal(camp > wall, side === 'attack')
    const xs = [0, 1, 2].map((i) => {
      const end = v.lanes[screenLane(side, i)].line[4]
      return at(end.x, end.z)[0]
    })
    assert.ok(xs[0] < xs[1] && xs[1] < xs[2], side)
  }
})

test('words and shares hold for odd numbers', () => {
  const { v } = fresh('attack')
  assert.equal(headline(v), 'Break the wall')
  v.stage = 'inner'
  assert.equal(headline(v), 'Take the Citadel')
  assert.deepEqual([share(NaN), share(-1), share(2), share(0.5)], [0, 0, 1, 0.5])
  assert.deepEqual([wallLook(1), wallLook(0.2), wallLook(0), wallLook(NaN)], ['whole', 'low', 'open', 'open'])
})

test('thumbs reach the lower sides of a phone, not the middle of its top', () => {
  assert.ok(inReach(150, 200, 844, 390) && inReach(700, 200, 844, 390))
  assert.ok(!inReach(422, 20, 844, 390))
})
