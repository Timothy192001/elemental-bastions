import assert from 'node:assert/strict'
import { COMBOS } from './combo.ts'
import { BENDS } from './bend.ts'
import {
  WATER, angleOff, arcTaper, bladeFx, bladeShowing, dripRate, frostLevel, gatherStart, inArc, marksAlong, ribbonAlpha, ribbonCurl, ribbonWidth,
  shardScale, share, soakLevel, tidalHeight, waterColor, waveCurl, waveHeight, waveRadius, wetAlpha,
} from './water-fx.ts'

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps

// one blade effect per combo cut, in the plan's order
assert.equal(WATER.blade.length, COMBOS.water.length)
assert.deepEqual([0, 1, 2, 3, 4].map(bladeFx), ['ribbon', 'curl', 'fling', 'curl', 'wave'])
assert.deepEqual(COMBOS.water.map((h) => h.kind), ['horizontal', 'backhand', 'horizontal', 'backhand', 'sweep'])
// the finisher slows (the wave that sends people stumbling through water)
assert.ok(COMBOS.water[4].slow > 0)

// the blade effect shows round each cut's hit, not for the whole swing
for (const h of COMBOS.water) {
  assert.ok(bladeShowing(h.hitAt, h.hitAt))
  assert.ok(!bladeShowing(0, h.hitAt))
  assert.ok(!bladeShowing(h.dur, h.hitAt))
}

// the sweep's wave covers 130 degrees in front
assert.ok(close(WATER.sweep.arc, (130 * Math.PI) / 180))
assert.ok(inArc(0.3, 0, WATER.sweep.arc))
assert.ok(inArc(Math.PI * 2 - 1.1, 0, WATER.sweep.arc))
assert.ok(!inArc(Math.PI / 2, 0, WATER.sweep.arc))
assert.ok(close(angleOff(0.1, Math.PI * 2 - 0.1), 0.2))
assert.ok(close(angleOff(-3, 3), Math.PI * 2 - 6))
// and tapers to nothing at its ends
assert.equal(arcTaper(0, WATER.sweep.arc), 1)
assert.equal(arcTaper(WATER.sweep.arc / 2, WATER.sweep.arc), 0)
assert.ok(arcTaper(WATER.sweep.arc * 0.45, WATER.sweep.arc) > 0)

// ribbon: fades out over its life, thins toward the tail; only the backhand curls
assert.equal(ribbonAlpha(0), 1)
assert.equal(ribbonAlpha(WATER.ribbon.life), 0)
assert.equal(ribbonAlpha(-0.01), 0)
let prev = 2
for (let t = 0; t < WATER.ribbon.life; t += 0.02) {
  const a = ribbonAlpha(t)
  assert.ok(a <= prev, 'ribbon only fades')
  prev = a
}
assert.ok(ribbonWidth(0) === 1 && ribbonWidth(WATER.ribbon.life * 0.99) > 0.3)
assert.deepEqual(ribbonCurl(0.2, false), { rise: 0, fold: 0 })
const c1 = ribbonCurl(0.1, true)
const c2 = ribbonCurl(0.25, true)
assert.ok(c2.rise > c1.rise && c2.fold > c1.fold, 'the curl grows as the ribbon ages')
assert.ok(ribbonCurl(10, true).rise <= WATER.ribbon.curl + 1e-9)

// waves: spread out and slow, rise, hold, collapse; the crest curls over late
assert.equal(waveRadius(0, 1, 5, 1), 1)
assert.equal(waveRadius(1, 1, 5, 1), 5)
assert.equal(waveRadius(5, 1, 5, 1), 5)
assert.ok(waveRadius(0.5, 1, 5, 1) > 3, 'fast at first')
assert.equal(waveHeight(0, 1), 0)
assert.equal(waveHeight(0.5, 1), 1)
assert.equal(waveHeight(1, 1), 0)
assert.ok(waveHeight(0.9, 1) > 0 && waveHeight(0.9, 1) < 1)
assert.equal(waveCurl(0.1, 1), 0)
assert.ok(waveCurl(0.8, 1) > 0.5)

