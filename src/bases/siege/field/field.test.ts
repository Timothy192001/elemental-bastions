import assert from 'node:assert/strict'
import {
  FIELD,
  LANE_IDS,
  assaultPoint,
  fieldHeight,
  findRoute,
  inArc,
  isOpen,
  laneAt,
  nearestWaypoint,
  siegeField,
  trapAt,
  turretCanHit,
  turretsOn,
  type SiegeField,
  type Turret,
  type Waypoint,
} from './index.ts'

const point = (f: SiegeField, id: string): Waypoint => {
  const w = f.waypoints.find((p) => p.id === id)
  if (!w) throw new Error(`no waypoint ${id}`)
  return w
}

// The same seed gives the same field; another seed moves things.
assert.deepEqual(siegeField(5), siegeField(5))
assert.notEqual(JSON.stringify(siegeField(5).obstacles), JSON.stringify(siegeField(6).obstacles))

for (let seed = 0; seed < 40; seed++) {
  const f = siegeField(seed)
  const say = (what: string): string => `seed ${seed}: ${what}`

  // Every id is used once.
  const ids = [...f.waypoints, ...f.edges, ...f.obstacles, ...f.traps, ...f.turrets, ...f.cover].map((o) => o.id)
  assert.equal(new Set(ids).size, ids.length, say('ids'))

  // Every walk has room for a squad, all along.
  for (const e of f.edges) {
    const a = point(f, e.a)
    const b = point(f, e.b)
    for (let i = 0; i <= 60; i++) {
      const x = a.x + ((b.x - a.x) * i) / 60
      const z = a.z + ((b.z - a.z) * i) / 60
      assert.ok(isOpen(f, x, z, FIELD.squadRoom), say(`${e.id} blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`))
      // An edge that names no trap crosses none, and one that names a trap can be stepped round.
      if (e.traps.length === 0) assert.equal(trapAt(f, x, z), null, say(`${e.id} hides a trap`))
      if (e.kind === 'lane' && e.a !== 'camp') assert.equal(laneAt(f, x, z), a.lane, say(`${e.id} leaves its road`))
    }
  }

  for (const lane of LANE_IDS) {
    // From the camp to the foot of the wall section the lane is for.
    const goal = f.wall.sections.find((s) => s.id === f.lanes[lane].goal)
    const end = point(f, assaultPoint(lane))
    assert.ok(goal && goal.kind !== 'solid' && end.x > goal.minX && end.x < goal.maxX, say(`${lane} ends at its section`))
    assert.ok(f.wall.faceZ - end.z < 5, say(`${lane} ends at the wall`))
    // Every trap can be walked round, on the lane itself.
    const safe = findRoute(f, 'camp', end.id)
    assert.ok(safe && safe.traps.length === 0, say(`${lane} safe way`))
    assert.ok(safe?.points.every((p) => p === 'camp' || point(f, p).lane === lane), say(`${lane} stays on its lane`))
    // Squads that do not know take the straight way, into them.
    const blind = findRoute(f, 'camp', end.id, { trapCost: 0 })
    assert.equal(blind?.traps.length, lane === 'center' ? 2 : 1, say(`${lane} blind way`))
    assert.ok(blind && safe && blind.length < safe.length)
  }

  // Cover: room to stand, on its road, and it does hide from guns that would otherwise reach.
  let hidden = 0
  for (const c of f.cover) {
    assert.ok(isOpen(f, c.x, c.z), say(`${c.id} has room`))
    const bare = { obstacles: f.obstacles.filter((o) => o.id !== c.rock) }
    hidden += f.turrets.filter((t) => turretCanHit(bare, t, c.x, c.z) && !turretCanHit(f, t, c.x, c.z)).length
  }
  assert.ok(hidden >= 8, say(`rocks hide from ${hidden} guns`))
}

const f = siegeField()

// Left and right as the attackers see them: the game's screen-right is (-cos yaw, sin yaw), at yaw 0 -x.
assert.ok(point(f, 'left-2').x > point(f, 'center-2').x && point(f, 'center-2').x > point(f, 'right-2').x)

// The wall has no holes: its sections meet from edge to edge, with one gate and two weak sections.
assert.equal(f.wall.sections[0].minX, f.bounds.minX)
assert.equal(f.wall.sections[f.wall.sections.length - 1].maxX, f.bounds.maxX)
for (let i = 1; i < f.wall.sections.length; i++) assert.equal(f.wall.sections[i].minX, f.wall.sections[i - 1].maxX)
assert.equal(f.wall.sections.filter((s) => s.kind === 'gate').length, 1)
assert.equal(f.wall.sections.filter((s) => s.kind === 'weak').length, 2)
assert.ok(!isOpen(f, 0, f.wall.faceZ + 1) && !isOpen(f, f.bounds.maxX + 1, 0) && !isOpen(f, 20, 0), 'wall, edge and ridge are solid')

