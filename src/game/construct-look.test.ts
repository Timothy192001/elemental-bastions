// Tests for construct-look.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import {
  BULWARK, CONSTRUCT, DEVIL, FIGHTER, bulwarkCollider, constructOn, devilScale, fireballRadius, lingerK, nearOnSpan, pillarHeight, remainsLife, rockRadius, setConstructLook, spanCircles, spikeSize, tall, wide,
  type ConstructKind,
} from './construct-look.ts'

const KINDS: ConstructKind[] = ['wall', 'bulwark', 'guard', 'slab', 'spike', 'ring', 'rock', 'crystal', 'sheet', 'wave']
const within = (v: number, lo: number, hi: number, what: string) => assert.ok(v >= lo - 1e-9 && v <= hi + 1e-9, `${what}: ${v.toFixed(2)} not in ${lo}-${hi}`)

// ---- off (every mode but the Trial and the Duel): everything is neutral ----
assert.equal(constructOn(), false, 'off until a duel starts')
for (const k of KINDS) {
  assert.equal(tall(k), 1, `${k} height off`)
  assert.equal(wide(k), 1, `${k} width off`)
}
for (const k of ['marks', 'wet', 'stand'] as const) assert.equal(lingerK(k), 1, `${k} linger off`)
for (const k of ['rubble', 'crystal'] as const) assert.equal(remainsLife(k), 0, `no ${k} remains off`)
for (const s of [0.45, 0.6, 0.9, 1, 1.2, 1.5]) assert.equal(spikeSize(s), s, 'spikes keep their size off')
for (const r of [0.36, 0.7, 0.83, 0.9, 1.15]) assert.equal(rockRadius(r), r, 'rocks keep their radius off')

// ---- on: the table ----
setConstructLook(true)
assert.equal(constructOn(), true)
for (const k of KINDS) {
  assert.equal(tall(k), CONSTRUCT[k].h)
  assert.equal(wide(k), CONSTRUCT[k].w)
  assert.ok(CONSTRUCT[k].h >= 1 && CONSTRUCT[k].w >= 1, `${k} never shrinks`)
}
assert.equal(lingerK('marks'), 4)
assert.equal(lingerK('wet'), 4)
assert.equal(lingerK('stand'), 2.5)
assert.equal(remainsLife('rubble'), 60)
assert.equal(remainsLife('crystal'), 45)

