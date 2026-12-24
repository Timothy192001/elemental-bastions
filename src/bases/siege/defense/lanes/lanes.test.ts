import assert from 'node:assert/strict'
import {
  DEFENDER_SIDE, LANE_IDS, autoDeploy, budgetLeft, defenseBudget, deployProblem, deploySquad, laneStrengths, loseWall,
  makeLaneDefense, postPlace, recallSquad, squadOf, squadsOn, stacksOf, syncSquad, takeOrders,
  type LaneDefense, type LaneGround, type LaneId, type RoutePoint, type SquadSetup, type TroopTier,
} from './index.ts'

// The siege field of EB 3.3, as far as the lanes need it.
const GROUND: LaneGround = {
  wall: { faceZ: 50, thickness: 4, height: 8 },
  lanes: {
    left: { name: 'High Road', line: [{ x: 28, z: -58 }, { x: 40, z: -30 }, { x: 42, z: 0 }, { x: 36, z: 26 }, { x: 34, z: 46 }] },
    center: { name: 'Gate Road', line: [{ x: 0, z: -58 }, { x: -5, z: -30 }, { x: 5, z: 0 }, { x: 0, z: 26 }, { x: 0, z: 46 }] },
    right: { name: 'Low Gully', line: [{ x: -28, z: -58 }, { x: -38, z: -30 }, { x: -44, z: 0 }, { x: -38, z: 26 }, { x: -34, z: 46 }] },
  },
}

const squad = (id: string, count = 4, tier: TroopTier = 1, role: 'vanguard' | 'ranged' = 'vanguard'): SquadSetup => ({ id, troops: [{ role, tier, count }] })
const some = (n: number, count = 4): SquadSetup[] => Array.from({ length: n }, (_, i) => squad(`s${i}`, count))

/** Stands in for the squads' mover: walks each order's route in a straight line from point to point. */
function walker(d: LaneDefense) {
  const men = new Map<string, { x: number; z: number; route: RoutePoint[]; alive: number }>()
  for (const s of d.squads) men.set(s.id, { ...s.muster, route: [], alive: s.troops.reduce((n, t) => n + t.count, 0) })
  const of = (id: string) => {
    const m = men.get(id)
    if (!m) throw new Error(id)
    return m
  }
  /** Checks that nobody crosses the wall's face but through the gate. */
  const step = (metres: number): void => {
    for (const o of takeOrders(d)) of(o.squad).route = [...o.route]
    for (const [id, m] of men) {
      let left = metres
      while (left > 0 && m.route.length) {
        const to = m.route[0]
        const far = Math.hypot(to.x - m.x, to.z - m.z)
        const k = far > left ? left / far : 1
        const z = m.z
        m.x += (to.x - m.x) * k
        m.z += (to.z - m.z) * k
        if (Math.min(z, m.z) < 50 && Math.max(z, m.z) > 50) assert(Math.abs(m.x) < 5, `${id} went through the wall at x ${m.x}`)
        left -= far
        if (k === 1) m.route.shift()
      }
      syncSquad(d, id, { x: m.x, z: m.z, alive: m.alive, arrived: !m.route.length })
    }
  }
  return { of, step }
}

// Squads go where they are sent: every lane, both lines, looking out.
for (const lane of LANE_IDS) {
  for (const line of ['road', 'wall'] as const) {
    const d = makeLaneDefense(GROUND, some(3), 40)
    const w = walker(d)
    assert.equal(deploySquad(d, 's1', lane, line), null)
    assert.equal(squadOf(d, 's1')?.phase, 'marching')
    const [order] = d.orders
    assert.equal(d.orders.length, 1)
    assert(Math.cos(order.yaw) < -0.9, 'looks out at the attackers')
    assert.equal(order.route[order.route.length - 1].y, line === 'wall' ? 8 : 0)
    assert.equal(order.route.some((p) => p.width === 10), line === 'road', 'only the road leads through the gate')
    w.step(400)
    assert.equal(squadOf(d, 's1')?.phase, 'holding')
    const m = w.of('s1')
    const roadX = GROUND.lanes[lane].line[4].x
    assert(Math.abs(m.x - roadX) < 5, `${lane} ${line}: x ${m.x}`)
    assert(line === 'road' ? m.z < 28 && m.z > 24 : m.z === 52, `${lane} ${line}: z ${m.z}`)
    assert.equal(w.of('s0').z, 68, 'the others stay')
    assert.deepEqual(squadsOn(d, lane).map((s) => s.id), ['s1'])
  }
}
assert.equal(DEFENDER_SIDE.left, 'right')