// tidal wave: tallest in front, lowest behind, the same either side
assert.ok(close(tidalHeight(0, 0), 1))
assert.ok(close(tidalHeight(Math.PI, 0), WATER.tidal.back / WATER.tidal.front))
assert.ok(close(tidalHeight(1, 0), tidalHeight(-1, 0)))
assert.ok(tidalHeight(1, 0) > tidalHeight(2, 0))

// colour: clear blue-green when slow, white foam when fast
const col: [number, number, number] = [0, 0, 0]
assert.equal(waterColor(0, col), 0)
assert.ok(col[2] > col[0] && col[1] > col[0], 'blue-green')
assert.equal(waterColor(20, col), 1)
assert.ok(col[0] > 0.9 && col[1] > 0.9 && col[2] > 0.9, 'foam is white')

// wet ground: full for 6 s, gone at 10 s
assert.equal(wetAlpha(0), 1)
assert.equal(wetAlpha(WATER.wet.full), 1)
assert.ok(wetAlpha(8) > 0 && wetAlpha(8) < 1)
assert.equal(wetAlpha(WATER.wet.life), 0)
assert.equal(wetAlpha(-1), 0)
assert.equal(WATER.wet.life, 10)

// soaked fighters drip less as they dry; frost melts at the end
assert.equal(soakLevel(0), 0)
assert.equal(soakLevel(WATER.soak.time), 1)
assert.ok(soakLevel(1) < soakLevel(3))
assert.equal(dripRate(0), 0)
assert.ok(dripRate(1) > dripRate(0.5))
assert.equal(frostLevel(WATER.frost.time), 1)
assert.equal(frostLevel(0), 0)
assert.ok(frostLevel(WATER.frost.time * 0.2) > 0 && frostLevel(WATER.frost.time * 0.2) < 1)

// marks along a path
assert.equal(marksAlong(0, 1), 0)
assert.equal(marksAlong(0.3, 1), 1)
assert.equal(marksAlong(5.5, 1.1), 5)

// gathering drops start round the hands, some from the air, most from the ground
let low = 0
for (let i = 0; i < WATER.blast.gather; i++) {
  const g = gatherStart(i, WATER.blast.gather, WATER.blast.gatherFrom, 0.5)
  const d = Math.hypot(g.dx, g.dz)
  assert.ok(d > 1 && d <= WATER.blast.gatherFrom + 1e-9)
  if (g.up < 0) low++
}
assert.ok(low > WATER.blast.gather / 2)

// ice shards hold their size, then shrink away
assert.equal(shardScale(0), 1)
assert.equal(shardScale(WATER.ice.shardLife), 0)
assert.ok(shardScale(WATER.ice.shardLife * 0.9) < 1)

// budgets: Low is half, and no burst is ever over the per-effect cap
assert.equal(share(20, 'low'), 10)
assert.equal(share(20, 'medium'), 20)
assert.equal(share(0, 'high'), 0)
assert.equal(share(0.2, 'low'), 1)
assert.equal(share(10000, 'high'), WATER.maxPerEffect)
const biggest = WATER.blast.splashSpray + WATER.blast.splashDrops + WATER.blast.splashMist
assert.ok(share(biggest * 2.2, 'high') <= WATER.maxPerEffect, 'a full-charge splash fits the budget')
assert.ok(WATER.shards.low < WATER.shards.high)

// the four bends the visuals hang on
assert.equal(BENDS.water.neutral.name, 'Water blast')
assert.ok(BENDS.water.neutral.windup >= 0.2, 'the blast gathers its water first')
assert.ok(BENDS.water.forward.pierce)
assert.equal(BENDS.water.back.kind, 'ring')
assert.ok(BENDS.water.air.blast > 0)

console.log('water-fx tests passed')
