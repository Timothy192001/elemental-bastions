import assert from 'node:assert/strict'
import { FLIGHT_FEEL, bankFor, glideBob, launchSpin, launchWeight, pitchFor, takeoffShare, trailLevel, tumbleAngle } from './flight-feel.ts'

// take-off: a pose that comes and goes inside 0.2 s
assert.equal(launchWeight(-0.1), 0)
assert.equal(launchWeight(FLIGHT_FEEL.takeoff), 0)
assert.ok(launchWeight(FLIGHT_FEEL.takeoff * 0.4) > 0.6, 'strong in the middle of the take-off')
assert.equal(takeoffShare(1), 1)
// Air spins up a whole turn and ends facing the same way; the others do not spin
assert.equal(launchSpin('jet', 0.1), 0)
assert.ok(launchSpin('glide', 0.1) > 0)
assert.ok(Math.abs(launchSpin('glide', FLIGHT_FEEL.takeoff - 1e-6) - Math.PI * 2) < 1e-3)
assert.equal(launchSpin('glide', FLIGHT_FEEL.takeoff), 0)

// bank: into the turn, capped at 25 degrees, none standing still
assert.ok(bankFor(1, 12) > 0 && bankFor(-1, 12) < 0, 'banks into the turn')
assert.ok(Math.abs(bankFor(10, 20) - (25 * Math.PI) / 180) < 1e-9, 'never past 25 degrees')
assert.equal(bankFor(2, 0), 0, 'no bank without speed')
assert.ok(bankFor(1, 4) < bankFor(1, 9), 'more bank at speed')

// pitch: a dive leans forward, a climb back, capped
assert.ok(pitchFor(-5) > 0 && pitchFor(5) < 0)
assert.equal(pitchFor(-100), FLIGHT_FEEL.pitchMax)

// the streak only near top speed
assert.equal(trailLevel(5, 12), 0)
assert.equal(trailLevel(12, 12), 1)
assert.ok(trailLevel(11, 12) > 0 && trailLevel(11, 12) < 1)

// glide bob is small
for (let t = 0; t < 3; t += 0.1) assert.ok(Math.abs(glideBob(t)) <= FLIGHT_FEEL.bob + 1e-9)

// tumble: over and back to upright, not a snap
assert.equal(tumbleAngle(0), 0)
assert.ok(tumbleAngle(FLIGHT_FEEL.tumble * 0.45) > 0.8)
assert.ok(tumbleAngle(FLIGHT_FEEL.tumble * 0.97) < 0.15, 'nearly upright again by the end')
assert.equal(tumbleAngle(FLIGHT_FEEL.tumble), 0)

console.log('flight-feel tests passed')
