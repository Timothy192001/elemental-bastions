import assert from 'node:assert/strict'
import { ABSORB, absorbDepth, absorbDone, absorbNow, absorbPeak, absorbShape, landOn, makeAbsorb, stepAbsorb } from './land-absorb.ts'

// depth grows with the fall and is capped
assert.equal(absorbDepth(0.5), 0)
assert.ok(absorbDepth(4) > 0.06 && absorbDepth(4) < 0.1, `a 4 m/s landing ${absorbDepth(4)}`)
assert.ok(absorbDepth(8) > 0.15 && absorbDepth(8) < 0.2, `a jump's landing ${absorbDepth(8)}`)
assert.equal(absorbDepth(40), ABSORB.most)

// the shape: 0 at touchdown, 1 at the peak, falls fast and rises slower
const pk = absorbPeak(0.17)
assert.ok(pk > 0.1 && pk < 0.16, `peak ${pk}`)
assert.equal(absorbShape(0, pk), 0)
assert.ok(Math.abs(absorbShape(pk, pk) - 1) < 1e-9)
let last = 0
for (let t = 0.005; t < pk; t += 0.005) {
  const v = absorbShape(t, pk)
  assert.ok(v >= last, 'sinks steadily')
  last = v
}
// rising back takes longer than the sink: half way down sooner after touchdown than half way up after the peak
const half = (from: number, to: number, dir: 1 | -1): number => {
  for (let t = from; t < to; t += 0.001) if ((absorbShape(t, pk) - 0.5) * dir >= 0) return t
  return to
}
const down = half(0, pk, 1)
const up = half(pk, 3, -1) - pk
assert.ok(up > down * 1.5, `rise ${up.toFixed(3)} s against sink ${down.toFixed(3)} s`)
// and is over within about 0.7 s
let t = pk
while (!absorbDone(t, pk)) t += 0.01
assert.ok(t > 0.4 && t < 0.8, `landing over at ${t.toFixed(2)} s`)

// a landing in progress: a deeper touchdown replaces it, a lighter one does not
const a = makeAbsorb()
assert.equal(absorbNow(a), 0)
landOn(a, 8)
stepAbsorb(a, a.peak)
const deep = absorbNow(a)
assert.ok(Math.abs(deep - absorbDepth(8)) < 1e-6)
landOn(a, 3)
assert.equal(absorbNow(a), deep, 'a lighter touchdown does not cut a deeper landing short')
landOn(a, 12)
assert.equal(a.t, 0)
for (let i = 0; i < 200; i++) stepAbsorb(a, 1 / 60)
assert.equal(a.t, -1, 'ends')
assert.equal(absorbNow(a), 0)
// the head lags the chest
landOn(a, 8)
stepAbsorb(a, 0.04)
assert.ok(absorbNow(a, ABSORB.headLag) < absorbNow(a))

console.log('land-absorb ok')
