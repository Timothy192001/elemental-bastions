import assert from 'node:assert/strict'
import {
  EARTH, GROUND_TINT, alongPath, dustFromGround, gritFromGround, rockTint, bladeFx, bounce, chunkScale, dustColor, markAlpha, shakeAt, share, spikeHeight, spikeLife, spikeSpot, wallRise,
} from './earth-fx.ts'
import { COMBOS } from './combo.ts'

// each combo cut has its own look, matching the plan: crack, dust, pebbles, spikes (the slam)
assert.deepEqual([0, 1, 2, 3].map(bladeFx), ['crack', 'dust', 'pebbles', 'spikes'])
assert.equal(bladeFx(9), 'spikes')
assert.equal(COMBOS.earth[3].kind, 'slam')

// tiers: half on Low, never zero for a real burst, never above the cap
assert.equal(share(10, 'low'), 5)
assert.equal(share(10, 'medium'), 10)
assert.equal(share(1, 'low'), 1)
assert.equal(share(0, 'high'), 0)
assert.equal(share(10000, 'high'), EARTH.maxPerEffect)

// spikes: all round the caster, in order, near the ring radius
const angles: number[] = []
for (let i = 0; i < EARTH.spikes.count; i++) {
  const s = spikeSpot(i, EARTH.spikes.count, EARTH.spikes.radius, 0.5)
  angles.push(s.angle)
  assert.ok(Math.abs(s.dist - EARTH.spikes.radius) < 0.01)
}
for (let i = 1; i < angles.length; i++) assert.ok(angles[i] > angles[i - 1])
assert.ok(angles[angles.length - 1] - angles[0] > Math.PI * 1.6, 'the ring goes all the way round')

// a spike bursts up fast (full within its rise), overshoots a little, holds, then sinks away
assert.equal(spikeHeight(0), 0)
assert.ok(spikeHeight(EARTH.spikes.rise * 0.5) > 0.6)
assert.ok(spikeHeight(EARTH.spikes.rise * 0.99) > 1)
assert.ok(spikeHeight(EARTH.spikes.rise * 0.99) <= 1.08)
assert.equal(spikeHeight(EARTH.spikes.rise + 0.3), 1)
assert.equal(spikeHeight(spikeLife(1) + 0.01), 0)
// later spikes start later: the ring bursts round in a wave
assert.ok(spikeHeight(0.05, 0) > spikeHeight(0.05, 4))
assert.equal(spikeHeight(spikeLife() + 0.01, EARTH.spikes.count - 1), 0)
assert.ok(spikeLife() < 2, 'spikes are gone well before the next slam can come')

// chunks: full size, then shrink into the ground at the end of their life
assert.equal(chunkScale(0.1), 1)
assert.ok(chunkScale(EARTH.chunk.life - 0.1) < 0.5)
assert.equal(chunkScale(EARTH.chunk.life), 0)
// bounces lose most of their speed, and slow ones come to rest
const b1 = bounce(-8)
assert.ok(b1.vy > 1 && b1.vy < 8 && !b1.rest)
assert.ok(bounce(-1).rest)
assert.ok(b1.keep < 1)

// cracks and craters: full, then gone by their life
assert.equal(markAlpha(1), 1)
assert.ok(markAlpha(EARTH.mark.full + 1) < 1)
assert.equal(markAlpha(EARTH.mark.life), 0)

// shake: full close to the player, falling with distance, nothing far away
assert.equal(shakeAt(0.5, 2), 0.5)
assert.ok(shakeAt(0.5, 10) < 0.5 && shakeAt(0.5, 10) > 0)
assert.ok(shakeAt(0.5, 10) > shakeAt(0.5, 20))
assert.equal(shakeAt(0.5, 40), 0)

// the wall rises middle segment first, every segment fully up in under half a second
assert.ok(wallRise(0.1, 2) > wallRise(0.1, 0))
for (let i = 0; i < EARTH.wall.segments; i++) assert.equal(wallRise(0.5, i), 1)
assert.equal(wallRise(0, 2), 0)

// dust along a rolling path carries fractions so none are lost
let carry = 0
let total = 0
for (let i = 0; i < 100; i++) {
  const r = alongPath(0.1, EARTH.boulder.dustPerMetre, carry)
  total += r.n
  carry = r.carry
}
assert.equal(total, Math.floor(10 * EARTH.boulder.dustPerMetre))

// dust is brown on soil, greyer on stone
const soil = dustColor(0)
const stone = dustColor(1)
assert.ok((soil >> 16) - (soil & 255) > (stone >> 16) - (stone & 255), 'soil dust is warmer than stone dust')

// the heavy hit's stagger is short: it cannot lock someone between the slow Earth cuts
assert.ok(EARTH.hit.stagger < COMBOS.earth[0].dur - COMBOS.earth[0].hitAt)
console.log('earth-fx tests passed')

// Step 60: dust and rock take the ground's colour
{
  const ch = (h: number) => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
  const red = 0x8a4a2e, grey = 0x707274, sand = 0xc8b48a
  const dr = ch(dustFromGround(red)), dg = ch(dustFromGround(grey)), ds = ch(dustFromGround(sand))
  assert.ok(dr[0] - dr[2] > dg[0] - dg[2] + 20, 'red-brown ground gives warmer dust than grey ground')
  assert.ok(ds[0] + ds[1] + ds[2] > dg[0] + dg[1] + dg[2], 'sand dust is paler than grey dust')
  for (const g of [red, grey, sand]) {
    const d = ch(dustFromGround(g)), c = ch(g)
    assert.ok(d[0] + d[1] + d[2] >= c[0] + c[1] + c[2], 'dust is lighter than its ground')
    const t = ch(rockTint(g))
    assert.ok(Math.max(...t) <= 255 && Math.min(...t) > 60, 'the rock tint keeps the rock visible')
    const gr = ch(gritFromGround(g, 0.5))
    assert.ok(gr[0] + gr[1] + gr[2] < c[0] + c[1] + c[2], 'grit is darker than its ground')
  }
  const tr = ch(rockTint(red))
  assert.ok(tr[0] > tr[2], 'rock over red ground leans red')
  const tg = ch(rockTint(grey))
  assert.ok(Math.abs(tg[0] - tg[2]) < 12, 'rock over grey ground stays grey')
  assert.ok(GROUND_TINT.dustMix > 0 && GROUND_TINT.dustMix <= 1)
}
