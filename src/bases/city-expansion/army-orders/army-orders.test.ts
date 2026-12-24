import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import {
  ARMY_CAPTAIN_ZONE, ARMY_ORDERS, ARMY_ORDER_INFO, ArmyCommandController, ArmyOrderType, formation, groundFromLayout, isArmyOrder,
  issueBaseArmyOrder, starterWalkways, type ArmyCallout, type FormationId,
} from './index.ts'
import { assignSlots, placeSlot } from './formations.ts'
import { Navigator } from './ground.ts'
import { ArmySim } from './sim.ts'
import { wheelSpots } from './orders-ui.ts'

const DT = 1 / 30

// --- orders
assert.equal(ARMY_ORDERS.length, 6)
assert.deepEqual([...ARMY_ORDERS].sort(), Object.values(ArmyOrderType).sort())
for (const o of ARMY_ORDERS) assert.ok(ARMY_ORDER_INFO[o].name && ARMY_ORDER_INFO[o].does && isArmyOrder(o))
assert.ok(!isArmyOrder('RETREAT') && !isArmyOrder(null))

// --- formations: everybody has a place of their own, balanced about the middle
for (const id of ['parade', 'march', 'wedge', 'phalanx', 'column'] as FormationId[]) for (const n of [1, 5, 18, 30]) {
  const s = formation(id, n)
  assert.equal(s.length, n)
  assert.ok(Math.abs(s.reduce((a, q) => a + q.x, 0)) < 1e-6, `${id} ${n} leans to a side`)
  for (const a of s) for (const b of s) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.6, `${id} ${n} crowds`)
}
const wedge = formation('wedge', 18)
assert.equal(wedge.filter((s) => s.rank === 0).length, 1, 'one soldier at the point')
assert.ok(wedge.every((s) => s.z <= wedge[0].z))
assert.deepEqual(assignSlots([{ x: 0, z: 0 }, { x: 5, z: 0 }], [{ x: 5, z: 1 }, { x: 0, z: 1 }]), [1, 0])
const ahead = placeSlot({ x: 1, z: 2, yaw: Math.PI / 2 }, { x: 0, z: 3 })
assert.ok(Math.abs(ahead.x - 4) < 1e-9 && Math.abs(ahead.z - 2) < 1e-9, 'yaw turns +z toward +x')

// --- the way round: paths keep out of the buildings
const layout = starterBaseLayout('stone', 1), ground = groundFromLayout(layout), nav = new Navigator(ground)
{
  const path = nav.path(0, 9, ground.gate.x, ground.gate.z)
  assert.ok(path.length > 0)
  let at = { x: 0, z: 9 }
  for (const p of path) {
    for (let k = 0; k <= 1; k += 0.05) assert.ok(nav.free(at.x + (p.x - at.x) * k, at.z + (p.z - at.z) * k), 'the path crosses a solid')
    at = p
  }
}

// --- every order is carried out, in every city
const men = (s: ArmySim) => s.soldiers.filter((m) => m.rank !== 'captain')
FACTION_IDS.forEach((faction, seed) => {
  const base = starterBaseLayout(faction, seed), g = groundFromLayout(base), sim = new ArmySim({ ground: g, squads: 3, squadSize: 6 })
  const hero = { x: 0, z: 9, yaw: 0 }
  let closest = 9
  const run = (seconds: number, until?: () => boolean): number => {
    for (let t = 0; t < seconds; t += DT) {
      const before = sim.soldiers.map((m) => [m.x, m.y, m.z])
      sim.update(DT, hero)
      sim.soldiers.forEach((m, i) => {
        assert.ok(Number.isFinite(m.x + m.y + m.z + m.yaw))
        const [x, y, z] = before[i]
        assert.ok(Math.hypot(m.x - x, m.y - y, m.z - z) < 0.45, `${faction}: soldier ${i} jumps`)
        for (const o of sim.soldiers) if (o.id > m.id && !o.hidden && !m.hidden && Math.abs(o.y - m.y) < 1) closest = Math.min(closest, Math.hypot(o.x - m.x, o.z - m.z))
      })
      if (until?.()) return t
    }
    return seconds
  }
  const arrived = (order: ArmyOrderType, squads = [0, 1, 2], within = 60): void => {
    sim.events.length = 0
    sim.give(order, squads)
    const t = run(within, () => sim.events.some((e) => e.kind === 'arrived' && e.order === order))
    assert.ok(t < within, `${faction}: ${order} not carried out in ${within} s`)
  }

  arrived('HOLD_COURTYARD')
  run(4)
  const yaw = men(sim)[0].yaw
  for (const m of men(sim)) assert.ok(m.stance === 'attention' && Math.abs(Math.sin(m.yaw - yaw)) < 0.05, 'the ranks look one way')

  arrived('DRILL_FORMATION')
  run(40)
  const phases = sim.events.flatMap((e) => (e.kind === 'drill' ? [e.phase] : []))
  assert.deepEqual(phases.slice(0, 4), ['march', 'wedge', 'phalanx', 'march'])

  arrived('MARCH_TO_WAR_GATE')
  for (const m of men(sim)) assert.ok(Math.hypot(m.x - g.gate.x, m.z - g.gate.z) < 12, 'they stand at the gate')

  arrived('PATROL_WALLS')
  run(12)
  assert.ok(men(sim).filter((m) => m.y > 6).length >= 6, 'guards walk the ramparts')
  const then = men(sim).filter((m) => m.y > 6).map((m) => ({ m, x: m.x, z: m.z }))
  run(3)
  assert.ok(then.some((q) => Math.hypot(q.m.x - q.x, q.m.z - q.z) > 1.5), 'and keep walking')

  arrived('GARRISON_TOWERS', [0, 1, 2], 110)
  assert.ok(men(sim).filter((m) => m.y > 10).length >= 2, 'lookouts are up on the towers')

  // Two walk with the hero while the others stay.
  sim.give(null, [0, 1, 2])
  run(110, () => sim.soldiers.every((m) => m.placed))
  arrived('RALLY_TO_HERO', [1])
  for (let i = 0; i < 150; i++) {
    hero.z -= 3.5 * DT
    run(DT)
  }
  for (const m of sim.squad(1)) {
    const d = Math.hypot(m.x - hero.x, m.z - hero.z)
    assert.ok(d < 9 && d > 0.6, `${faction}: the escort is ${d.toFixed(1)} m away`)
  }
  assert.equal(sim.orderOf(0), null)
  assert.ok(closest > 0.3, `${faction}: two soldiers in one place (${closest.toFixed(2)} m)`)
})

