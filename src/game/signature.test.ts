import assert from 'node:assert/strict'
import {
  SIGNATURE, angleDiff, fissureAim, flameTicks, funnelRadius, inFlame, nextSlot, sigCost, spikeRise, stepEnergy, tornadoLevel,
  tornadoPull, turnToward, whipAngle, whipPoint,
} from './signature.ts'

const S = SIGNATURE
// energy: waits after use, then refills to full and no further
assert.equal(stepEnergy(50, 1, 0.1), 50)
assert.equal(stepEnergy(50, 1, 2), 50 + S.energy.regen)
assert.equal(stepEnergy(99, 5, 2), S.energy.max)
// the flamethrower lasts a few seconds from full; every other move fits in a full bar
const burn = S.energy.max / S.flame.drain
assert.ok(burn > 2.5 && burn < 5, `flame lasts ${burn}`)
for (const id of ['fire', 'water', 'earth', 'air'] as const) assert.ok(sigCost(id) <= S.energy.max)
// swapping
assert.equal(nextSlot('art'), 'sig')
assert.equal(nextSlot('sig'), 'art')
// the flame cone: in front, not behind or far to the side, not past its reach
assert.equal(inFlame(0, 5, 0, 1), true)
assert.equal(inFlame(0, -5, 0, 1), false)
assert.equal(inFlame(4, 4, 0, 1), false)
assert.equal(inFlame(0, 9.5, 0, 1), false)
assert.deepEqual(flameTicks(0.45), { n: 2, acc: 0.45 - 0.4 })
// the whip sweeps right to left and stops
assert.ok((whipAngle(0) as number) > 0)
assert.ok((whipAngle(S.whip.time) as number) < 0)
assert.equal(whipAngle(-0.1), null)
assert.equal(whipAngle(S.whip.time + 0.01), null)
// the tip lags behind the hand and reaches full length
const mid = S.whip.time / 2
assert.ok(whipPoint(1, mid).angle > whipPoint(0, mid).angle)
assert.ok(Math.abs(whipPoint(1, mid).d - S.whip.reach) < 1e-9)
assert.ok(Math.abs(angleDiff(3, -3) - (6 - Math.PI * 2)) < 1e-9)
// the fissure runs to the nearest foe in front, else straight on
const aim = fissureAim(0, 1, [{ dx: 1, dz: 8 }, { dx: 0, dz: 12 }, { dx: 0, dz: -3 }])
assert.ok(Math.abs(aim.len - Math.hypot(1, 8)) < 1e-9)
const none = fissureAim(0, 1, [{ dx: 0, dz: -5 }])
assert.equal(none.dirZ, 1)
assert.equal(aim.index, 0)
assert.equal(none.index, -1)
// the spike jumps up, stays, sinks, goes
assert.ok(spikeRise(S.fissure.rise * 0.5) > 0.5)
assert.equal(spikeRise(S.fissure.rise + 0.1), 1)
assert.equal(spikeRise(10), -1)
// the tornado turns toward its foe a bit at a time, pulls hardest close in
assert.ok(Math.abs(turnToward(0, 1, 0.1) - 0.1) < 1e-9)
assert.ok(Math.abs(turnToward(0, 0.05, 0.1) - 0.05) < 1e-9)
assert.ok(tornadoPull(0.5) > tornadoPull(3))
assert.equal(tornadoPull(S.tornado.reach), 0)
assert.ok(funnelRadius(1) > funnelRadius(0) * 3)
assert.equal(tornadoLevel(S.tornado.life), 0)
assert.equal(tornadoLevel(1), 1)
console.log('signature tests passed')