// The ground: roads high and low, flat in the camp and at the wall, never too steep to walk.
assert.ok(fieldHeight(42, 0) > 2.5 && fieldHeight(-44, 0) < -2 && fieldHeight(5, 0) === 0)
for (let x = -60; x <= 60; x += 2) {
  assert.equal(fieldHeight(x, -60) + 0, 0)
  assert.equal(fieldHeight(x, 46) + 0, 0)
  for (let z = -60; z <= 50; z++) {
    const slope = Math.hypot(fieldHeight(x + 0.5, z) - fieldHeight(x, z), fieldHeight(x, z + 0.5) - fieldHeight(x, z)) / 0.5
    assert.ok(slope < 0.5, `slope ${slope.toFixed(2)} at ${x}, ${z}`)
  }
}

// Firing arcs: near, far, aside and behind are safe; so is the camp.
const gun: Turret = { id: 't', tower: '', x: 0, z: 50, height: 11, yaw: Math.PI, halfArc: 0.8, minRange: 8, maxRange: 45 }
assert.ok(inArc(gun, 0, 20) && inArc(gun, 15, 20) && inArc(gun, -15, 20))
assert.ok(!inArc(gun, 0, 45) && !inArc(gun, 0, 0) && !inArc(gun, 30, 40) && !inArc(gun, 0, 70))
const open = { obstacles: [] }
const wallOfRock = { obstacles: [{ id: 'r', kind: 'rock', a: { x: -9, z: 24 }, b: { x: 9, z: 24 }, radius: 1, height: 4 } as const] }
assert.ok(turretCanHit(open, gun, 0, 20) && !turretCanHit(wallOfRock, gun, 0, 20))
assert.ok(turretCanHit(wallOfRock, gun, 0, 10), 'over the top from further back')
for (let x = -40; x <= 40; x += 4) assert.equal(turretsOn(f, x, -62).length, 0, 'no gun reaches the camp')
for (const lane of LANE_IDS) {
  const p = point(f, `${lane}-3`)
  assert.ok(turretsOn(f, p.x, p.z).length >= 1, `${lane} is under fire before the wall`)
}
// Every gun has something to shoot at, and the gate road is the hottest.
for (const t of f.turrets) assert.ok(f.waypoints.some((w) => turretCanHit(f, t, w.x, w.z)), `${t.id} covers a waypoint`)
const heat = (lane: string): number =>
  f.edges.filter((e) => e.a.startsWith(`${lane}-`) && e.b.startsWith(`${lane}-`)).reduce((s, e) => s + e.length * e.exposure, 0)
assert.ok(heat('center') > heat('left') && heat('center') > heat('right'))

// Routing: links let a squad change lanes, shut edges are walked round, cleared traps do not count.
const across = findRoute(f, 'left-1', assaultPoint('center'))
assert.ok(across && across.points[across.points.length - 1] === 'center-4' && across.points[0] === 'left-1')
const direct = findRoute(f, 'center-3', 'center-4')
assert.deepEqual(direct?.points, ['center-3', 'center-4'])
const round = findRoute(f, 'center-3', 'center-4', { closed: ['center-3>center-4'] })
assert.ok(round && direct && round.points.length === 4 && round.length > direct.length)
assert.deepEqual(findRoute(f, 'left-2', 'left-3', { cleared: ['trap-left-2'] }), {
  points: ['left-2', 'left-3'],
  length: f.edges.find((e) => e.id === 'left-2>left-3')?.length,
  traps: [],
})
assert.equal(findRoute(f, 'camp', 'nowhere'), null)
assert.equal(findRoute(f, 'camp', 'left-4', { closed: f.edges.map((e) => e.id) }), null)
assert.deepEqual(findRoute(f, 'camp', 'camp'), { points: ['camp'], length: 0, traps: [] })
// A squad that minds the guns is under fire no more than one that does not.
const fire = (r: { points: string[] } | null): number => {
  let sum = 0
  r?.points.forEach((p, i, all) => {
    const e = f.edges.find((q) => (q.a === p && q.b === all[i + 1]) || (q.b === p && q.a === all[i + 1]))
    if (e) sum += e.length * e.exposure
  })
  return sum
}
assert.ok(fire(findRoute(f, 'camp', 'center-4', { fireCost: 2 })) <= fire(findRoute(f, 'camp', 'center-4')))
assert.equal(nearestWaypoint(f, 1, -69).id, 'camp')
assert.equal(nearestWaypoint(f, 1, -69, 'right').id, 'right-0')

console.log('bases siege field: ok')
