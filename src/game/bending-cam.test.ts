import assert from 'node:assert/strict'
import { DUEL_CAM, liftOver, makeDuelCam, outOfPosts, punchIn, spring, stepDuelCam, turnShare, type CamPost } from './bending-cam.ts'

// the spring gets there, never goes past, whatever the frame rate
for (const hz of [30, 60, 120]) {
  let x = 0, v = 0
  for (let i = 0; i < hz; i++) {
    ;[x, v] = spring(x, v, 1, 0.13, 1 / hz)
    assert.ok(x <= 1 + 1e-9)
  }
  assert.ok(x > 0.999, `${hz} Hz: ${x}`)
}

// a dodge at 12 m/s out of standing: the picture starts gently, stays close and never jumps
for (const hz of [30, 60, 120]) {
  const c = makeDuelCam()
  stepDuelCam(c, 0, 0, 0, 1 / hz)
  let p = 0, last = 0, lastV = 0, jerk = 0
  for (let i = 0; i < hz; i++) {
    if (i < hz * 0.35) p += 12 / hz
    stepDuelCam(c, p, 0, 0, 1 / hz)
    const sp = (c.x - last) * hz
    jerk = Math.max(jerk, Math.abs(sp - lastV) / hz * hz * (1 / hz))
    assert.ok(p - c.x <= DUEL_CAM.behind + 1e-9)
    last = c.x
    lastV = sp
  }
  assert.ok(Math.abs(c.x - p) < 0.02, 'caught up')
  assert.ok(jerk < 0.35, `${hz} Hz jerk ${jerk}`)
}
// a new round is a cut
{
  const c = makeDuelCam()
  stepDuelCam(c, 0, 0, 0, 0.016)
  stepDuelCam(c, 20, 1, 0, 0.016)
  assert.deepEqual([c.x, c.y, c.vx], [20, 1, 0])
}

// it turns slower the closer the two are, and at full speed at fighting distance
assert.ok(turnShare(0) === DUEL_CAM.near && turnShare(9) === 1)
for (let d = 0; d < 6; d += 0.2) assert.ok(turnShare(d + 0.2) >= turnShare(d))

// walls: a wall between is looked over, one off to the side or low is not
const wall: CamPost[] = [-1, 0, 1].map((x) => ({ x, z: -2.5, r: 0.5, top: 2.6 }))
{
  const low = wall.map((p) => ({ ...p, top: 2.4 }))
  const up = liftOver(0, 1.25, 0, 0, 2.7, -5, low)
  assert.ok(up > 0)
  const y = 1.25 + (2.7 + up - 1.25) * 0.5
  assert.ok(y >= 2.4 + DUEL_CAM.over - 1e-6, 'the line clears its top')
  // (a taller one is not climbed to the sky: it is a ghost where the player stands behind it, see-through.ts)
  assert.equal(liftOver(0, 1.25, 0, 0, 2.7, -5, wall.map((p) => ({ ...p, top: 3.4 }))), DUEL_CAM.most)
  assert.equal(liftOver(0, 1.25, 0, 0, 2.7, -5, wall.map((p) => ({ ...p, x: p.x + 6 }))), 0)
  assert.equal(liftOver(0, 1.25, 0, 0, 2.7, -5, wall.map((p) => ({ ...p, top: 0.6 }))), 0)
  assert.ok(liftOver(0, 1.25, 0, 0, 2.7, -5, [{ x: 0, z: -0.8, r: 0.5, top: 3.4 }]) <= DUEL_CAM.most)
}
// ... and the camera is never inside one, from any side
for (let a = 0; a < 6.28; a += 0.3) assert.ok(outOfPosts(1 + Math.sin(a) * 0.6, -2.5 + Math.cos(a) * 0.6, wall) > 2.6)
assert.equal(outOfPosts(0, 3, wall), -Infinity)

// the push of a blow: small, none with Reduce Motion
assert.ok(punchIn(0.3, false) < 0.06 && punchIn(1, false) <= 0.5 && punchIn(1, true) === 0)
console.log('bending-cam tests passed')
