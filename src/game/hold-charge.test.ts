import assert from 'node:assert/strict'
import { CHARGE_ELEMENTS, FULL_CHARGE, HOLD, HoldCharge, SHOCK, boostOf, chargeElement, chargeLevel, chargeNow, showCharge, tellThrown, type ChargeLeave } from './hold-charge.ts'

const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a}, not ${b}`)

// ---- the charge over time: the same at any frame rate -------------------------------------------------------------
assert.equal(HOLD.tap, 0.18)
assert.equal(chargeLevel(0), 0)
assert.equal(chargeLevel(HOLD.tap), 0)
near(chargeLevel(HOLD.tap + HOLD.full / 2), 0.5, 'half way')
assert.equal(chargeLevel(HOLD.tap + HOLD.full), 1)
assert.equal(chargeLevel(60), 1)
assert.equal(chargeLevel(NaN), 0)

// ---- what a charge makes of a move, for each element ----------------------------------------------------------------
for (const el of CHARGE_ELEMENTS) {
  const full = FULL_CHARGE[el]
  assert.ok(full.size >= 2 && full.size <= 2.6, `${el}: x${full.size} as big`)
  assert.ok(full.damage >= 1.8 && full.damage <= 2.2, `${el}: x${full.damage} the damage`)
  assert.deepEqual(boostOf(el, 0), { size: 1, damage: 1, push: 1 })
  near(boostOf(el, 1).size, full.size, `${el} size`)
  near(boostOf(el, 1).damage, full.damage, `${el} damage`)
  // evenly, with no steps, and never past the full charge
  near(boostOf(el, 0.5).size, (1 + full.size) / 2, `${el} half size`)
  near(boostOf(el, 0.5).damage, (1 + full.damage) / 2, `${el} half damage`)
  assert.deepEqual(boostOf(el, 7), boostOf(el, 1))
  assert.deepEqual(boostOf(el, -1), boostOf(el, 0))
  let was = boostOf(el, 0)
  for (let k = 0.01; k <= 1.0001; k += 0.01) {
    const b = boostOf(el, k)
    assert.ok(b.size > was.size && b.damage > was.damage && b.push > was.push)
    assert.ok(b.size - was.size < 0.02 && b.push < b.size)
    was = b
  }
  assert.ok(SHOCK[el].r > 3 && SHOCK[el].damage > 0)
}
// the ground gives way under Stone most of all
for (const el of CHARGE_ELEMENTS) if (el !== 'stone') assert.ok(SHOCK.stone.r > SHOCK[el].r && SHOCK.stone.damage > SHOCK[el].damage && FULL_CHARGE.stone.size > FULL_CHARGE[el].size)
assert.deepEqual(['earth', 'fire', 'water', 'air'].map(chargeElement), ['stone', 'flame', 'tide', 'gale'])
assert.deepEqual(CHARGE_ELEMENTS.map(chargeElement), [...CHARGE_ELEMENTS])

// ---- the button -------------------------------------------------------------------------------------------------------
/** holds for `sec`, then lets go */
function hold(sec: number, dt: number, leave: ChargeLeave | ((t: number) => ChargeLeave) = 'yes'): { out: { id: string; charge: number } | null; early: { id: string; charge: number } | null; b: HoldCharge<string> } {
  const b = new HoldCharge<string>()
  b.down('a')
  let early = null
  for (let i = 1; i * dt <= sec + 1e-9; i++) early = b.step(dt, typeof leave === 'string' ? leave : leave(i * dt)) ?? early
  return { early, out: b.up('a'), b }
}
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  // a tap goes off as it is let go, uncharged
  for (const sec of [0, 0.05, 0.1, 0.16]) assert.deepEqual(hold(sec, dt).out, { id: 'a', charge: 0 }, `${sec} s at ${1 / dt} fps is a tap`)
  // held, it charges by the time and nothing else
  for (const sec of [0.4, 0.8, 1.2]) {
    const { out, early } = hold(sec, dt)
    assert.equal(early, null)
    assert.ok(out && Math.abs(out.charge - chargeLevel(sec)) < dt / HOLD.full + 1e-6, `${sec} s at ${1 / dt} fps`)
  }
  // full, it waits there until it is let go
  assert.deepEqual(hold(5, dt).out, { id: 'a', charge: 1 })
}
{
  // it begins to charge the moment the tap is over, and is over when let go
  const b = new HoldCharge<string>()
  b.down('a')
  b.step(0.17, 'yes')
  assert.ok(!b.charging && b.level === 0)
  b.step(0.02, 'yes')
  assert.ok(b.charging && b.level < 0.02)
  assert.ok(b.up('a') && !b.charging && b.id === null && b.up('a') === null)
}
{
  // while another move has the body it waits at the edge, and charges from nothing after that
  const { out } = hold(1, 1 / 60, (t) => (t < 0.7 ? 'wait' : 'yes'))
  assert.ok(out && out.charge > 0.2 && out.charge < 0.3, `${out?.charge}`)
  assert.equal(hold(1, 1 / 60, 'wait').out?.charge, 0)
  // what cannot be made now is thrown as a tap at once, and only once
  const no = hold(1, 1 / 60, 'no')
  assert.deepEqual(no.early, { id: 'a', charge: 0 })
  assert.equal(no.out, null)
  // a stun takes a charge away and nothing is thrown
  const hit = hold(1, 1 / 60, (t) => (t < 0.6 ? 'yes' : 'no'))
  assert.equal(hit.early, null)
  assert.equal(hit.out, null)
}
{
  // two buttons: the later one counts, letting go of the other does nothing
  const b = new HoldCharge<string>()
  b.down('a')
  b.step(0.5, 'yes')
  b.down('b')
  assert.ok(!b.charging)
  assert.equal(b.up('a'), null)
  assert.deepEqual(b.up('b'), { id: 'b', charge: 0 })
  // dropped: a jump, a guard, a lost touch
  b.down('a')
  b.step(0.5, 'yes')
  assert.equal(b.cancel(), true)
  assert.equal(b.up('a'), null)
  assert.equal(b.cancel(), false)
}

// ---- what the bar, the glow and the stance read ------------------------------------------------------------------------
{
  const v = chargeNow.match
  showCharge(v, true, 'tide', 0.4, 1)
  assert.ok(v.on && v.el === 'tide' && v.level === 0.4 && v.yaw === 1 && !chargeNow.wall.on)
  showCharge(v, false)
  assert.ok(!v.on && v.level === 0)
  const n = v.throws
  tellThrown(v, 'gale', 0)
  assert.equal(v.throws, n, 'a tap is no charged throw')
  tellThrown(v, 'gale', 0.7)
  assert.ok(v.throws === n + 1 && v.thrown === 0.7 && v.thrownEl === 'gale')
}
console.log('hold-charge: ok')