// --- nobody left behind without walls: every order still works on the ground
{
  const sim = new ArmySim({ ground: groundFromLayout(layout, { walkways: [] }), squads: 2, squadSize: 4 })
  for (const order of ARMY_ORDERS) {
    sim.give(order, [0, 1])
    for (let t = 0; t < 40; t += DT) sim.update(DT, { x: 0, z: 9, yaw: 0 })
    assert.ok(sim.soldiers.every((m) => m.y === 0 && Number.isFinite(m.x)))
  }
}
assert.ok(starterWalkways(layout).some((w) => w.kind === 'stair'))

// --- the controller
{
  const twin = (): { army: ArmyCommandController; said: ArmyCallout[] } => {
    const army = new ArmyCommandController({ faction: 'tide', seed: 7, quality: 'low' }), said: ArmyCallout[] = []
    army.onCallout((c) => said.push(c))
    return { army, said }
  }
  const a = twin(), b = twin()
  for (const { army } of [a, b]) {
    const reply = issueBaseArmyOrder(army, 'HOLD_COURTYARD')
    assert.ok(reply.accepted && reply.line.length > 0)
    assert.deepEqual(reply.squads, [0, 1, 2])
    for (let t = 0; t < 25; t += DT) army.update(DT)
  }
  assert.deepEqual(a.army.sim.soldiers.map((m) => [m.x, m.z, m.yaw]), b.army.sim.soldiers.map((m) => [m.x, m.z, m.yaw]), 'the same seed plays the same')
  assert.deepEqual(a.said, b.said)
  assert.deepEqual(a.said.map((c) => c.kind), ['order', 'arrived'])

  const { army, said } = a
  const again = army.issue('HOLD_COURTYARD')
  assert.ok(!again.accepted && again.line.length > 0, 'they are there already')
  assert.ok(!army.issue('FLY' as ArmyOrderType).accepted)
  assert.deepEqual(army.issue('RALLY_TO_HERO').squads, [0], 'one squad escorts')
  assert.deepEqual(army.issue('PATROL_WALLS', { squads: [2, 9] }).squads, [2])
  assert.deepEqual(army.status().squads.map((s) => s.order), ['RALLY_TO_HERO', 'HOLD_COURTYARD', 'PATROL_WALLS'])
  assert.ok(army.beginTalk().length > 0 && army.report().length > 0)
  army.endTalk()
  const point = army.interaction()
  assert.equal(point.zoneId, ARMY_CAPTAIN_ZONE)
  assert.match(point.label, /Captain/)
  assert.ok(army.standDown().length > 0 && army.standDown() === '')

  // A tab that slept, a bad clock: nothing breaks.
  for (const dt of [0, -1, NaN, 30]) army.update(dt)
  assert.ok(army.sim.soldiers.every((m) => Number.isFinite(m.x + m.z)))
  const cost = army.info()
  assert.ok(cost.draws <= 5, `${cost.draws} draw calls`)
  assert.ok(cost.triangles < 180_000, `${cost.triangles} triangles on low`)

  const scene = new THREE.Scene(), before = said.length
  scene.add(army.group)
  army.dispose()
  army.dispose()
  army.update(DT)
  assert.ok(!army.issue('DRILL_FORMATION').accepted)
  assert.equal(scene.children.length, 0)
  assert.equal(said.length, before, 'silent once it is gone')
  b.army.dispose()
}

// --- a second city, moved and turned, is the same garrison elsewhere
{
  const origin = { x: 200, z: -40, yaw: 1.1 }
  const here = new ArmyCommandController({ faction: 'gale', seed: 3, quality: 'low' }), there = new ArmyCommandController({ faction: 'gale', seed: 3, quality: 'low', origin })
  const c = here.interaction(), d = there.interaction()
  assert.ok(Math.abs(d.x - (200 + c.x * Math.cos(1.1) + c.z * Math.sin(1.1))) < 1e-6 && Math.abs(d.z - (-40 - c.x * Math.sin(1.1) + c.z * Math.cos(1.1))) < 1e-6)
  assert.notEqual(new ArmyCommandController({ faction: 'stone', seed: 3, quality: 'low' }).captainName, here.captainName)
  here.dispose()
  there.dispose()
}

// --- the wheel fits the smallest phones, without one button over another
for (const [w, h, bw] of [[1280, 800, 132], [844, 390, 132], [667, 375, 132], [390, 844, 112], [360, 640, 112]]) {
  const s = wheelSpots(w, h)
  assert.equal(s.length, 6)
  for (const p of s) assert.ok(Math.abs(p.x) + bw / 2 <= w / 2 && Math.abs(p.y) + 33 <= h / 2, `${w}x${h}: off the page`)
  for (const p of s) for (const q of s) if (p !== q) assert.ok(Math.abs(p.x - q.x) >= bw || Math.abs(p.y - q.y) >= 66, `${w}x${h}: buttons overlap`)
}

console.log('army-orders: ok')
