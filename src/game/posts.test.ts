import { POSTS, Posts, type PostDef, type PostEvent, type PostUnit, type Team } from './posts.ts'

function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg || 'assertion failed')
}
function equal<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) {
    throw new Error(msg || `expected ${String(expected)} but got ${String(actual)}`)
  }
}
function near(actual: number, expected: number, tol: number, msg: string): void {
  if (Math.abs(actual - expected) > tol) throw new Error(`${msg}: expected ${expected} but got ${actual}`)
}

const def = (id: string, x: number): PostDef => ({ id, name: id.toUpperCase(), x, z: 0, radius: 5 })
const at = (team: Team, x: number, alive = true): PostUnit => ({ team, x, z: 0, alive })
/** Game-sized sim step (game.ts clamps dt to 0.05). */
const DT = 0.05

/** Step `seconds` in game-sized slices and collect every event. */
function run(p: Posts, seconds: number, units: PostUnit[]): PostEvent[] {
  const out: PostEvent[] = []
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i++) out.push(...p.update(DT, units))
  return out
}
const first = (p: Posts) => p.views[0]

// one unit takes a neutral post in about 8 seconds, for either team
{
  const p = new Posts([def('a', 0)])
  const early = run(p, 7.5, [at(0, 0)])
  equal(first(p).owner, -1, 'not captured at 7.5 s')
  near(first(p).progress, 7.5 / POSTS.captureSeconds, 1e-6, 'progress after 7.5 s')
  equal(early.length, 0, 'no events before the capture')
  const done = run(p, 0.6, [at(0, 0)])
  equal(first(p).owner, 0, 'captured by 8.1 s')
  equal(first(p).progress, 1, 'progress is full')
  equal(JSON.stringify(done), JSON.stringify([{ type: 'captured', postId: 'a', team: 0 }]), 'one captured event')

  const q = new Posts([def('b', 0)])
  run(q, 8.2, [at(1, 0)])
  equal(q.views[0].owner, 1, 'team 1 can capture too')
  equal(q.views[0].progress, -1, 'team 1 side is negative')
}

// more units capture faster, capped at 3x
{
  const timeToCapture = (n: number): number => {
    const p = new Posts([def('a', 0)])
    const crowd: PostUnit[] = []
    for (let i = 0; i < n; i++) crowd.push(at(0, 0))
    let t = 0
    while (first(p).owner !== 0 && t < 60) {
      p.update(0.01, crowd)
      t += 0.01
    }
    return t
  }
  const t1 = timeToCapture(1)
  const t2 = timeToCapture(2)
  const t3 = timeToCapture(3)
  const t4 = timeToCapture(4)
  const t9 = timeToCapture(9)
  near(t1, 8, 0.05, 'one unit: about 8 s')
  assert(t2 < t1 && t3 < t2, 'more units are faster')
  near(t3, 8 / 3, 0.05, 'three units: a third of the time')
  near(t4, t3, 0.02, 'a fourth unit adds nothing')
  near(t9, t3, 0.02, 'nine units are still capped at 3x')
}

// units outside the radius or dead do nothing
{
  const p = new Posts([def('a', 0)])
  run(p, 3, [at(0, 5.5), at(0, 0, false), at(1, 99)])
  equal(first(p).progress, 0, 'outsiders and the dead do not count')
  run(p, 1, [at(0, 5)])
  assert(first(p).progress > 0, 'standing exactly on the edge counts')
}

// both teams present: contested, progress holds, one event
{
  const p = new Posts([def('a', 0)])
  run(p, 2, [at(0, 0)])
  const held = first(p).progress
  near(held, 0.25, 1e-6, 'progress before the fight')
  const ev = run(p, 5, [at(0, 0), at(1, 1)])
  equal(first(p).progress, held, 'progress frozen while contested')
  equal(first(p).contested, true, 'flag set')
  equal(JSON.stringify(ev), JSON.stringify([{ type: 'contested', postId: 'a' }]), 'event fires once, not every frame')
  run(p, 1, [at(0, 0)])
  equal(first(p).contested, false, 'flag clears')
  assert(first(p).progress > held, 'capture resumes')
}

// an owned post is drained to neutral first, then taken
{
  const p = new Posts([def('a', 0)], [0])
  equal(first(p).progress, 1, 'a starting owner holds the post fully')
  const early = run(p, 7.5, [at(1, 0)])
  equal(first(p).owner, 0, 'still team 0 at 7.5 s')
  equal(early.length, 0, 'no events yet')
  const mid = run(p, 0.6, [at(1, 0)])
  equal(first(p).owner, -1, 'neutral once drained')
  equal(JSON.stringify(mid), JSON.stringify([{ type: 'neutralized', postId: 'a', from: 0 }]), 'neutralized event')
  const late = run(p, 8, [at(1, 0)])
  equal(first(p).owner, 1, 'then team 1 captures it')
  equal(JSON.stringify(late), JSON.stringify([{ type: 'captured', postId: 'a', team: 1 }]), 'captured event')
}