// Posts: two on a road, one on a wall, and never the same place twice.
{
  const d = makeLaneDefense(GROUND, some(5), 40)
  assert.equal(deploySquad(d, 's0', 'left'), null)
  assert.equal(deploySquad(d, 's0', 'left'), 'already-there')
  assert.equal(deploySquad(d, 's1', 'left'), null)
  assert.equal(deploySquad(d, 's2', 'left'), 'lane-full')
  assert.equal(deploySquad(d, 's2', 'left', 'wall'), null)
  assert.equal(deployProblem(d, 's3', 'left', 'wall'), 'lane-full')
  assert.equal(deploySquad(d, 'nobody', 'left'), 'unknown-squad')
  const at = squadsOn(d, 'left').map((s) => s.post && postPlace(d, s.post))
  assert.equal(new Set(at).size, 3)
  assert((at[0]?.z ?? 0) < (at[1]?.z ?? 0), 'the first squad stands furthest out')
}

// The budget: paid on the way out, given back in the yard, gone with the fallen.
{
  assert.equal(defenseBudget(1), 16)
  assert.equal(defenseBudget(10), 70)
  assert.equal(defenseBudget(99), 70)
  assert.equal(defenseBudget(NaN), 16)
  const d = makeLaneDefense(GROUND, [squad('a', 4, 2), squad('b', 3), squad('c', 2)], 11)
  const w = walker(d)
  assert.equal(deploySquad(d, 'a', 'center'), null)
  assert.equal(budgetLeft(d), 3)
  assert.equal(deploySquad(d, 'b', 'right'), null)
  assert.equal(budgetLeft(d), 0)
  assert.equal(deploySquad(d, 'c', 'left'), 'over-budget')
  assert.equal(deploySquad(d, 'a', 'left'), null, 'who is out already is paid for')
  w.step(400)
  w.of('b').alive = 1
  w.step(1)
  assert.equal(budgetLeft(d), 0, 'the fallen stay paid')
  assert.equal(recallSquad(d, 'b'), true)
  assert.equal(recallSquad(d, 'b'), false)
  assert.equal(budgetLeft(d), 0, 'not home yet')
  w.step(400)
  assert.equal(squadOf(d, 'b')?.phase, 'reserve')
  assert.deepEqual({ x: w.of('b').x, z: w.of('b').z }, { ...squadOf(d, 'b')?.muster })
  assert.equal(budgetLeft(d), 1)
  w.of('a').alive = 0
  w.step(1)
  assert.equal(squadOf(d, 'a')?.phase, 'fallen')
  assert.equal(squadsOn(d, 'left').length, 0)
  assert.equal(deploySquad(d, 'a', 'left'), 'fallen')
  assert.deepEqual(squadOf(d, 'a')?.fallen, [{ role: 'vanguard', tier: 2, count: 4 }])
}

// The greenest fall first.
{
  const d = makeLaneDefense(GROUND, [{ id: 'm', troops: [{ role: 'vanguard', tier: 3, count: 1 }, { role: 'ranged', tier: 1, count: 2 }] }], 20)
  deploySquad(d, 'm', 'left')
  takeOrders(d)
  syncSquad(d, 'm', { x: 0, z: 60, alive: 1, arrived: false })
  assert.deepEqual(squadOf(d, 'm')?.troops, [{ role: 'vanguard', tier: 3, count: 1 }])
  assert.deepEqual(squadOf(d, 'm')?.fallen, [{ role: 'ranged', tier: 1, count: 2 }])
}

// A change of mind at any moment, twice running, never takes anyone through the wall.
for (let far = 0; far <= 110; far += 5) {
  for (const [from, line] of [['left', 'road'], ['left', 'wall'], ['center', 'road'], ['right', 'wall']] as const) {
    for (const next of LANE_IDS) {
      const d = makeLaneDefense(GROUND, some(3), 40)
      const w = walker(d)
      deploySquad(d, 's0', from, line)
      w.step(far)
      deploySquad(d, 's0', next, next === from && line === 'road' ? 'wall' : 'road')
      w.step(3)
      recallSquad(d, 's0')
      w.step(3)
      deploySquad(d, 's0', 'right', 'road')
      w.step(500)
      assert.equal(squadOf(d, 's0')?.phase, 'holding')
      assert(w.of('s0').x < -30 && w.of('s0').z < 28)
    }
  }
}

