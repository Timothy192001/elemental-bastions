import assert from 'node:assert/strict'
import { ARMY, CROWD_GAIT, armySpot, bakeFrames, cellKey, cellsAround, crowdPose, frameAt, gaitClip, gaitCycles, pickFull, strideStep, thinkInterval, type CrowdLook } from './army.ts'

// baked frames: a loop does not repeat its first frame; a one-shot keeps its last
assert.equal(bakeFrames(1, true, 20), 20)
assert.equal(bakeFrames(1, false, 20), 21)
assert.equal(bakeFrames(0.001, false, 20), 2)

{
  const loop = { start: 10, frames: 20, loop: true }
  const f0 = frameAt(loop, 0, 20)
  assert.deepEqual([f0.a, f0.b, f0.k], [10, 11, 0])
  const mid = frameAt(loop, 0.525, 20) // 10.5 frames
  assert.equal(mid.a, 20)
  assert.equal(mid.b, 21)
  assert.ok(Math.abs(mid.k - 0.5) < 1e-9)
  // the last frame blends back into the first
  const end = frameAt(loop, 0.975, 20)
  assert.equal(end.a, 29)
  assert.equal(end.b, 10)
  // wraps
  const wrap = frameAt(loop, 1.025, 20)
  assert.equal(wrap.a, 10)
  // never outside its span
  for (let t = 0; t < 5; t += 0.013) {
    const f = frameAt(loop, t, 20)
    assert.ok(f.a >= 10 && f.a < 30 && f.b >= 10 && f.b < 30)
  }
}
{
  const once = { start: 40, frames: 9, loop: false }
  const f = frameAt(once, 100, 20)
  assert.deepEqual([f.a, f.b, f.k], [48, 48, 0]) // holds the last frame (a body stays down)
  const g = frameAt(once, -1, 20)
  assert.equal(g.a, 40)
}

// which clip a crowd soldier shows
const dur = { idle: 2, run: 0.8, punch: 0.6, hit: 0.43, death: 1.6, walk: 1.1, sprint: 0.6, stumble: 0.5 }
const base = (): CrowdLook => ({
  alive: true, deadT: 0, downT: -1, fall: 0.45, lie: 0.35, rise: 0.7,
  sinceStagger: Infinity, staggerLen: 0, hitT: Infinity, swing: -1, speed: 0, stride: 0.3, idle: 7,
})
assert.deepEqual(crowdPose(base(), dur), { clip: 'idle', t: 7 })
assert.equal(crowdPose({ ...base(), speed: 4 }, dur).clip, 'run')
assert.ok(Math.abs(crowdPose({ ...base(), speed: 4 }, dur).t - 0.3 * dur.run) < 1e-9, 'stride is in cycles of the clip')
assert.ok(Math.abs(crowdPose({ ...base(), speed: 4, stride: 3.3 }, dur).t - 0.3 * dur.run) < 1e-9, 'wraps')
assert.equal(crowdPose({ ...base(), speed: 1.2 }, dur).clip, 'walk')
assert.equal(crowdPose({ ...base(), speed: 7 }, dur).clip, 'sprint')
assert.equal(crowdPose({ ...base(), speed: 4, swing: 0.5 }, dur).clip, 'punch')
assert.equal(crowdPose({ ...base(), swing: 0.5 }, dur).t, 0.3)
assert.equal(crowdPose({ ...base(), hitT: 0.1, speed: 4 }, dur).clip, 'hit')
// a stagger beats a swing (the stagger cancels it)
assert.equal(crowdPose({ ...base(), swing: 0.2, sinceStagger: 0.3, staggerLen: 0.9 }, dur).clip, 'stumble')
assert.equal(crowdPose({ ...base(), alive: false, deadT: 0.5 }, dur).clip, 'death')
// a knockdown: falls, lies (held at the end), rises (death played backwards), then back up
assert.equal(crowdPose({ ...base(), downT: 0.2 }, dur).clip, 'death')
assert.equal(crowdPose({ ...base(), downT: 0.7 }, dur).t, 1.6)
const rising = crowdPose({ ...base(), downT: 0.8 + 0.35 }, dur)
assert.equal(rising.clip, 'death')
assert.ok(Math.abs(rising.t - 0.8) < 1e-9)
assert.equal(crowdPose({ ...base(), downT: 2 }, dur).clip, 'idle')

