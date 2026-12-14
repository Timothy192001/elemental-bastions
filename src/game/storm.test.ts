// Tests for storm.ts (MASTER_PLAN 9.6 Harmony Storm).
import assert from 'node:assert/strict'
import {
  PIECES, STORM, blastKnock, botStormBlasts, botStormFires, botStormSteer, botWantsStorm, isAssist, canStart, grown, hoverStep, isMulti, killsToFill, nextShot, orbitPoint,
  pieceEl, pieceSlot, regrow, riseHeight, slamHit, slamRing, spinK, stormDamage, stormGain, stormLeft, stormPhase,
  volleyYaws, ARCS, arcPath, jitter, divePhase, diveTime, diveSpot, diveAt, diveHit, rushSpeed, segDist, wardStep,
} from './storm.ts'

const near = (a: number, b: number, e = 1e-6): boolean => Math.abs(a - b) < e

// the meter: about 20 kills fill it, clamped, revives and multi-hits count, nonsense is safe
assert.equal(killsToFill(), 20)
let m = 0
for (let i = 0; i < 19; i++) m = stormGain(m, 'kill')
assert.equal(canStart(m, false), false)
m = stormGain(m, 'kill')
assert.equal(canStart(m, false), true)
assert.equal(canStart(m, true), false)
assert.equal(stormGain(0.99, 'revive'), 1)
assert.ok(near(stormGain(0, 'assist'), STORM.gain.assist))
assert.equal(stormGain(NaN, 'kill'), STORM.gain.kill)
assert.ok(STORM.gain.kill > STORM.gain.assist)
assert.equal(isMulti(2), false)
assert.equal(isMulti(3), true)

// phases: rise, storm, slam, then over; 18 s of storm
assert.equal(stormPhase(-1), null)
assert.equal(stormPhase(0), 'rise')
assert.equal(stormPhase(STORM.rise + 0.01), 'storm')
assert.equal(stormPhase(STORM.rise + STORM.time + 0.01), 'slam')
assert.equal(stormPhase(STORM.rise + STORM.time + STORM.slam + 0.01), null)
assert.equal(STORM.time, 18)
assert.equal(stormLeft(0), STORM.time)
assert.ok(near(stormLeft(STORM.rise + 5), STORM.time - 5))
assert.equal(stormLeft(99), 0)

// rising eases from the ground to the rest height
assert.equal(riseHeight(0), 0)
assert.ok(near(riseHeight(STORM.rise), STORM.hover.rest))
assert.ok(riseHeight(STORM.rise * 0.5) > 0 && riseHeight(STORM.rise * 0.5) < STORM.hover.rest)

// hovering stays 3-8 m up; Jump climbs, letting go settles back to rest
let y: number = STORM.hover.rest
for (let i = 0; i < 200; i++) y = hoverStep(y, true, 0.05)
assert.equal(y, STORM.hover.max)
for (let i = 0; i < 400; i++) y = hoverStep(y, false, 0.05)
assert.ok(near(y, STORM.hover.rest, 0.01))
assert.equal(hoverStep(0, false, 0.01), STORM.hover.min)

// the orbit: 12 pieces, four of each element, in order rock / fire / water
assert.equal(PIECES, 12)
assert.deepEqual([0, 1, 2, 3].map(pieceEl), ['earth', 'fire', 'water', 'earth'])
assert.equal(pieceSlot(11).ring, 2)
assert.equal(pieceSlot(11).slot, 3)
const count = { earth: 0, fire: 0, water: 0 }
for (let i = 0; i < PIECES; i++) count[pieceEl(i)]++
assert.deepEqual(count, { earth: 4, fire: 4, water: 4 })
// each piece stays on its ring's radius, outside the bubble, rock outermost
for (let r = 0; r < STORM.rings.length; r++) {
  for (let s = 0; s < STORM.perRing; s++) {
    for (const t of [0, 0.37, 2.5]) {
      const p = orbitPoint(r, s, t)
      assert.ok(near(Math.hypot(p.x, p.y, p.z), STORM.rings[r].r, 1e-9))
    }
  }
  assert.ok(STORM.rings[r].r - STORM.rings[r].size > STORM.bubble.r)
}
assert.ok(STORM.rings[0].r > STORM.rings[1].r && STORM.rings[1].r > STORM.rings[2].r)
// the rings are tilted: pieces go above and below the middle
const ys = Array.from({ length: 24 }, (_, k) => orbitPoint(2, 0, k / 24 / STORM.rings[2].spin).y)
assert.ok(Math.max(...ys) > 0.5 && Math.min(...ys) < -0.5)
// it moves with time, and faster with speed
const p0 = orbitPoint(0, 0, 0)
const p1 = orbitPoint(0, 0, 0.5)
const p2 = orbitPoint(0, 0, 0.5, 2)
assert.ok(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.1)
assert.ok(Math.hypot(p2.x - p0.x, p2.y - p0.y, p2.z - p0.z) > Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z))
assert.equal(spinK(0), 1)
assert.ok(spinK(12) > spinK(4))
assert.ok(spinK(999) <= 2.5)

