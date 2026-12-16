import assert from 'node:assert/strict'
import { TRIAL_RHYTHM, beatElement, beatSwings, beatWant, elementThrown, newBeat, stepBeat, type BeatSense } from './trial-rhythm.ts'

let seed = 7
const roll = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const sense = (o: Partial<BeatSense>): BeatSense => ({ dt: 1 / 60, dist: 3, reach: 1.6, skill: 'samurai', swung: false, blocked: false, whiffed: false, ...o })

// starts measuring, no swings, no element move at once
const b = newBeat(1.6, 'samurai', roll)
assert.equal(b.phase, 'measure')
assert.equal(beatSwings(b), false)
assert.ok(b.hold > 1.6 + 0.8 && b.hold < 1.6 + 1.9)
assert.equal(beatElement(b, 5), false)

// measuring ends within the skill's time and steps in
let t = 0
while (b.phase === 'measure' && t < 5) {
  stepBeat(b, sense({}), roll)
  t += 1 / 60
}
assert.equal(b.phase as string, 'enter')
assert.ok(t <= TRIAL_RHYTHM.measureTime.samurai[1] + 0.05)
assert.ok(beatSwings(b))
assert.ok(b.blows >= 1 && b.blows <= 3)

// the chain spends its blows, then steps out
const n = b.blows
for (let i = 0; i < n; i++) stepBeat(b, sense({ swung: true }), roll)
assert.equal(b.phase as string, 'exit')
assert.equal(beatSwings(b), false)

// a blocked blow ends the exchange at once
const c = newBeat(1.6, 'shogun', roll)
c.phase = 'enter'
c.blows = 3
c.t = 0
stepBeat(c, sense({ swung: true, blocked: true }), roll)
assert.equal(c.phase as string, 'exit')

// exit, then measure again
let k = 0
while ((c.phase as string) === 'exit' && k < 120) {
  stepBeat(c, sense({}), roll)
  k++
}
assert.equal(c.phase as string, 'measure')

// a whiff close by is punished at once; far away it is not
const w = newBeat(1.6, 'samurai', roll)
stepBeat(w, sense({ whiffed: true, dist: 6 }), roll)
assert.equal(w.phase, 'measure')
stepBeat(w, sense({ whiffed: true, dist: 2.5 }), roll)
assert.equal(w.phase as string, 'enter')

// element moves: only measuring, only from range, and spaced out
const e = newBeat(1.6, 'samurai', roll)
e.elemT = 0
assert.ok(beatElement(e, 5))
assert.equal(beatElement(e, 2), false)
elementThrown(e, roll)
assert.equal(beatElement(e, 5), false)
assert.ok(e.elemT >= TRIAL_RHYTHM.elementGap[0])
// over a minute of measuring, at most one element move per gap
let thrown = 0
e.elemT = 0
for (let i = 0; i < 60 * 60; i++) {
  e.phase = 'measure'
  e.t = 99
  stepBeat(e, sense({ dist: 5 }), roll)
  if (beatElement(e, 5)) {
    thrown++
    elementThrown(e, roll)
  }
}
assert.ok(thrown <= Math.ceil(60 / TRIAL_RHYTHM.elementGap[0]) + 1, `${thrown} element moves a minute`)
assert.ok(thrown >= 8)

// movement: measuring too close backs off and circles; entering is the usual chase
const m = newBeat(1.6, 'samurai', roll)
m.hold = 3
const v = beatWant(m, 1.5, 1, 0, 5)!
assert.ok(v.x > 0, 'backs away')
assert.ok(Math.abs(v.z) > 0, 'circles')
const far = beatWant(m, 6, 1, 0, 5)!
assert.ok(far.x < 0, 'closes in to the held distance')
m.phase = 'enter'
assert.equal(beatWant(m, 1.5, 1, 0, 5), null)

console.log('trial-rhythm tests passed')
