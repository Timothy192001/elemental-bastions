import assert from 'node:assert/strict'
import { SQUAD, flankSide, formSquads, holdsPost, leaderPace, leaderWaypoint, slotPoint, wedgeSlot, type Marcher } from './squad.ts'

const m = (id: number, x: number, z: number, goal = 'core:fire', gx = 100, gz = 0): Marcher => ({ id, x, z, goal, gx, gz });

// grouping: same goal and close together = one squad, led by the one nearest the goal
{
  const sq = formSquads([m(1, 0, 0), m(2, 3, 1), m(3, -2, 2), m(4, 5, -1)])
  const lead = sq.get(4)!
  assert.equal(lead.rank, 0)
  assert.equal(lead.size, 4)
  for (const id of [1, 2, 3]) assert.equal(sq.get(id)!.leaderId, 4)
  assert.deepEqual([1, 2, 3].map((id) => sq.get(id)!.rank).sort(), [1, 2, 3])
  // a different goal, or far away: its own squad
  const two = formSquads([m(1, 0, 0), m(2, 2, 0, 'centre', 0, 0), m(3, -60, 0)])
  assert.equal(two.get(2)!.leaderId, 2)
  assert.equal(two.get(3)!.leaderId, 3)
  assert.equal(two.get(1)!.leaderId, 1)
  // a squad never grows past maxSize
  const many = formSquads(Array.from({ length: 10 }, (_, i) => m(i + 1, i * 0.5, 0)))
  const sizes = new Map<number, number>()
  for (const s of many.values()) sizes.set(s.leaderId, s.size)
  assert.ok([...sizes.values()].every((n) => n <= SQUAD.maxSize))
  assert.equal([...sizes.values()].reduce((a, b) => a + b, 0), 10)
}

// wedge: leader in front, then pairs either side, each row further back
{
  assert.deepEqual(wedgeSlot(0), { right: 0, back: 0 })
  const a = wedgeSlot(1)
  const b = wedgeSlot(2)
  const c = wedgeSlot(3)
  assert.ok(a.right > 0 && b.right < 0 && a.back === b.back && c.back > a.back)
  // heading +x: back is -x; "right" of +x (z forward = +z) is -z
  const p = slotPoint(10, 0, 1, 0, 1)
  assert.ok(p.x < 10 && p.z < 0)
  // slots never sit on top of each other
  const pts = [0, 1, 2, 3, 4, 5].map((r) => slotPoint(0, 0, 0, 1, r))
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) > 1.5)
}

// flanking: about half the squads, the same answer each time; the waypoint swings to the side, then closes in
{
  let flanks = 0
  for (let id = 1; id <= 400; id++) {
    const s = flankSide(id, 'core:air')
    assert.equal(s, flankSide(id, 'core:air'))
    if (s) flanks++
  }
  assert.ok(flanks > 140 && flanks < 260, `flanking squads ${flanks} / 400`)
  const straight = leaderWaypoint(0, 0, 60, 0, 0)
  assert.deepEqual(straight, { x: 60, z: 0 })
  const wide = leaderWaypoint(0, 0, 60, 0, 1)
  const other = leaderWaypoint(0, 0, 60, 0, -1)
  assert.ok(Math.abs(wide.z) > 15 && Math.sign(wide.z) === -Math.sign(other.z), 'swings out to its side')
  const close = leaderWaypoint(50, 0, 60, 0, 1)
  assert.deepEqual(close, { x: 60, z: 0 }, 'straight in near the goal')
  // walking the waypoints arrives at the goal from the side
  let x = 0
  let z = 0
  for (let i = 0; i < 400; i++) {
    const w = leaderWaypoint(x, z, 60, 0, 1)
    const d = Math.hypot(w.x - x, w.z - z)
    if (d < 0.5) break
    x += ((w.x - x) / d) * 0.5
    z += ((w.z - z) / d) * 0.5
  }
  assert.ok(Math.hypot(x - 60, z) < 1, 'reaches the goal')
}

// the leader waits for stragglers
assert.equal(leaderPace(0), 1)
assert.equal(leaderPace(SQUAD.lagStart), 1)
assert.ok(leaderPace(5) < 1 && leaderPace(5) > SQUAD.slowest)
assert.equal(leaderPace(50), SQUAD.slowest)

// post holders: the first two of a side in the ring stay
assert.ok(holdsPost(3, [7, 3, 9]))
assert.ok(holdsPost(7, [7, 3, 9]))
assert.ok(!holdsPost(9, [7, 3, 9]))
assert.ok(!holdsPost(2, [7, 3, 9]), 'not in the ring')

console.log('squad tests passed')

// look plan Step 54: wedge to line, arriving, stepping round bodies
{
  const { formationSlot, lineSpread, arriveK, bodyK, CROWD_FLOW, SQUAD: SQ, wedgeSlot: wedge } = await import('./squad.ts')
  assert.deepEqual(formationSlot(3, 0), wedge(3), 'spread 0 is the wedge')
  const line = [1, 2, 3, 4, 5].map((r) => formationSlot(r, 1))
  for (const l of line) assert.ok(l.back <= SQ.lineBack * 2 + 1e-9, 'a line stands abreast')
  assert.ok(new Set(line.map((l) => l.right.toFixed(2))).size === 5, 'no two in the same spot')
  assert.equal(lineSpread(SQ.lineFrom + 5), 0)
  assert.equal(lineSpread(SQ.formUntil), 1)
  assert.equal(arriveK(10), 1)
  assert.equal(arriveK(0), CROWD_FLOW.arriveMin)
  assert.ok(arriveK(1) < arriveK(2))
  assert.equal(bodyK(5), 1)
  assert.ok(bodyK(0.2) < 0.9)
  console.log('squad flow tests passed')
}