// Step 29.2: the clip by speed, and feet that match the ground: a clip's cycles per second times the
// ground its feet cover in one cycle at rate 1 is the soldier's speed (inside the rate limits)
assert.equal(gaitClip(1), 'walk')
assert.equal(gaitClip(4), 'run')
assert.equal(gaitClip(7.5), 'sprint')
for (const speed of [1.4, 3, 5.5, 7]) {
  const c = gaitClip(speed)
  const cps = gaitCycles(speed, 1, dur)
  const ground = cps * dur[c] * CROWD_GAIT.ground[c]
  const rate = speed / CROWD_GAIT.ground[c]
  if (rate >= CROWD_GAIT.rate[0] && rate <= CROWD_GAIT.rate[1]) assert.ok(Math.abs(ground - speed) < 1e-9, `${speed} m/s: feet ${ground}`)
}
assert.ok(gaitCycles(100, 1, dur) <= CROWD_GAIT.rate[1] / dur.sprint + 1e-9, 'rate capped')

// stride: faster runs play the jog faster, within the clip's limits
assert.ok(strideStep(5.5, 1) === 1)
assert.ok(strideStep(20, 1) <= 1.85)
assert.ok(strideStep(1, 1) >= 0.6)

// who is drawn full
{
  const d = [5, 50, 12, 8, 30, Infinity, 20]
  const none = d.map(() => false)
  assert.deepEqual(pickFull(d, none, 3, 34, 3), [0, 3, 2])
  // out of range or dead: never
  assert.deepEqual(pickFull(d, none, 10, 34, 3).sort((a, b) => a - b), [0, 2, 3, 4, 6])
  // one already full keeps it against a slightly nearer one (no flicker)
  const was = d.map((_, i) => i === 6)
  assert.deepEqual(pickFull([5, 18.5, 20], [false, false, true], 2, 34, 3), [0, 2])
  assert.ok(pickFull(d, was, 3, 34, 3).includes(0))
  // ... but not against one much nearer
  assert.deepEqual(pickFull([5, 10, 20], [false, false, true], 2, 34, 3), [0, 1])
  // a falling soldier (-1) keeps its captain first
  assert.equal(pickFull([5, -1, 8], [false, true, false], 1, 34, 3)[0], 1)
  assert.deepEqual(pickFull(d, none, 0, 34, 3), [])
}
assert.ok(ARMY.full[0] <= ARMY.full[1] && ARMY.full[1] <= ARMY.full[2])

// thinking: near or in a small battle at the brain's pace; far in a big battle, slower
assert.equal(thinkInterval(10, 400, 0.1), 0.1)
assert.equal(thinkInterval(80, 21, 0.1), 0.1)
assert.equal(thinkInterval(80, 400, 0.1), ARMY.thinkSlow)
assert.equal(thinkInterval(80, 400, 0.5), 0.5)

// grid
assert.equal(cellKey(0, 0, 10), cellKey(9.9, 9.9, 10))
assert.notEqual(cellKey(0, 0, 10), cellKey(10, 0, 10))
assert.notEqual(cellKey(-0.1, 0, 10), cellKey(0.1, 0, 10))
{
  const cells = cellsAround(5, 5, 4, 10)
  assert.deepEqual(cells, [cellKey(5, 5, 10)])
  const wide = cellsAround(0, 0, 12, 10)
  assert.equal(wide.length, 9 + 7) // -2..1 by -2..1 = 16 cells
  for (const [x, z] of [[11, 11], [-11, 5], [0, -11.9]]) assert.ok(wide.includes(cellKey(x, z, 10)))
}

// the opening army's spiral: spread out, never on top of each other
{
  const pts = Array.from({ length: 60 }, (_, k) => armySpot(k, 10, -5))
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z) > 0.9)
  assert.ok(Math.hypot(pts[0].x - 10, pts[0].z + 5) >= 2)
}

console.log('army tests passed')
