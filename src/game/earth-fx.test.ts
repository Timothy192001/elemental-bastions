import assert from 'node:assert/strict'
import {
  EARTH, GROUND_TINT, alongPath, dustFromGround, gritFromGround, rockTint, bladeFx, bounce, chunkScale, dustColor, markAlpha, shakeAt, share, spikeHeight, spikeLife, spikeOpen, spikeSpot, wallRise,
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
// a short ring (the Fissure's four side spikes) is gone sooner than a full one, never later
assert.ok(spikeLife(4) < spikeLife())
// the pound's two rings, a slam's and a Fissure's side spikes can all stand at once
assert.ok(EARTH.rings >= 4)
// a tall ring parts toward a close viewer: low spikes on the viewer's side, full height round the back and the
// sides, the change smooth; a far viewer (a side-on camera, the foe's view across the field) sees the whole ring
{
  const o = EARTH.open
  assert.equal(spikeOpen(0, 0, 6.7), o.low)
  assert.equal(spikeOpen(0.3, 0, 6.7), o.low)
  assert.equal(spikeOpen(-0.3, 0, 6.7), o.low)
  assert.equal(spikeOpen(Math.PI, 0, 6.7), 1)
  assert.equal(spikeOpen(Math.PI / 2, 0, 6.7), 1)
  assert.equal(spikeOpen(-Math.PI / 2, 0, 6.7), 1)
  // headings wrap: 3.1 and -3.1 rad are neighbours
  assert.equal(spikeOpen(3.1, -3.1, 6.7), o.low)
  assert.equal(spikeOpen(0.2 + Math.PI * 6, 0, 6.7), o.low)
  let prev: number = o.low
  for (let a = o.from; a <= o.to + 1e-9; a += 0.02) {
    const k = spikeOpen(a, 0, 6.7)
    assert.ok(k >= prev - 1e-9 && k >= o.low && k <= 1, 'rises smoothly from low to full')
    assert.ok(Math.abs(k - spikeOpen(-a, 0, 6.7)) < 1e-9, 'the same both sides')
    prev = k
  }
  for (const a of [0, 0.4, 1, 2, 3]) assert.equal(spikeOpen(a, 0, o.near), 1)
  for (const a of [0, 0.4, 1, 2, 3]) assert.equal(spikeOpen(a, 0, 40), 1)
  // the chase camera sits about 6.7 m behind the player: well inside `near`
  assert.ok(o.near > 6.7 * 1.3 && o.low > 0.2 && o.low < 0.5)
}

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
// since the constructs pass the whole wall is up in 0.4 s (the stagger went from 0.06 to 0.03 s a segment)
for (let i = 0; i < EARTH.wall.segments; i++) assert.equal(wallRise(0.4, i), 1)
assert.ok(wallRise(0.03, 0) === 0 && wallRise(0.07, 0) > 0, 'the end segments still start after the middle')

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

// a longer stand (a one-on-one): the spikes stand for the hold given, then sink as before
assert.equal(spikeHeight(EARTH.spikes.rise + 2, 0, 2.2), 1)
assert.equal(spikeHeight(spikeLife(1, 2.2) + 0.01, 0, 2.2), 0)
assert.ok(spikeLife(1, 2.2) > spikeLife(1))
