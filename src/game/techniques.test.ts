import assert from 'node:assert/strict'
import { SIGNATURE } from './signature.ts'
import { CONSTRUCT, setConstructLook } from './construct-look.ts'
import { measureFeel } from './move-feel.ts'
import {
  BOT_TECH, botTechWait, botTechnique, SLOT_ORDER, TECH, TECHS, aimAt, blastShare, fanYaws, geyserLevel, inBand, lobUp, nextMoveSlot, prevMoveSlot, quakeClear, slabRise, slabSinkAt, sweptHit, techFor,
  volleyBall, wheelSize, wheelSpin, type TechId,
} from './techniques.ts'

// Swap cycles through all four slots and back
let slot = SLOT_ORDER[0]
const seen: string[] = []
for (let i = 0; i < 4; i++) {
  seen.push(slot)
  slot = nextMoveSlot(slot)
}
assert.deepEqual(seen, ['art', 'sig', 'tech1', 'tech2'])
assert.equal(slot, 'art')

// every element has two different techniques, none shared, each with a name, button, clip and timing
const all = new Set<TechId>()
for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  const [a, b] = TECHS[el]
  assert.notEqual(a, b)
  assert.equal(techFor(el, 'tech1'), a)
  assert.equal(techFor(el, 'tech2'), b)
  assert.equal(techFor(el, 'art'), null)
  assert.equal(techFor(el, 'sig'), null)
  all.add(a)
  all.add(b)
}
assert.equal(all.size, 8)
for (const id of all) {
  assert.ok(TECH.name[id] && TECH.button[id] && TECH.clip[id].startsWith('Kata_'), id)
  // fits in a full energy bar, and can be used at least twice in a row from full
  assert.ok(TECH.cost[id] > 0 && TECH.cost[id] * 2 <= SIGNATURE.energy.max, `${id} cost`)
  // the caster is busy at least until the move goes off
  assert.ok(TECH.busy[id] >= TECH.lead[id], `${id} busy`)
  // the button label fits the phone button
  assert.ok(TECH.button[id].length <= 8, `${id} label`)
}
// the volley fires every shot before the caster is free again
assert.ok(TECH.lead.volley + (TECH.volley.shots - 1) * TECH.volley.every <= TECH.busy.volley)

// aim: nearest foe in the cone and range; none behind or too far
const foes = [{ dx: 0, dz: -5 }, { dx: 0, dz: 12 }, { dx: 1, dz: 6 }, { dx: 0, dz: 40 }]
assert.equal(aimAt(0, 1, foes, 20, 0.5), 2)
assert.equal(aimAt(0, 1, [{ dx: 0, dz: -5 }], 20, 0.5), -1)
assert.equal(aimAt(0, 1, [{ dx: 0, dz: 40 }], 20, 0.5), -1)

// fan: evenly spread, middle straight ahead, edges at ± half the fan
const yaws = fanYaws(0.3, 7, 0.75)
assert.equal(yaws.length, 7)
assert.ok(Math.abs(yaws[3] - 0.3) < 1e-9)
assert.ok(Math.abs(yaws[0] - (0.3 - 0.375)) < 1e-9 && Math.abs(yaws[6] - (0.3 + 0.375)) < 1e-9)
assert.deepEqual(fanYaws(1, 1, 0.5), [1])

// swept hit: a shot jumping past a thin foe in one step still hits it; one passing wide does not
assert.ok(sweptHit(0, 0, 0, 3, 0.2, 1.5, 0.4))
assert.ok(!sweptHit(0, 0, 0, 3, 1, 1.5, 0.4))
assert.ok(sweptHit(0, 0, 0, 3, 0, 3.3, 0.4))
assert.ok(!sweptHit(0, 0, 0, 3, 0, -1, 0.4))

// band: in front, inside the half width, between the two distances
assert.ok(inBand(0.5, 4, 0, 1, 3, 5, 1))
assert.ok(!inBand(1.5, 4, 0, 1, 3, 5, 1))
assert.ok(!inBand(0, 6, 0, 1, 3, 5, 1))
assert.ok(inBand(4, 0.5, 1, 0, 3, 5, 1))

// blast: full in the middle, less to the edge, nothing past it
assert.equal(blastShare(0, 4), 1)
assert.equal(blastShare(2, 4), 1)
assert.ok(blastShare(3.9, 4) > 0.3 && blastShare(3.9, 4) < 0.5)
assert.equal(blastShare(4.1, 4), 0)

// boulder lob: comes down where it was aimed, on flat ground and up a hill
for (const [dist, dy] of [[10, 0], [18, 2], [6, -1.5]]) {
  const b = TECH.boulder
  const vy = lobUp(dist, dy, b.speed, b.gravity)
  const t = dist / b.speed
  const y = vy * t - 0.5 * b.gravity * t * t
  assert.ok(Math.abs(y - dy) < 1e-9, `lob ${dist} ${dy}`)
}

// geyser: flat while it bubbles, up fast, stands, falls, then gone
const G = TECH.geyser
assert.equal(geyserLevel(0), 0)
assert.equal(geyserLevel(G.warn * 0.9), 0)
assert.ok(geyserLevel(G.warn + G.rise * 0.5) > 0.6)
assert.ok(Math.abs(geyserLevel(G.warn + G.rise + 0.3) - 1) < 0.05)
assert.ok(geyserLevel(G.warn + G.rise + G.hold + G.fall * 0.5) > 0)
assert.equal(geyserLevel(G.warn + G.rise + G.hold + G.fall + 0.01), -1)

