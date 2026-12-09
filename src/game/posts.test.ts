import assert from 'node:assert/strict'
import { POSTS, Posts, type PostDef, type PostEvent, type PostUnit, type Team } from './posts.ts'

const def = (id: string, x: number): PostDef => ({ id, name: id.toUpperCase(), x, z: 0, radius: 5 })
const at = (team: Team, x: number, alive = true): PostUnit => ({ team, x, z: 0, alive })
/** Game-sized sim step (game.ts clamps dt to 0.05). */
const DT = 0.05
const T2 = [1000, 1000]
const T4 = [1000, 1000, 1000, 1000]

function run(p: Posts, seconds: number, units: PostUnit[]): PostEvent[] {
  const out: PostEvent[] = []
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i++) out.push(...p.update(DT, units))
  return out
}
const first = (p: Posts) => p.views[0]

// one unit takes a neutral post in about 8 seconds, for any team
for (const team of [0, 1, 3]) {
  const p = new Posts([def('a', 0)], [-1], T4)
  const early = run(p, 7.5, [at(team, 0)])
  assert.equal(first(p).owner, -1)
  assert.ok(Math.abs(first(p).progress - 7.5 / POSTS.captureSeconds) < 1e-6)
  assert.equal(first(p).claim, team)
  assert.equal(early.length, 0)
  const done = run(p, 0.6, [at(team, 0)])
  assert.equal(first(p).owner, team)
  assert.equal(first(p).progress, 1)
  assert.deepEqual(done, [{ type: 'captured', postId: 'a', team }])
}

// more units capture faster, up to the cap
{
  const p = new Posts([def('a', 0)], [-1], T2)
  run(p, 4.1, [at(0, 0), at(0, 1)])
  assert.equal(first(p).owner, 0, 'two units: about 4 s')
  const q = new Posts([def('a', 0)], [-1], T2)
  run(q, 2.8, [at(1, 0), at(1, 0), at(1, 0), at(1, 0), at(1, 0)])
  assert.equal(first(q).owner, 1, 'capped at 3x: about 2.7 s')
}

// units outside the radius or dead do not count
{
  const p = new Posts([def('a', 0)], [-1], T2)
  run(p, 10, [at(0, 6), at(0, 0, false)])
  assert.equal(first(p).owner, -1)
  assert.equal(first(p).progress, 0)
}

// contested: two teams present, nothing moves
{
  const p = new Posts([def('a', 0)], [-1], T4)
  run(p, 3, [at(2, 0)])
  const before = first(p).progress
  const ev = run(p, 5, [at(2, 0), at(3, 1)])
  assert.equal(first(p).contested, true)
  assert.equal(first(p).progress, before)
  assert.equal(ev.filter((e) => e.type === 'contested').length, 1)
}

// taking an owned post: drain to neutral, then fill your own (16 s for one unit)
{
  const p = new Posts([def('a', 0)], [1], T4)
  const ev = run(p, 8.1, [at(2, 0)])
  assert.equal(first(p).owner, -1)
  assert.deepEqual(ev, [{ type: 'neutralized', postId: 'a', from: 1 }])
  run(p, 8.1, [at(2, 0)])
  assert.equal(first(p).owner, 2)
}

// another team's half-taken bar is worn down before you fill yours
{
  const p = new Posts([def('a', 0)], [-1], T4)
  run(p, 4, [at(1, 0)])
  run(p, 4, [at(3, 0)])
  assert.ok(first(p).progress < 0.01 && first(p).owner === -1)
  run(p, 8.2, [at(3, 0)])
  assert.equal(first(p).owner, 3)
}

// left alone: a half-taken neutral post drains, an owned one drifts back to full
{
  const p = new Posts([def('a', 0), def('b', 20)], [-1, 0], T2)
  run(p, 4, [at(1, 0), at(1, 20)])
  assert.ok(first(p).progress > 0.45)
  assert.ok(p.views[1].progress < 0.55 && p.views[1].owner === 0)
  run(p, POSTS.drainSeconds, [])
  assert.equal(first(p).progress, 0)
  assert.equal(first(p).claim, -1)
  run(p, POSTS.driftSeconds, [])
  assert.equal(p.views[1].progress, 1)
}