// ---- on: every kind lands in its target band ----
// Base sizes (m) are the drawn sizes measured from the game's own meshes before this pass.
const BASE = {
  wall: { tops: [2.04, 2.49], width: 4.74, depth: 1.23 }, //  kit Stone Wall (stoneWall() at 1.4 / 1.45)
  bulwark: { tops: [1.41, 1.72], width: 3.39, depth: 0.88 }, // Earth Art wall (stoneWall() at 1)
  guard: { tops: [1.23, 1.48], slabWidth: 0.85 }, //          guard slabs
  slab: { tops: [1.01, 1.69] }, //                            Earth Wave centre slab, near and far
  spike: { fissure: 3.2, pillar: 4.8 }, //                    sig.spike at size 1 and 1.5
  ring: { combo: [0.84, 1.47], pound: [1.12, 1.94] }, //      spike ring out of the ground
  rock: { shotFull: 0.36 * 2.3, shotAcross: 1.908, bend: [0.7, 0.9, 0.8], bendAcross: 1.05 * 1.862 }, // radius, and width per radius
  crystal: { tops: [1.56, 2.61], across: 1.74 }, //           Ice Prison
  sheet: { height: 2.6, chord: 4.09 }, //                     Water Wall
  wave: { tidal: 1.6, sweep: 0.75 }, //                       crest heights
}
// kit Stone Wall and Water Wall: 3.6-4.4 m tall, about 6 m wide; two fighter heights and more
for (const t of BASE.wall.tops) within(t * tall('wall'), 3.5, 4.45, 'kit Stone Wall top')
within(BASE.wall.width * wide('wall'), 5.7, 6.5, 'kit Stone Wall width')
within(BASE.sheet.height * tall('sheet'), 3.6, 4.4, 'Water Wall height')
within(BASE.sheet.chord * wide('sheet'), 5.7, 6.5, 'Water Wall width')
assert.ok((BASE.wall.tops[0] * tall('wall')) / FIGHTER >= 1.95, 'the kit wall is two fighters tall')
// the Earth Art's wall: 3.5-4.3 m tall, 5.4 m wide
for (const t of BASE.bulwark.tops) within(t * tall('bulwark'), 3.5, 4.35, 'Bulwark top')
within(BASE.bulwark.width * wide('bulwark'), 5.2, 5.6, 'Bulwark width')
// Earth Wave slabs: x1.6 tall, and still inside the wave's 4.6 m hit band (3 slabs at +-1.43 m, 2.3 m wide each)
assert.equal(tall('slab'), 1.6)
within(BASE.slab.tops[1] * tall('slab'), 2.4, 2.8, 'Earth Wave far slab')
assert.ok(2 * 2.3 * 0.62 + 0.8 * 2.3 * wide('slab') <= 2 * 2.3 + 0.5, 'the slab row stays in the hit band')
// spikes: the Fissure's 4 m, nothing past the Earth Pillar's 4.8 m, never smaller than before
within(BASE.spike.fissure * spikeSize(1), 3.9, 4.1, 'Fissure spike')
assert.equal(spikeSize(1.5), 1.5, 'the Earth Pillar stays')
assert.equal(spikeSize(1.4), 1.5)
assert.equal(spikeSize(2), 2, 'a bigger spike is never shrunk')
for (const s of [0.45, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.3]) assert.ok(spikeSize(s) > s && spikeSize(s) <= CONSTRUCT.spikeMax)
// spike rings: the combo's 2.0-3.5 m, the ground pound's 2.7-4.7 m
within(BASE.ring.combo[0] * tall('ring'), 2.0, 3.55, 'combo ring low')
within(BASE.ring.combo[1] * tall('ring'), 2.0, 3.55, 'combo ring high')
within(BASE.ring.pound[0] * tall('ring'), 2.65, 4.7, 'pound ring low')
within(BASE.ring.pound[1] * tall('ring'), 2.65, 4.7, 'pound ring high')
// rocks: up to 2.0-2.2 m across, look and hit from the one radius
within(rockRadius(BASE.rock.shotFull) * BASE.rock.shotAcross, 2.0, 2.2, 'Rock Shot at full charge')
let widest = 0
for (const r of BASE.rock.bend) {
  const grown = rockRadius(r)
  assert.ok(grown > r && grown <= CONSTRUCT.rockMax + 1e-9)
  widest = Math.max(widest, grown * BASE.rock.bendAcross)
}
within(widest, 2.0, 2.2, 'the biggest bend rock')
assert.equal(rockRadius(1.15), 1.15, 'a fully charged boulder already past the cap is not shrunk')
assert.equal(rockRadius(1), CONSTRUCT.rockMax)
// Ice Prison: 2.65-4.4 m
for (const t of BASE.crystal.tops) within(t * tall('crystal'), 2.6, 4.45, 'Ice Prison crystal')
within(BASE.crystal.across * wide('crystal'), 2.4, 2.8, 'Ice Prison across')
// the tidal crest: 2.4 m
within(BASE.wave.tidal * tall('wave'), 2.35, 2.45, 'tidal crest')
within(BASE.wave.sweep * tall('wave'), 1.0, 1.2, 'sweep wave')
// guard slabs stay about head height: taller than today, never a wall between the camera and the foe
for (const t of BASE.guard.tops) within(t * tall('guard'), 1.55, 1.95, 'guard slab')
assert.ok(BASE.guard.tops[1] * tall('guard') < 3.5 * 0.6, 'guard slabs are nowhere near wall height')
within(BASE.guard.slabWidth * wide('guard'), 0.95, 1.1, 'guard slab width')

// ---- the Earth Art's wall as an obstacle: three circles along the 5.4 m wall, not one in the middle ----
{
  const col = bulwarkCollider()
  const drawnHalf = BULWARK.half * wide('bulwark')
  assert.equal(col.radius, BULWARK.radius)
  // the outer circles' rims end at the drawn wall's ends (within 10 cm), and never past them
  assert.ok(Math.abs(col.span + col.radius - drawnHalf) < 0.1, `collider ${col.span + col.radius} v wall ${drawnHalf}`)
  // neighbouring circles overlap: nobody slips between them
  const mids = spanCircles(10, 20, 0, col.span)
  assert.equal(mids.length, BULWARK.circles)
  for (let i = 1; i < mids.length; i++) assert.ok(Math.hypot(mids[i].x - mids[i - 1].x, mids[i].z - mids[i - 1].z) < col.radius * 2)
  // yaw 0: the wall runs along x
  assert.ok(Math.abs(mids[0].x - (10 - col.span)) < 1e-9 && Math.abs(mids[2].x - (10 + col.span)) < 1e-9)
  for (const m of mids) assert.ok(Math.abs(m.z - 20) < 1e-9)
  // turned a quarter (three.js rotation.y): the wall runs along -z / +z
  const turned = spanCircles(0, 0, Math.PI / 2, col.span)
  assert.ok(Math.abs(turned[0].x) < 1e-9 && Math.abs(Math.abs(turned[0].z) - col.span) < 1e-9)
  // it blocks far less empty air in front than one circle wide enough to cover the wall would
  assert.ok(col.radius < drawnHalf * 0.4)
  // shots and blows measure to the wall's line: beside the middle the nearest point is straight across,
  // past an end it is the end; a shot 1 m off the wall's end is NOT stopped by a 0.95 m wall
  const p = nearOnSpan(0, 0, 0, col.span, 1, 3)
  assert.ok(Math.abs(p.x - 1) < 1e-9 && Math.abs(p.z) < 1e-9)
  const end = nearOnSpan(0, 0, 0, col.span, 9, 0)
  assert.ok(Math.abs(end.x - col.span) < 1e-9 && Math.abs(end.z) < 1e-9)
  const far = nearOnSpan(0, 0, 0, col.span, -9, 2)
  assert.ok(Math.abs(far.x + col.span) < 1e-9)
  // a shot (radius 0.5) at the wall's drawn end is stopped; the old single 1.4 m circle let it through
  const shot = { x: drawnHalf - 0.3, z: 0.4 }
  const n = nearOnSpan(0, 0, 0, col.span, shot.x, shot.z)
  assert.ok(Math.hypot(n.x - shot.x, n.z - shot.z) <= col.radius + 0.5)
  assert.ok(Math.hypot(shot.x, shot.z) > BULWARK.off + 0.5)
  // the same object can be reused (no garbage each shot each tick)
  const out = { x: 0, z: 0 }
  assert.equal(nearOnSpan(1, 2, 0.3, 0, 5, 5, out), out)
  assert.deepEqual(out, { x: 1, z: 2 })
}

