// Tests for awaken.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { AWAKEN_FX, auraLevel, echoDamage, rgb, shockKnock, trailDrops, trailLevel } from './awaken.ts'
import { AWAKEN } from './surge.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e

// stronger than before: harder hits, cheaper moves, longer, and harder to hurt
assert.ok(AWAKEN.damage >= 1.4)
assert.ok(AWAKEN.energy <= 0.3)
assert.ok(AWAKEN.time >= 12 && AWAKEN.cap > AWAKEN.time)
assert.ok(AWAKEN_FX.taken < 1 && AWAKEN_FX.speed > 1)

// the echo: a share of the blow next to the foe struck, half at the edge, nothing past it
assert.ok(near(echoDamage(100, 0), 100 * AWAKEN_FX.echo.share))
assert.ok(near(echoDamage(100, AWAKEN_FX.echo.r), 50 * AWAKEN_FX.echo.share))
assert.equal(echoDamage(100, AWAKEN_FX.echo.r + 0.01), 0)
assert.equal(echoDamage(0, 1), 0)

// the trail: marks every `spacing` m along a dash, whatever the frame steps
{
  const S = AWAKEN_FX.trail.spacing
  // one long step
  const a = trailDrops(0, 0, 10 * S, 0, 0)
  assert.equal(a.marks.length, 10)
  assert.ok(near(a.marks[0].x, S))
  // the same run in small steps lays the same marks
  let carry = 0
  let x = 0
  const got: number[] = []
  for (let i = 0; i < 100; i++) {
    const r = trailDrops(x, 0, x + S / 10, 0, carry)
    for (const m of r.marks) got.push(m.x)
    carry = r.carry
    x += S / 10
  }
  assert.equal(got.length, 10)
  got.forEach((g, i) => assert.ok(near(g, S * (i + 1), 1e-6), 'evenly spaced'))
  // standing still lays nothing
  assert.equal(trailDrops(1, 1, 1, 1, 0.2).marks.length, 0)
}

// a mark rises fast, holds, then fades to nothing at the end of its life
assert.equal(trailLevel(-0.1), 0)
assert.ok(trailLevel(0.02) < 1)
assert.equal(trailLevel(0.5), 1)
assert.ok(trailLevel(AWAKEN_FX.trail.life * 0.9) < 0.5)
assert.equal(trailLevel(AWAKEN_FX.trail.life), 0)

// the aura: swells in, breathes, flares on a blow, flickers near the end; always 0..1+flare
{
  assert.equal(auraLevel(0, 10, -1), 0)
  const calm = auraLevel(2, 10, -1)
  assert.ok(calm > 0.6 && calm <= 1)
  assert.ok(auraLevel(2, 10, 0) > calm, 'flares on a blow')
  assert.ok(near(auraLevel(2, 10, AWAKEN_FX.aura.flareFade + 0.01), calm), 'the flare fades')
  // near the end it dips (flickers) somewhere in each half second
  let lo = 9
  for (let t = 5; t < 5.5; t += 0.01) lo = Math.min(lo, auraLevel(t, 1, -1))
  assert.ok(lo < 0.6, 'flickers as it runs out')
  for (let t = 0; t < 20; t += 0.13) {
    const k = auraLevel(t, (t * 7) % 12, (t * 3) % 1)
    assert.ok(k >= 0 && k <= 1 + AWAKEN_FX.aura.flare)
  }
}

// the shock going in: hardest close, none past its radius
assert.equal(shockKnock(0), AWAKEN_FX.shock.knock)
assert.ok(shockKnock(3) < shockKnock(1))
assert.equal(shockKnock(AWAKEN_FX.shock.r + 0.1), 0)

// colours
assert.deepEqual(rgb(0xff8000), [1, 128 / 255, 0])
for (const el of ['fire', 'water', 'earth', 'air'] as const) assert.equal(AWAKEN_FX.colors[el].length, 3)

console.log('awaken tests passed')
