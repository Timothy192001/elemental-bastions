import assert from 'node:assert/strict'
import { COMBOS } from './combo.ts'
import {
  FIRE, bladeFx, carryLevel, bladeShowing, craterGlow, discPoint, flameColor, flashLevel, flicker, grassFlames, heatGlow, perFrame, ringCount,
  ringFlame, ringRadius, scorchAlpha, scorchAlphaK, share, smoulderLevel, tipGlow, wispRoom,
} from './fire-fx.ts'

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps

// one effect per combo cut, in the plan's order; the finisher (the spin that hits all round) is the ring
assert.equal(FIRE.blade.length, COMBOS.fire.length)
assert.deepEqual([0, 1, 2, 3].map(bladeFx), ['embers', 'sparks', 'tip', 'ring'])
assert.equal(bladeFx(4), null)
assert.equal(COMBOS.fire[3].kind, 'spin')
assert.ok(COMBOS.fire[3].minDot < 0)

// blade effects show round the moment the cut connects, not for the whole swing
for (const h of COMBOS.fire) {
  assert.ok(bladeShowing(h.hitAt, h.hitAt))
  assert.ok(!bladeShowing(0, h.hitAt))
  assert.ok(!bladeShowing(h.dur, h.hitAt))
}

// the tip glows up to the thrust's hit, peaks there, then cools
const thrust = COMBOS.fire[2]
assert.equal(tipGlow(0, thrust.hitAt), 0)
assert.ok(close(tipGlow(thrust.hitAt, thrust.hitAt), 1))
assert.ok(tipGlow(thrust.hitAt + 0.08, thrust.hitAt) < 1 && tipGlow(thrust.hitAt + 0.08, thrust.hitAt) > 0)
assert.equal(tipGlow(thrust.dur, thrust.hitAt), 0)

// budgets: Low draws half, never more than 400 for one effect (MASTER_PLAN performance budgets)
assert.equal(share(40, 'medium'), 40)
assert.equal(share(40, 'low'), 20)
assert.ok(share(40, 'high') > 40)
assert.equal(share(10000, 'high'), FIRE.maxPerEffect)
assert.ok(FIRE.maxPerEffect <= 400)
// the biggest single burst (a fully charged meteor: blast 2.6 x 1.28) stays in budget on High
const blast = 2.6 * 1.28
const meteorBurst = share((FIRE.burst.embers + FIRE.burst.sparks + FIRE.burst.smoke + FIRE.burst.flames) * blast + FIRE.meteor.embers, 'high')
assert.ok(meteorBurst <= 400, `meteor burst ${meteorBurst}`)
// a ring at its widest (the meteor's: 2.6 x 1.28 x 1.2 m) keeps its live flames in budget on High:
// flames live at most 0.5 s and a draw comes every ringStep
const widest = 2.6 * 1.28 * 1.2
const live = Math.ceil(ringCount(widest, 'high') * FIRE.ringShare) * Math.ceil(0.5 / FIRE.ringStep)
assert.ok(live <= 400, `ring flames ${live}`)
// no fire lights on Low; more on High
assert.equal(FIRE.lights.low, 0)
assert.ok(FIRE.lights.high >= FIRE.lights.medium && FIRE.lights.medium > 0)

// spawning at a rate keeps the remainder: 26 a second over 60 frames of 1/60 s makes 26
let carry = 0
let made = 0
for (let i = 0; i < 60; i++) {
  const r = perFrame(26, 1 / 60, carry)
  made += r.n
  carry = r.carry
}
assert.ok(made === 25 || made === 26, `made ${made}`)
assert.equal(perFrame(10, -1, 0).n, 0)

// rings grow from r0 to r1, fastest at the start; flames rise, burn, then die down
const sr = FIRE.spinRing
assert.ok(close(ringRadius(0, sr.r0, sr.r1, sr.time), sr.r0))
assert.ok(close(ringRadius(sr.time, sr.r0, sr.r1, sr.time), sr.r1))
assert.ok(close(ringRadius(sr.time * 9, sr.r0, sr.r1, sr.time), sr.r1))
const half = ringRadius(sr.time / 2, sr.r0, sr.r1, sr.time)
assert.ok(half - sr.r0 > (sr.r1 - sr.r0) / 2)
assert.equal(ringFlame(0, 1), 0)
assert.equal(ringFlame(0.5, 1), 1)
assert.ok(ringFlame(1.3, 1) > 0 && ringFlame(1.3, 1) < 1)
assert.equal(ringFlame(2, 1), 0)
// a bigger ring gets more flames, Low fewer
assert.ok(ringCount(3, 'medium') > ringCount(1, 'medium'))
assert.ok(ringCount(3, 'low') < ringCount(3, 'medium'))
assert.ok(ringCount(0.01, 'low') >= 6)

// scorch marks: full, then fading, gone by 8 s (MASTER_PLAN: scorch marks that fade after 8 s)
assert.equal(FIRE.scorch.life, 8)
assert.equal(scorchAlpha(0), 1)
assert.equal(scorchAlpha(FIRE.scorch.full), 1)
let prev = 1
for (let t = FIRE.scorch.full; t <= 8; t += 0.25) {
  const a = scorchAlpha(t)
  assert.ok(a <= prev + 1e-9)
  prev = a
}
assert.equal(scorchAlpha(8), 0)
assert.equal(scorchAlpha(-1), 0)
// the meteor crater glows hot and cools
assert.equal(craterGlow(0, 3), 1)
assert.ok(craterGlow(1.5, 3) < 0.5)
assert.equal(craterGlow(3, 3), 0)