// ---- and off again: a match in another mode after a duel is back to normal ----
setConstructLook(false)
assert.deepEqual(bulwarkCollider(), { span: 0, radius: 1.4 })
assert.deepEqual(spanCircles(3, 4, 1, 0), [{ x: 3, z: 4 }])
assert.deepEqual(nearOnSpan(3, 4, 1, 0, 9, 9), { x: 3, z: 4 })
for (const k of KINDS) assert.equal(tall(k) * wide(k), 1)
assert.equal(lingerK('stand'), 1)
assert.equal(remainsLife('rubble'), 0)
assert.equal(spikeSize(1), 1)
assert.equal(rockRadius(0.7), 0.7)

// ---- Fire and Air (writer 3): off is neutral, on lands two to four fighters tall ----
{
  const FA: ConstructKind[] = ['flamewall', 'flamering', 'pillar', 'wheel', 'fireball', 'shield']
  for (const k of FA) assert.equal(tall(k) * wide(k), 1, `${k} off`)
  for (const k of ['scorch', 'ember', 'burn'] as const) assert.equal(lingerK(k), 1, `${k} off`)
  for (const k of ['pillar', 'smoulder', 'devil'] as const) assert.equal(remainsLife(k), 0, `${k} off`)
  assert.equal(fireballRadius(0.45), 0.45)
  assert.equal(pillarHeight(1), 0, 'no standing fire off')
  assert.deepEqual(devilScale(1.8), { h: 0, w: 0 }, 'no dust devil off')
  setConstructLook(true)
  for (const k of FA) assert.ok(tall(k) >= 1 && wide(k) >= 1, `${k} never shrinks`)
  // the Fire Wall's curtain and the Wind Shield's wall (on the guard panel's 1.85 m): two fighters and more
  within(1.85 * tall('flamewall'), 2 * FIGHTER, 4 * FIGHTER, 'Fire Wall curtain')
  within(1.85 * tall('shield'), 2 * FIGHTER, 4 * FIGHTER, 'Wind Shield wall')
  // the Fire Wheel (torus 1.15 + 0.34 tube, standing on edge): 4 m, over two fighters
  within(2 * (1.15 + 0.34) * tall('wheel'), 2 * FIGHTER, 4 * FIGHTER, 'Fire Wheel')
  // flame rings: the ground ring's 1.25 m band to 2.5 m, under the 3 m that would wall off the screen (report flag G)
  within(1.25 * tall('flamering'), 2.2, 3, 'ground flame ring')
  // standing fire: two to three fighters for the usual blasts, never past the cap
  within(pillarHeight(1), 2 * FIGHTER, 3 * FIGHTER, 'pillar at size 1')
  within(pillarHeight(1.53), 2 * FIGHTER, 3 * FIGHTER, 'pillar at the wheel end')
  assert.equal(pillarHeight(9), CONSTRUCT.pillarMax)
  assert.equal(pillarHeight(0), 0)
  // fireballs: one radius for look and hit, grown, never past the cap, never shrunk
  assert.equal(fireballRadius(0.45), 0.45 * 1.25)
  assert.equal(fireballRadius(0.35), 0.35 * 1.25)
  assert.equal(fireballRadius(0.95), CONSTRUCT.fireballMax)
  assert.equal(fireballRadius(1.3), 1.3, 'a ball already past the cap keeps its size')
  // dust devils: the Tornado (7.5 m) at 0.6: 4.5 m at size 1, never past 1.4x that
  within(7.5 * devilScale(1).h, 2 * FIGHTER, 4 * FIGHTER, 'dust devil at size 1')
  within(7.5 * devilScale(1.8).h, 2 * FIGHTER, 4 * FIGHTER, 'dust devil at the cannon')
  assert.ok(devilScale(9).h <= DEVIL.h * DEVIL.most + 1e-9)
  // what stays: scorch 52 s (40-60), embers glow about 11 s (8-12), the ground smoulders 40 s
  within(8 * lingerK('scorch'), 40, 60, 'scorch gone at')
  within(3.5 * lingerK('ember'), 8, 12, 'ember glow')
  within(remainsLife('smoulder'), 40, 60, 'smoulder')
  assert.ok(remainsLife('pillar') < 2, 'standing fire is tall only round the hit (it does not burn)')
  setConstructLook(false)
}

console.log('construct-look tests passed')
