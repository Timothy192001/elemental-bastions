import assert from 'node:assert/strict'
import { REMAINS, breaksNear, chunkStays, crystalHeight, holdFor, lifeSpread, lingerAlpha, marksRow, remainsCap, remainsScale, standTime, within } from './remains.ts'
import { markAlpha } from './earth-fx.ts'
import { wetAlpha } from './water-fx.ts'

// pools per tier
assert.equal(remainsCap('rubble', 'low'), 40)
assert.equal(remainsCap('rubble', 'medium'), 80)
assert.equal(remainsCap('rubble', 'high'), 120)
assert.equal(remainsCap('crystal', 'medium'), 48)
assert.equal(remainsCap('crystal', 'high'), 72)

// life spread round the base, never when there are no remains
assert.equal(lifeSpread('rubble', 0, 0.5), 0)
assert.equal(lifeSpread('rubble', 60, 0.5), 60)
assert.equal(lifeSpread('rubble', 60, 0), 45)
assert.equal(lifeSpread('rubble', 60, 1), 75)

// scale: rises, holds, sinks over the last `sink` s
assert.equal(remainsScale(-1, 60, 2), 0)
assert.equal(remainsScale(0, 60, 2), 1)
assert.equal(remainsScale(30, 60, 2), 1)
assert.equal(remainsScale(59, 60, 2), 0.5)
assert.equal(remainsScale(60, 60, 2), 0)
assert.equal(remainsScale(0.075, 10, 2, 0.15), 0.5)
assert.equal(remainsScale(1, 1.5, 2), 0.5 / 1.5) // a short life sinks over all of it

// tall crystals break down to their stub, low ones never break
assert.equal(crystalHeight(1, 8, 3, 0.5), 3)
assert.equal(crystalHeight(8.1, 8, 3, 0.5), 0.5)
assert.equal(crystalHeight(20, 8, 0.4, 0.9), 0.4)
assert.equal(standTime(0.6, 0.5), 0)
assert.ok(standTime(3.5, 0) >= 6 && standTime(3.5, 1) <= 10)
// nothing left standing past its stand time is taller than the low line
for (const r of [0, 0.5, 1]) assert.ok(within(REMAINS.crystal.stub, r) <= REMAINS.low)
for (const r of [0, 0.5, 1]) assert.ok(within(REMAINS.rubble.stump, r) <= REMAINS.low)

// chunks: big enough, the event still has pieces to leave, the look on
assert.ok(chunkStays(0.2, 3, true))
assert.ok(!chunkStays(0.1, 3, true))
assert.ok(!chunkStays(0.3, 0, true))
assert.ok(!chunkStays(0.3, 3, false))
assert.ok(REMAINS.rubble.perEvent <= 10)

// marks: every second row / step
assert.ok(!marksRow(1) && marksRow(2) && !marksRow(3) && marksRow(4))

// linger: x4 marks full 32 s, gone 56 s; wet full 24 s, gone 40 s
assert.equal(lingerAlpha(32, 4, markAlpha), 1)
assert.ok(lingerAlpha(40, 4, markAlpha) < 1 && lingerAlpha(40, 4, markAlpha) > 0)
assert.equal(lingerAlpha(56, 4, markAlpha), 0)
assert.equal(lingerAlpha(24, 4, wetAlpha), 1)
assert.equal(lingerAlpha(40, 4, wetAlpha), 0)
assert.equal(lingerAlpha(10, 1, wetAlpha), 0) // off: as before

// hold: the whole stand x k, the rise and sink kept
assert.equal(holdFor(0.9, 0.16, 0.45, 1), 0.9)
assert.ok(Math.abs(0.16 + holdFor(0.9, 0.16, 0.45, 2.5) + 0.45 - (0.16 + 0.9 + 0.45) * 2.5) < 1e-9)

console.log('remains tests passed')

// a tall crystal breaks when the camera or a body comes close, measured from its side; never from far off
{
  const C = REMAINS.crystal
  assert.ok(breaksNear(0, 0, 0.3, C.viewClear))
  assert.ok(breaksNear(C.viewClear + 0.3 - 0.01, 0, 0.3, C.viewClear))
  assert.ok(!breaksNear(C.viewClear + 0.3 + 0.01, 0, 0.3, C.viewClear))
  assert.ok(!breaksNear(1.5, 1.5, 0.3, C.bodyClear), 'a body 2 m off leaves it standing')
  assert.ok(C.bodyClear < C.viewClear && C.bodyClear > 0)
  console.log('remains break-near tests passed')
}
