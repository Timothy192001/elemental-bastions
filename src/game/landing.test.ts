import assert from 'node:assert/strict'
import { LANDING, groundReaction, heavyPose, keepsRunning, landKind } from './landing.ts'

// which landing
assert.equal(landKind(0.2, 2, 0, false, false), 'soft')
assert.equal(landKind(0.95, 12, 1, false, false), 'hard')
assert.equal(landKind(0.6, 7, 7, false, false), 'runout', 'moving fast keeps running')
assert.equal(landKind(0.2, 2, 7, false, false), 'soft', 'a tiny hop at a run is just a step')
assert.equal(landKind(1, 20, 1, false, false), 'heavy', 'a big fall standing still is the three-point landing')
assert.equal(landKind(1, 20, 6, true, false), 'roll', 'a big fall on the move rolls out (move.ts)')
assert.equal(landKind(0.3, 4, 8, false, true), 'heavy', 'a ground pound is always heavy')
assert.ok(keepsRunning('runout') && keepsRunning('roll') && !keepsRunning('hard') && !keepsRunning('heavy'))

// the ground reacts more to a harder landing, nothing for a soft one
assert.equal(groundReaction('soft', 0.2).dust, 0)
assert.ok(groundReaction('heavy', 1).dust > groundReaction('hard', 1).dust)
assert.ok(groundReaction('hard', 1).ring > groundReaction('hard', 0).ring, 'scales with fall speed')
assert.ok(groundReaction('heavy', 1).crack > 0 && groundReaction('runout', 1).crack === 0)
for (const k of ['soft', 'hard', 'roll', 'runout', 'heavy'] as const) assert.ok(groundReaction(k, 1).grass <= 1)

// the three-point pose comes and goes
assert.equal(heavyPose(-1), 0)
assert.equal(heavyPose(LANDING.pose.time), 0)
assert.equal(heavyPose(LANDING.pose.time * 0.4), 1)
assert.ok(heavyPose(LANDING.pose.time * 0.9) < 0.3)

console.log('landing tests passed')