// earth wave slabs: burst up quickly, sink, gone at the end of their life
// jumping the Earth Wave: a plain jump clears the usual slabs; where they stand x1.6 taller (a one-on-one)
// it takes a double jump, and the line stays comfortably under a double jump's top
{
  const feel = measureFeel(7)
  const apex = feel.jumpHeight
  const doubleApex = feel.jumpHeight + feel.doubleJumpHeight
  setConstructLook(false)
  assert.equal(quakeClear(), 1.2)
  assert.ok(quakeClear() < apex, `a plain jump (${apex.toFixed(2)} m) clears the usual wave`)
  setConstructLook(true)
  const big = quakeClear()
  assert.ok(big > apex, `the tall wave (${big} m) is not cleared by a plain jump (${apex.toFixed(2)} m)`)
  assert.ok(big <= doubleApex - 0.45, `and sits well under a double jump (${doubleApex.toFixed(2)} m)`)
  assert.ok(big <= TECH.quake.clear * CONSTRUCT.slab.h + 1e-9, 'never more than the slabs grew by')
  assert.equal(big, TECH.quake.clearMax)
  setConstructLook(false)
  assert.equal(quakeClear(), TECH.quake.clear)
}
assert.equal(slabRise(0), 0)
assert.ok(slabRise(0.12) > 0.99)
assert.ok(slabRise(0.4) > 0 && slabRise(0.4) < 1)
assert.equal(slabRise(TECH.quake.life), 0)
// a one-on-one: standing x2.5 as long, full height until it sinks over the usual time
assert.equal(slabRise(1.0, TECH.quake.life * 2.5), 1)
assert.ok(slabRise(TECH.quake.life * 2.5 - 0.1, TECH.quake.life * 2.5) > 0)
assert.equal(slabRise(TECH.quake.life * 2.5, TECH.quake.life * 2.5), 0)
assert.equal(slabSinkAt(), 0.12)

// the wheel rolls without sliding: one turn per circumference
assert.ok(Math.abs(wheelSpin(2 * Math.PI * TECH.wheel.radius) - 2 * Math.PI) < 1e-9)

// a full bar does at least as much single-target damage with each technique as the signature move it
// sits beside could not exceed by more than double: keep them in the same league
for (const id of all) {
  const per = id === 'volley' ? TECH.volley.damage * TECH.volley.shots : id === 'daggers' ? TECH.daggers.damage * 3 : (TECH as unknown as Record<string, { damage: number }>)[id].damage
  assert.ok(per >= 20 && per <= 60, `${id} damage ${per}`)
}

for (const sl of SLOT_ORDER) {
  assert.equal(prevMoveSlot(nextMoveSlot(sl)), sl)
  assert.equal(nextMoveSlot(prevMoveSlot(sl)), sl)
}
assert.equal(prevMoveSlot('art'), 'tech2')
console.log('techniques tests passed')

// bots: a technique only when the target is in its range; both picked over many rolls; waits scale
for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  const [a, b] = TECHS[el]
  const picked = new Set<string | null>()
  for (let r = 0; r < 1; r += 0.1) picked.add(botTechnique(el, 8, r))
  assert.ok(picked.has(a) && picked.has(b), `${el} both at 8 m`)
  assert.equal(botTechnique(el, 0.5, 0.3), null)
  assert.equal(botTechnique(el, 60, 0.3), null)
  for (const id of [a, b]) {
    const [near, far] = BOT_TECH.range[id]
    assert.ok(near < far && far <= 22, `${id} range`)
    // never asks for more than the move can reach
    const reach = id === 'geyser' ? TECH.geyser.range : id === 'boulder' ? TECH.boulder.range : id === 'quake' ? TECH.quake.range
      : id === 'wheel' ? TECH.wheel.range : id === 'volley' ? TECH.volley.range : id === 'daggers' ? TECH.daggers.range
      : id === 'blade' ? TECH.blade.range : TECH.cannon.range
    assert.ok(far <= reach, `${id} far ${far} <= reach ${reach}`)
  }
}
assert.ok(botTechWait(true, 1, 0.5) < botTechWait(false, 1, 0.5))
assert.ok(botTechWait(true, 1.8, 0.5) > botTechWait(true, 1, 0.5))
assert.ok(Math.abs(botTechWait(true, 1, 0.5) - BOT_TECH.every.captain) < 1e-9)
console.log('techniques bot tests passed')

// a one-on-one: the Fire Wheel and the Volley's balls grow, and their hits grow by the same number
{
  // (the answers are shared objects written in place: copy them to keep them)
  const off = { ...wheelSize() }
  assert.deepEqual(off, { radius: TECH.wheel.radius, hit: TECH.wheel.hit })
  assert.deepEqual(volleyBall(), { scale: 1, hit: TECH.volley.hit })
  setConstructLook(true)
  const on = { ...wheelSize() }
  assert.ok(on.radius > off.radius && on.hit > off.hit)
  assert.ok(Math.abs(on.radius / off.radius - on.hit / off.hit) < 1e-9, 'look and hit grow together')
  // the drawn wheel (radius + 0.34 m tube) is two fighters tall and more
  assert.ok(2 * (on.radius + 0.34 * on.radius / off.radius) >= 3.6)
  // rolls without sliding on its own radius
  assert.ok(Math.abs(wheelSpin(on.radius * Math.PI) - Math.PI) < 1e-9)
  const vb = volleyBall()
  assert.ok(Math.abs(vb.hit / TECH.volley.hit - vb.scale) < 1e-9 && vb.scale > 1)
  setConstructLook(false)
  assert.deepEqual({ ...wheelSize() }, off)
  assert.equal(wheelSize(), wheelSize(), 'no new object per call (read every frame)')
  console.log('techniques wheel / volley size tests passed')
}