// bleed: every team below the leader loses a ticket each bleedEvery; a tie bleeds nobody
{
  const p = new Posts([def('a', 0), def('b', 20), def('c', 40)], [0, 0, 1], [100, 100, 100])
  run(p, POSTS.bleedEvery * 3 + 0.01, [])
  assert.deepEqual(p.tickets, [100, 97, 97])
  assert.deepEqual(p.bleeding(), [1, 2])
  const tie = new Posts([def('a', 0), def('b', 20)], [0, 1], [50, 50])
  run(tie, 30, [])
  assert.deepEqual(tie.tickets, [50, 50])
}

// deaths cost a ticket; spawn points are owned, uncontested posts
{
  const p = new Posts([def('a', 0), def('b', 20), def('c', 40)], [0, 0, 1], [10, 10])
  p.onDeath(0)
  p.onDeath(0)
  assert.equal(p.tickets[0], 8)
  assert.deepEqual(p.spawnPoints(0).map((v) => v.id), ['a', 'b'])
  run(p, 0.05, [at(0, 20), at(1, 20)])
  assert.deepEqual(p.spawnPoints(0).map((v) => v.id), ['a'])
  assert.equal(p.nearestSpawn(0, 30, 0)?.id, 'a')
  assert.equal(p.nearestSpawn(1, 0, 0)?.id, 'c')
  assert.equal(new Posts([def('a', 0)], [-1], [5, 5]).nearestSpawn(0, 0, 0), null)
}

// teams drop out at 0 tickets; the last team in wins
{
  const p = new Posts([def('a', 0)], [0], [100, 2, 3])
  const ev = run(p, POSTS.bleedEvery * 2 + 0.01, [])
  assert.deepEqual(ev, [{ type: 'out', team: 1 }])
  assert.equal(p.winner, null)
  const end = run(p, POSTS.bleedEvery, [])
  assert.deepEqual(end, [{ type: 'out', team: 2 }, { type: 'victory', team: 0 }])
  assert.equal(p.winner, 0)
  // nothing changes after the end
  p.onDeath(0)
  assert.equal(p.tickets[0], 100)
  assert.deepEqual(run(p, 10, [at(1, 0)]), [])
}

// an out team no longer bleeds, and does not set the lead
{
  const p = new Posts([def('a', 0), def('b', 20), def('c', 40)], [1, 1, 2], [50, 0, 50])
  run(p, POSTS.bleedEvery * 2 + 0.01, [])
  assert.deepEqual(p.tickets, [48, 0, 50], 'team 2 leads with 1 post; team 0 bleeds')
}

// both last teams out on the same step: a draw
{
  const p = new Posts([def('a', 0), def('b', 20)], [1, 1], [1, 100, 1])
  const ev = run(p, POSTS.bleedEvery + 0.01, [])
  assert.equal(p.winner, 1)
  assert.ok(ev.some((e) => e.type === 'victory'))
  const d = new Posts([def('a', 0)], [-1], [1, 1])
  d.onDeath(0)
  d.onDeath(1)
  assert.deepEqual(run(d, 0.05, []), [{ type: 'out', team: 0 }, { type: 'out', team: 1 }, { type: 'draw' }])
  assert.equal(d.winner, -1)
}

// bad input
assert.throws(() => new Posts([def('a', 0), def('a', 1)], [], T2))
{
  const p = new Posts([def('a', 0)], [-1], T2)
  assert.deepEqual(p.update(NaN, [at(0, 0)]), [])
  assert.deepEqual(p.update(-1, [at(0, 0)]), [])
  assert.deepEqual(p.update(0.05, [at(7, 0)]), [], 'unknown team is ignored')
  assert.equal(first(p).progress, 0)
}

console.log('posts tests passed')
