import assert from 'node:assert/strict'
import {
  HURT,
  arcAlpha,
  arcAngle,
  beatPeriod,
  flashFor,
  heartbeat,
  hitWeight,
  hurtTier,
  lowLevel,
  staggerTime,
  staggers,
  stepChip,
} from './hurt.ts'

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)

// weight: a scratch is light, a hit taking `share1` of max health sits on the stagger line
assert.equal(hitWeight(1, 100, 0), 0)
near(hitWeight(HURT.weight.share1 * 100, 100, 0), 1)
// measured: ordinary punches (15.9 of 146, an air punch's 16 knock) only flinch
assert.equal(hurtTier(hitWeight(15.9, 146, 0)), 'light')
assert.equal(hurtTier(hitWeight(17, 80, 14)), 'light')
assert.equal(hurtTier(hitWeight(20.4, 112, 6.6)), 'light')
// a finisher (30 of 146) staggers; so does a huge shove that does little damage
assert.equal(hurtTier(hitWeight(30, 146, 0, true)), 'heavy')
assert.equal(hurtTier(hitWeight(2, 100, 30)), 'heavy')
// a finisher counts heavier than the same damage as a normal hit
assert.ok(hitWeight(18, 100, 2, true) > hitWeight(18, 100, 2))

// stagger: only heavy hits, never while knocked down, not again straight after one
assert.equal(staggers(0.9, 99, false), false)
assert.equal(staggers(1.2, 99, false), true)
assert.equal(staggers(1.2, 99, true), false)
assert.equal(staggers(1.2, 1, false), false)
assert.equal(staggers(1.2, HURT.stagger.time + HURT.stagger.guard, false), true)
// about a second: longer for heavier hits, capped
near(staggerTime(1), HURT.stagger.time)
assert.ok(staggerTime(1.5) > staggerTime(1))
near(staggerTime(5), HURT.stagger.maxTime)
assert.ok(HURT.stagger.time >= 0.7 && HURT.stagger.maxTime <= 1.1)

// the edge flash is stronger for heavy hits and never drops an earlier, stronger flash
assert.ok(flashFor('heavy', 0) > flashFor('light', 0))
assert.equal(flashFor('light', 0.95), 0.95)

// the arc: ahead is the top of the screen, right is right, behind is the bottom (camera yaw 0 looks +z)
near(arcAngle(0, 0, 1), 0)
near(arcAngle(0, -1, 0), 90) // screen right at yaw 0 is -x
near(arcAngle(0, 1, 0), 270)
near(arcAngle(0, 0, -1), 180)
// turning the camera turns the arc: facing +x (yaw 90°), a hit from +x is ahead
near(arcAngle(Math.PI / 2, 1, 0), 0)
// the arc snaps in and is gone after its life
assert.equal(arcAlpha(-0.1, 1), 0)
assert.ok(arcAlpha(0.1, 1) > 0.9)
assert.ok(arcAlpha(HURT.arc.life * 0.8, 1) < arcAlpha(0.2, 1))
assert.equal(arcAlpha(HURT.arc.life, 1), 0)

// the health bar's lost chunk: waits, then drains to the health, never below it
assert.equal(stepChip(0.8, 0.6, 0.1, 0.1), 0.8)
near(stepChip(0.8, 0.6, 1, 0.1), 0.8 - HURT.chip.drain * 0.1)
assert.equal(stepChip(0.61, 0.6, 1, 1), 0.6)
assert.equal(stepChip(0.5, 0.7, 1, 0.1), 0.7) // healed past it
let chip = 1
for (let t = 0; t < 3; t += 1 / 60) chip = stepChip(chip, 0.5, t, 1 / 60)
near(chip, 0.5)

// low health: nothing above the start, full near death, faster heartbeat when lower
assert.equal(lowLevel(0.6), 0)
assert.equal(lowLevel(HURT.low.start), 0)
assert.equal(lowLevel(0.05), 1)
assert.equal(lowLevel(0), 0) // dead: the overlay goes
assert.ok(lowLevel(0.2) > 0 && lowLevel(0.2) < 1)
assert.ok(beatPeriod(1) < beatPeriod(0))
// two beats per period, the first the strongest, quiet between
assert.ok(heartbeat(0.08) > 0.95)
assert.ok(heartbeat(0.28) > 0.5 && heartbeat(0.28) < heartbeat(0.08))
assert.ok(heartbeat(0.7) < 0.05)
near(heartbeat(1.08), heartbeat(0.08))

console.log('hurt tests passed')