// shooting goes through the pieces in turn and skips the ones still growing back
const ready = Array(PIECES).fill(true)
let shot = nextShot(0, ready)
assert.deepEqual(shot, { piece: 0, cursor: 1 })
ready[1] = false
shot = nextShot(1, ready)
assert.deepEqual(shot, { piece: 2, cursor: 3 })
assert.deepEqual(nextShot(11, ready), { piece: 11, cursor: 0 })
assert.equal(nextShot(0, Array(PIECES).fill(false)), null)
assert.equal(nextShot(0, []), null)
// a stream of 12 empties the orbit, with each element in turn
const r2 = Array(PIECES).fill(true)
const order: string[] = []
let c = 0
for (let k = 0; k < PIECES; k++) {
  const s = nextShot(c, r2)
  assert.ok(s)
  r2[s!.piece] = false
  c = s!.cursor
  order.push(pieceEl(s!.piece))
}
assert.deepEqual(order.slice(0, 6), ['earth', 'fire', 'water', 'earth', 'fire', 'water'])
assert.equal(nextShot(c, r2), null)
// a fired piece grows back after 1.5 s
assert.equal(regrow(STORM.regrow, 1), STORM.regrow - 1)
assert.equal(regrow(0.2, 1), 0)
assert.equal(grown(STORM.regrow), 0)
assert.equal(grown(0), 1)
// a held stream (every 0.12 s) goes round all 12 slower than they grow back, so it never runs dry
assert.ok(STORM.every * PIECES >= STORM.regrow)

// half damage in the storm
assert.equal(stormDamage(40), 20)
assert.equal(stormDamage(-5), 0)

// the slam: pieces land round a ring, hitting hardest where they land
const ring = slamRing(10, -5, 12)
assert.equal(ring.length, 12)
for (const q of ring) assert.ok(near(Math.hypot(q.x - 10, q.z + 5), STORM.slamRing.r, 1e-9))
assert.equal(slamHit(0), STORM.slamRing.damage)
assert.ok(slamHit(1) < slamHit(0) && slamHit(1) > 0)
assert.equal(slamHit(STORM.slamRing.hit), 0)
assert.equal(slamRing(0, 0, 0).length, 0)

// the air blast throws hardest close in, nothing past its radius
assert.equal(blastKnock(0), STORM.blast.knock)
assert.ok(blastKnock(5) < blastKnock(1))
assert.equal(blastKnock(STORM.blast.r + 0.5), 0)
assert.ok(STORM.shock.knock >= 22)

// a bot calls it with a crowd round it or the Heartstone low, never without a full meter
assert.equal(botWantsStorm(1, 10, 1), true)
assert.equal(botWantsStorm(1, 3, 0.3), true)
assert.equal(botWantsStorm(1, 3, 0.9), false)
assert.equal(botWantsStorm(0.5, 30, 0.1), false)
assert.equal(botWantsStorm(1, 3, NaN), false)

// Kanade in the storm (9.7): closes on a far target, backs off a close one, holds between, goes home past the leash
const len = (v: { x: number; z: number }) => Math.hypot(v.x, v.z)
const toward = botStormSteer(0, 0, 0, 30, 0, 0)
assert.ok(toward.z > 0.9 && len(toward) <= 1 + 1e-9)
const back = botStormSteer(0, 0, 0, 3, 0, 0)
assert.ok(back.z < 0)
assert.equal(len(botStormSteer(0, 0, 0, 10, 0, 0)), 0)
const home = botStormSteer(30, 0, 60, 0, 0, 0)
assert.ok(home.x < -0.9, 'past the leash he turns for home even with a target further out')
assert.ok(len(botStormSteer(0, 0, null, null, 0, 0)) === 0)
assert.ok(botStormSteer(10, 0, null, null, 0, 0).x < 0)
assert.ok(botStormFires(20) && !botStormFires(null) && !botStormFires(STORM.range + 1))
assert.ok(botStormBlasts(STORM.bot.blastFoes) && !botStormBlasts(STORM.bot.blastFoes - 1))
// the hold band sits inside the blast and the shots' reach
assert.ok(STORM.bot.hold.near < STORM.blast.r && STORM.bot.hold.far < STORM.range)

// assists: hurt by him within 4 s
assert.ok(isAssist(10, 13) && !isAssist(10, 14.5) && !isAssist(-1, 2) && !isAssist(NaN, 2))