// flame colour: white-yellow core, orange body, dark red tips, grey smoke
const c0 = flameColor(0)
assert.ok(c0[0] > 0.9 && c0[1] > 0.9 && c0[2] > 0.6) // near white
const c1 = flameColor(0.45)
assert.ok(c1[0] > c1[1] && c1[1] > c1[2]) // orange
const c2 = flameColor(0.72)
assert.ok(c2[0] > 0.4 && c2[1] < 0.2) // dark red
const c3 = flameColor(1)
assert.ok(Math.abs(c3[0] - c3[1]) < 0.05 && Math.abs(c3[1] - c3[2]) < 0.05) // grey
assert.deepEqual(flameColor(5), flameColor(1))
// it only ever gets darker
let lum = 9
for (let u = 0; u <= 1; u += 0.05) {
  const c = flameColor(u)
  const l = c[0] + c[1] + c[2]
  assert.ok(l <= lum + 1e-9)
  lum = l
}

// light: flicker stays near 1, a flash is instant and then falls away
for (let t = 0; t < 3; t += 0.013) {
  const k = flicker(t, 1.7)
  assert.ok(k > 1 - FIRE.light.flicker - 1e-9 && k < 1 + FIRE.light.flicker + 1e-9)
}
assert.ok(flashLevel(0) < 0.1, 'a flash rises, it never pops on')
assert.ok(flashLevel(FIRE.light.rise) > 0.6)
assert.ok(flashLevel(FIRE.light.flashTime / 2) < 0.5)
assert.equal(flashLevel(FIRE.light.flashTime), 0)

// hit reaction: armour heats almost at once and cools within FIRE.heat.time
assert.equal(heatGlow(0), 0)
assert.ok(heatGlow(FIRE.heat.time * 0.08) > 0.99)
assert.ok(heatGlow(FIRE.heat.time * 0.5) < 0.5)
assert.equal(heatGlow(FIRE.heat.time), 0)

// grass catches only on grass, never on Low, capped
assert.equal(grassFlames(2, false, 'high'), 0)
assert.equal(grassFlames(2, true, 'low'), 0)
assert.ok(grassFlames(1.5, true, 'medium') > 0)
assert.equal(grassFlames(50, true, 'high'), FIRE.grassBurn.max)

// disc points stay inside the disc
for (let i = 0; i < 50; i++) {
  const [x, z] = discPoint(2, (i * 0.37) % 1, (i * 0.61) % 1)
  assert.ok(Math.hypot(x, z) <= 2 + 1e-9)
}

console.log('fire-fx tests passed')

// Step 62: light caps per tier, and carried lights fade in and out
for (const t of ['low', 'medium', 'high'] as const) assert.ok(FIRE.lights[t] <= FIRE.lightCap[t], `lights on ${t} within the cap`)
assert.ok(FIRE.lightCap.medium <= 4 && FIRE.lightCap.high <= 8 && FIRE.lightCap.low === 0)
assert.ok(carryLevel(0, 0.1) < 0.05, 'a carried light starts dark')
assert.equal(carryLevel(1, 0.1), 1)
assert.ok(carryLevel(1, -FIRE.light.fall / 2) > 0.4 && carryLevel(1, -FIRE.light.fall / 2) < 0.6, 'and fades out when let go')
assert.equal(carryLevel(1, -FIRE.light.fall), 0)

// ---- duel modes: scars that stay, embers, smoulder (writer 3) ----
{
  assert.equal(scorchAlphaK(30, 6.5), 1, 'a duel scar is still full at 30 s')
  assert.ok(scorchAlphaK(45, 6.5) > 0 && scorchAlphaK(45, 6.5) < 1, 'fading at 45 s')
  assert.equal(scorchAlphaK(52, 6.5), 0, 'gone at 52 s')
  for (let t = 0; t < 60; t += 0.5) assert.equal(scorchAlphaK(t, 1), scorchAlpha(t), 'k 1 is the old fade')
  assert.ok(FIRE.scorch.max >= 72, 'room for a fight of scars')
  // the smoulder thins out, never cuts off
  const L = 40
  assert.equal(smoulderLevel(0, L), 1)
  assert.equal(smoulderLevel(L / 3 - 0.01, L), 1)
  let prev = 1
  for (let t = L / 3; t < L; t += 0.5) {
    const v = smoulderLevel(t, L)
    assert.ok(v <= prev + 1e-9 && v >= 0)
    assert.ok(prev - v < 0.05, 'no sudden stop')
    prev = v
  }
  assert.equal(smoulderLevel(L, L), 0)
  assert.equal(smoulderLevel(5, 0), 0, 'no smoulder with the look off')
  // a hard cap on its own wisps, and the shared bus's cap is respected first
  assert.ok(wispRoom(0, 0))
  assert.ok(!wispRoom(FIRE.smoulder.wisps, 0))
  assert.ok(!wispRoom(0, FIRE.smoulder.busy))
  assert.ok(FIRE.smoulder.busy < 260 && FIRE.smoulder.wisps <= 30, 'well inside the smoke bus')
  // what the wisps add at most: scars x (life / every) can never pass the cap
  assert.ok(FIRE.smoulder.scars.medium * (FIRE.smoulder.life / FIRE.smoulder.every) <= FIRE.smoulder.wisps)
  assert.ok(FIRE.grassBurn.most >= 12 && FIRE.grassBurn.most <= 32)
  console.log('fire-fx duel linger tests passed')
}