// the owner refills a post that is being drained
{
  const p = new Posts([def('a', 0)], [0])
  run(p, 4, [at(1, 0)])
  near(first(p).progress, 0.5, 1e-6, 'half drained')
  run(p, 4, [at(0, 0)])
  equal(first(p).owner, 0, 'still theirs')
  near(first(p).progress, 1, 1e-6, 'refilled')
}

// a half-taken neutral post falls back to neutral when the capturer leaves
{
  const p = new Posts([def('a', 0)])
  run(p, 4, [at(0, 0)])
  near(first(p).progress, 0.5, 1e-6, 'half taken')
  const ev = run(p, 5, [])
  near(first(p).progress, 0.5 - 5 / POSTS.drainSeconds, 1e-6, 'drains at drainSeconds')
  run(p, 30, [])
  equal(first(p).progress, 0, 'ends at neutral')
  equal(first(p).owner, -1, 'still unowned')
  equal(ev.length, 0, 'no events while fading')
  const q = new Posts([def('b', 0)])
  run(q, 4, [at(1, 0)])
  run(q, 30, [])
  equal(q.views[0].progress, 0, 'works for team 1 too')
}

// an owned post with nobody near drifts back to fully owned
{
  const p = new Posts([def('a', 0)], [0])
  run(p, 4, [at(1, 0)])
  near(first(p).progress, 0.5, 1e-6, 'half drained')
  run(p, 6, [])
  near(first(p).progress, 0.5 + 6 / POSTS.driftSeconds, 1e-6, 'drifts at driftSeconds')
  run(p, 60, [])
  equal(first(p).progress, 1, 'back to full')
  equal(first(p).owner, 0, 'never lost the owner')
  const q = new Posts([def('b', 0)], [1])
  run(q, 4, [at(0, 0)])
  run(q, 3, [])
  near(q.views[0].progress, -0.5 - 3 / POSTS.driftSeconds, 1e-6, 'team 1 drifts negative')
}

// no drift or drain while contested
{
  const p = new Posts([def('a', 0)], [0])
  run(p, 4, [at(1, 0)])
  const held = first(p).progress
  run(p, 10, [at(1, 0), at(0, 0)])
  equal(first(p).progress, held, 'frozen')
}

// tickets: deaths, defaults, bleed
{
  const d = [def('a', 0), def('b', 20), def('c', 40)]
  const p = new Posts(d, [0, 0, 1])
  equal(p.tickets[0], 150, 'default tickets')
  equal(p.tickets[1], 150, 'default tickets')
  p.onDeath(0)
  p.onDeath(1)
  p.onDeath(1)
  equal(p.tickets[0], 149, 'a death costs one ticket')
  equal(p.tickets[1], 148, 'a death costs one ticket')
  const q = new Posts(d, [0, 0, 1], 2)
  for (let i = 0; i < 5; i++) q.onDeath(0)
  equal(q.tickets[0], 0, 'tickets never go below zero')
}
{
  const d = [def('a', 0), def('b', 20), def('c', 40)]
  const p = new Posts(d, [0, 0, 1])
  run(p, 3.5, [])
  equal(p.tickets[1], 150, 'nothing yet at 3.5 s')
  run(p, 0.5, [])
  equal(p.tickets[1], 149, 'first tick at 4 s')
  equal(p.tickets[0], 150, 'the leader never bleeds')
  run(p, 8, [])
  equal(p.tickets[1], 147, 'one ticket every 4 s')
}
{
  const even = new Posts([def('a', 0), def('b', 20)], [0, 1])
  run(even, 20, [])
  equal(even.tickets[0] + even.tickets[1], 300, 'a tie bleeds no one')
  const none = new Posts([def('a', 0), def('b', 20)])
  run(none, 20, [])
  equal(none.tickets[0] + none.tickets[1], 300, 'all neutral bleeds no one')
  const lead = new Posts([def('a', 0), def('b', 20)], [0, -1])
  run(lead, 4, [])
  equal(lead.tickets[1], 149, 'owning one post to none: the empty-handed team bleeds')
}
{
  // the clock restarts when who is behind changes
  const p = new Posts([def('a', 0), def('b', 20)], [0, -1])
  run(p, 3, [])
  equal(p.tickets[1], 150, 'clock at 3 s')
  p.views[1].owner = 1
  p.views[1].progress = -1
  p.views[0].owner = -1
  p.views[0].progress = 0
  run(p, 0.1, [])
  run(p, 3, [])
  equal(p.tickets[0] + p.tickets[1], 300, 'tie in between reset the clock')
}