// An order not carried out yet is not taken for done.
{
  const d = makeLaneDefense(GROUND, some(1), 20)
  deploySquad(d, 's0', 'left')
  syncSquad(d, 's0', { x: 0, z: 68, alive: 4, arrived: true })
  assert.equal(squadOf(d, 's0')?.phase, 'marching')
  deploySquad(d, 's0', 'right')
  assert.equal(takeOrders(d).length, 1, 'the later order takes the place of the first')
  assert.equal(takeOrders(d).length, 0)
}

// When a wall falls, whoever held it stands behind the gap, and so does the next squad sent there.
{
  const d = makeLaneDefense(GROUND, some(2), 20)
  const w = walker(d)
  deploySquad(d, 's0', 'right', 'wall')
  w.step(400)
  loseWall(d, 'right')
  loseWall(d, 'right')
  assert.equal(d.orders.length, 1)
  w.step(400)
  assert.equal(squadOf(d, 's0')?.phase, 'holding')
  assert.equal(w.of('s0').z, 60)
  w.of('s0').alive = 0
  w.step(1)
  assert.equal(deploySquad(d, 's1', 'right', 'wall'), null)
  w.step(400)
  assert.equal(w.of('s1').z, 60)
}

// The computer: somebody on every lane it can, within the budget, the same every time.
const held = (d: LaneDefense): LaneId[] => LANE_IDS.filter((l) => squadsOn(d, l).length > 0)
{
  for (let n = 0; n <= 8; n++) {
    for (const budget of [0, 5, 16, 40, 70]) {
      for (const stance of ['sally', 'lockdown'] as const) {
        const d = makeLaneDefense(GROUND, some(n, 5), budget)
        const moves = autoDeploy(d, { stance })
        assert(budgetLeft(d) >= 0)
        assert.equal(held(d).length, Math.min(3, n, Math.floor(budget / 5)))
        assert.deepEqual(moves, autoDeploy(makeLaneDefense(GROUND, some(n, 5), budget), { stance }))
      }
    }
  }
  const one = makeLaneDefense(GROUND, some(1), 40)
  assert.equal(autoDeploy(one)[0].lane, 'center', 'a single squad guards the gate')
}

// Its lines: archers and those told to hold on the wall, sallies on the road; no room there, the other line.
{
  const d = makeLaneDefense(GROUND, [squad('bow', 4, 1, 'ranged'), squad('fist'), { ...squad('out'), order: 'sally' }, { ...squad('in'), order: 'hold' }], 40)
  const line = new Map(autoDeploy(d, { stance: 'sally', reserve: 0 }).map((m) => [m.squad, m.line]))
  assert.equal(line.get('bow'), 'wall')
  assert.equal(line.get('fist'), 'road')
  assert.equal(line.get('out'), 'road')
  const full = makeLaneDefense(GROUND, some(12, 2), 70)
  assert.equal(autoDeploy(full, { reserve: 0 }).length, 9, 'every post is filled, and then it stops')
}

// It keeps a reserve, and sends it where the attack comes.
for (const lane of LANE_IDS) {
  const d = makeLaneDefense(GROUND, some(7), 28)
  assert.equal(autoDeploy(d).length, 5)
  const before = laneStrengths(d)
  const more = autoDeploy(d, { threat: { [lane]: 10 }, reserve: 0 })
  assert.equal(more[0].lane, lane)
  assert(laneStrengths(d)[lane].strength > before[lane].strength)
}

// The army roster's counts.
{
  const none = { 1: 0, 2: 0, 3: 0 }
  assert.deepEqual(stacksOf({ vanguard: { 1: 2, 2: 0, 3: 1 }, ranged: none, shieldbearer: none, breacher: { 1: 0, 2: 1, 3: 0 } }), [
    { role: 'vanguard', tier: 1, count: 2 }, { role: 'vanguard', tier: 3, count: 1 }, { role: 'breacher', tier: 2, count: 1 },
  ])
}

console.log('siege lanes (defense): all tests passed')
