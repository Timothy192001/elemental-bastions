import assert from 'node:assert/strict'
import { ART_CINE, ART_FX, cineBlend, cineSpot, inArt, wantsCine, warnLevel } from './art-fx.ts'

// every Art has a wind-up long enough to see (at least 0.2 s) but short (under half a second)
for (const [id, a] of Object.entries(ART_FX)) {
  assert.ok(a.windup >= 0.2 && a.windup <= 0.5, `${id} wind-up`)
  assert.ok(a.counter.length > 10, `${id} counterplay written`)
}
// the cinematic: once a match, never with Reduce Motion
assert.equal(wantsCine(false, false), true)
assert.equal(wantsCine(true, false), false)
assert.equal(wantsCine(false, true), false)
// eases in and out, full in the middle, about a second long
assert.equal(cineBlend(0), 0)
assert.equal(cineBlend(ART_CINE.time), 0)
assert.equal(cineBlend(ART_CINE.time / 2), 1)
assert.ok(cineBlend(0.1) > 0 && cineBlend(0.1) < 1)
assert.ok(ART_CINE.time <= 1.01)
// the camera stays at its distance
const s = cineSpot(0, 0.5)
assert.ok(Math.abs(Math.hypot(s.dx, s.dz) - ART_CINE.dist) < 1e-9)
// areas: the fire ring hits behind you, the air cone does not; the wall hits nobody
assert.equal(inArt(ART_FX.fire, 0, -3, 0, 1), true)
assert.equal(inArt(ART_FX.fire, 0, -6, 0, 1), false)
assert.equal(inArt(ART_FX.air, 0, 5, 0, 1), true)
assert.equal(inArt(ART_FX.air, 0, -5, 0, 1), false)
assert.equal(inArt(ART_FX.air, 5, 0.5, 0, 1), false)
assert.equal(inArt(ART_FX.earth, 0, 1, 0, 1), false)
// the warning brightens toward the hit
assert.ok(warnLevel(0.05, 0.4) > warnLevel(0.35, 0.4))
assert.equal(warnLevel(0, 0.4), 0)
console.log('art-fx tests passed')