// ---- the moves inside the storm (Tim 14 Dec) ----
// the Element Ward: far less damage than the storm's own half
assert.equal(stormDamage(40, true), 40 * STORM.ward.taken)
assert.ok(STORM.ward.taken < STORM.taken)
// the ward eases in and out, never jumps, and settles
{
  let k = 0
  k = wardStep(k, true, 1 / 60)
  assert.ok(k > 0 && k < 0.3, 'eases in')
  for (let i = 0; i < 120; i++) k = wardStep(k, true, 1 / 60)
  assert.ok(near(k, 1, 0.01))
  for (let i = 0; i < 120; i++) k = wardStep(k, false, 1 / 60)
  assert.ok(near(k, 0, 0.01))
}
// the volley fans round the aim, the middle shot straight on, symmetric
{
  const ys = volleyYaws(5, 1)
  assert.equal(ys.length, 5)
  assert.ok(near(ys[2], 1))
  assert.ok(near(ys[0] - 1, -(ys[4] - 1)))
  assert.ok(near(volleyYaws(1, 0.3)[0], 0.3))
}
// the Comet Dive: down, hold, up, then over; falls to the ground and climbs back to where it started
{
  const D = STORM.dive
  assert.equal(divePhase(-0.1), null)
  assert.equal(divePhase(0), 'down')
  assert.equal(divePhase(D.down + 0.01), 'hold')
  assert.equal(divePhase(D.down + D.hold + 0.01), 'up')
  assert.equal(divePhase(diveTime() + 0.01), null)
  assert.ok(near(diveAt(0, 5).h, 5))
  assert.ok(near(diveAt(0, 5).along, 0))
  assert.ok(near(diveAt(D.down - 1e-9, 5).h, 0, 1e-6))
  assert.ok(near(diveAt(D.down + D.hold / 2, 5).h, 0))
  assert.ok(near(diveAt(diveTime() - 1e-9, 5).h, 5, 1e-6))
  // smooth: no jump in height between frames anywhere in the dive
  let last = diveAt(0, 6).h
  for (let tt = 0; tt <= diveTime(); tt += 1 / 120) {
    const h = diveAt(tt, 6).h
    // never faster than the dive's own top speed (2 h0 / down), so no frame jumps
    assert.ok(Math.abs(h - last) <= (2 * 6 / D.down) / 120 + 1e-6, 'smooth at ' + tt.toFixed(3))
    last = h
  }
  // the landing spot is pulled in to its reach
  const far = diveSpot(0, 0, 100, 0)
  assert.ok(near(far.x, D.reach) && near(far.z, 0))
  const close = diveSpot(0, 0, 3, 4)
  assert.ok(near(close.x, 3) && near(close.z, 4))
  // the hit: full in the middle, half at the edge, none past it; stronger than a shot
  assert.equal(diveHit(0), D.damage)
  assert.ok(near(diveHit(D.r), D.damage / 2))
  assert.equal(diveHit(D.r + 0.1), 0)
  assert.ok(D.damage > STORM.shot.earth.damage)
}
// the Gale Rush covers its distance and eases to a stop
{
  const R = STORM.rush
  let d = 0
  const dt = 1 / 600
  for (let i = 0; i * dt < R.time; i++) d += rushSpeed((i + 0.5) * dt) * dt
  assert.ok(near(d, R.dist, 0.05))
  assert.ok(rushSpeed(0) > rushSpeed(R.time * 0.5))
  assert.equal(rushSpeed(R.time), 0)
  assert.equal(rushSpeed(-1), 0)
}
// distance to a segment: ends and the middle
assert.ok(near(segDist(5, 1, 0, 0, 10, 0), 1))
assert.ok(near(segDist(-3, 4, 0, 0, 10, 0), 5))
assert.ok(near(segDist(1, 1, 0, 0, 0, 0), Math.SQRT2))

// arcs: ends exactly on the pieces, the middle pushed aside but never past its jag, same seed same shape
{
  const p = arcPath(0, 1, 0, 2, 1.5, 1, ARCS.points, 4.2)
  assert.equal(p.length, ARCS.points * 3)
  assert.ok(near(p[0], 0) && near(p[1], 1) && near(p[2], 0))
  const e = p.length - 3
  assert.ok(near(p[e], 2) && near(p[e + 1], 1.5) && near(p[e + 2], 1))
  const len = Math.hypot(2, 0.5, 1)
  let moved = 0
  for (let i = 1; i < ARCS.points - 1; i++) {
    const u = i / (ARCS.points - 1)
    const off = Math.hypot(p[i * 3] - 2 * u, p[i * 3 + 1] - (1 + 0.5 * u), p[i * 3 + 2] - u)
    assert.ok(off <= ARCS.jag * len * Math.SQRT2 + 1e-9)
    moved = Math.max(moved, off)
  }
  assert.ok(moved > 0.01, 'it is jagged')
  assert.deepEqual(arcPath(0, 1, 0, 2, 1.5, 1, ARCS.points, 4.2), p)
  assert.ok(JSON.stringify(arcPath(0, 1, 0, 2, 1.5, 1, ARCS.points, 7.9)) !== JSON.stringify(p), "another seed, another shape")
  // a straight-up arc still works
  assert.ok(arcPath(0, 0, 0, 0, 2, 0, 5, 1).every(Number.isFinite))
  for (const sd of [0, 1.5, 99]) assert.ok(Math.abs(jitter(sd)) <= 1)
}

console.log('storm tests passed')