// victory
{
  const p = new Posts([def('a', 0)], [-1], 2)
  p.onDeath(1)
  p.onDeath(1)
  const ev = p.update(DT, [])
  equal(JSON.stringify(ev), JSON.stringify([{ type: 'victory', team: 0 }]), 'tickets at zero: other team wins')
  equal(p.winner, 0, 'winner recorded')
  equal(p.update(DT, []).length, 0, 'no repeat events')
  p.onDeath(0)
  equal(p.tickets[0], 2, 'nothing changes after the match ends')
}
{
  const p = new Posts([def('a', 0), def('b', 20), def('c', 40)], [0, 0, 1], 2)
  const ev = run(p, 8.5, [])
  equal(JSON.stringify(ev), JSON.stringify([{ type: 'victory', team: 0 }]), 'bleed can end the match')
  equal(p.tickets[1], 0, 'bled dry')
}
{
  const p = new Posts([def('a', 0)], [-1], 1)
  p.onDeath(0)
  p.onDeath(1)
  equal(JSON.stringify(p.update(DT, [])), JSON.stringify([{ type: 'draw' }]), 'both at zero is a draw')
  equal(p.winner, -1, 'draw recorded as -1')
}

// spawn points
{
  const p = new Posts([def('a', 0), def('b', 30), def('c', 60), def('d', 90)], [0, 0, 1, -1])
  equal(p.spawnPoints(0).map((v) => v.id).join(), 'a,b', 'team 0 spawns')
  equal(p.spawnPoints(1).map((v) => v.id).join(), 'c', 'team 1 spawns')
  equal(p.nearestSpawn(0, 5, 0)?.id, 'a', 'nearest owned')
  equal(p.nearestSpawn(0, 28, 3)?.id, 'b', 'nearest owned, other side')
  equal(p.nearestSpawn(1, 0, 0)?.id, 'c', 'team 1 only has c')
  p.update(DT, [at(0, 0), at(1, 1)])
  equal(p.spawnPoints(0).map((v) => v.id).join(), 'b', 'contested posts are not spawn points')
  equal(p.nearestSpawn(0, 1, 0)?.id, 'b', 'nearest skips the contested post')
  const none = new Posts([def('n', 0)])
  equal(none.nearestSpawn(0, 0, 0), null, 'null when a team owns nothing (caller uses its base)')
  equal(none.spawnPoints(1).length, 0, 'empty list when it owns nothing')
}

// views match Gemini's PostView, update in place, and bad input is ignored
{
  const p = new Posts([def('a', 3)], [1])
  const v = p.views[0]
  equal(v.id, 'a', 'id')
  equal(v.name, 'A', 'name')
  equal(v.x, 3, 'x')
  equal(v.z, 0, 'z')
  equal(v.radius, 5, 'radius')
  equal(v.owner, 1, 'owner')
  equal(v.progress, -1, 'team 1 starts at -1')
  equal(v.contested, false, 'contested')
  run(p, 1, [at(0, 3)])
  equal(p.views[0], v, 'same object, updated in place')
  assert(v.progress > -1, 'and it changed')
  const q = new Posts([def('a', 0)])
  equal(q.update(0, [at(0, 0)]).length, 0, 'zero dt is ignored')
  equal(q.update(-1, [at(0, 0)]).length, 0, 'negative dt is ignored')
  equal(q.update(Number.NaN, [at(0, 0)]).length, 0, 'NaN dt is ignored')
  equal(q.views[0].progress, 0, 'and changes nothing')
  let threw = false
  try {
    new Posts([def('x', 0), def('x', 5)])
  } catch {
    threw = true
  }
  assert(threw, 'duplicate ids are rejected')
}

// deterministic: the same inputs always give the same answer
{
  const play = (): string => {
    const p = new Posts([def('a', 0), def('b', 20), def('c', 40)], [0, -1, 1])
    run(p, 12, [at(1, 0), at(0, 20), at(0, 21)])
    run(p, 12, [at(1, 0), at(1, 20)])
    return JSON.stringify({ v: p.views, t: p.tickets, w: p.winner })
  }
  equal(play(), play(), 'deterministic')
}

console.log('posts tests passed')
