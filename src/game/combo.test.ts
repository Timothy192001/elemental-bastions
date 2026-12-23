import assert from 'node:assert/strict'
import { COMBO_LAST, COMBOS, blowGap, chainStep, isKick, nextBlow, COMBO_TUNING, FLARE, cancelCombo, cutBlow, flareCancel, comboActive, comboConnected, makeCombo, resetCombo, stepCombo, type ComboState } from './combo.ts'
import { HIT_PAUSE, HIT_STOP, HIT_STOP_MAX } from './assist.ts'
import { ORDER } from './elements.ts'

const DT = 1 / 60

// Run ticks, returning the hits that started and connected, in order.
function run(c: ComboState, hits: (typeof COMBOS)['earth'], seconds: number, pressed: (t: number) => boolean) {
  const started: number[] = []
  const connected: number[] = []
  let t = 0
  while (t < seconds) {
    stepCombo(c, hits, pressed(t), DT)
    if (c.started >= 0) started.push(c.started)
    if (c.connected >= 0) connected.push(c.connected)
    t += DT
  }
  return { started, connected }
}

// --- Tables ---
for (const id of ORDER) {
  const hits = COMBOS[id]
  assert.equal(hits.length, COMBO_LAST + 1, `${id}: five hits`)
  for (const h of hits) {
    assert.ok(h.hitAt > 0 && h.hitAt < h.dur, `${id} ${h.kind}: connects inside the hit`)
    assert.ok(h.damage > 0 && h.move > 0 && h.move <= 1, `${id} ${h.kind}: sane numbers`)
  }
  const fin = hits[COMBO_LAST]
  assert.ok(hits.slice(0, COMBO_LAST).every((h) => h.damage < fin.damage), `${id}: the finisher hits hardest`)
  assert.ok(new Set(hits.map((h) => h.kind)).size >= 3, `${id}: the cuts look different`)
  // Damage per second over a full chain stays close to the element's old single swing.
  const time = hits.reduce((s, h) => s + h.dur, 0) + COMBO_TUNING.finisherRecover
  const dps = hits.reduce((s, h) => s + h.damage, 0) / time
  assert.ok(dps > 1.3 && dps < 2.3, `${id}: combo dps multiplier ${dps.toFixed(2)} in range`)
}
// fists and kicks mixed, in every element; a kick stops the world longer than a fist, the finisher longest of all
for (const id of ORDER) {
  const hits = COMBOS[id]
  const kicks = hits.filter((h) => h.limb === 'foot').length
  assert.ok(kicks >= 2 && kicks <= 3, `${id}: ${kicks} kicks among five`)
  assert.equal(hits[0].limb, 'fist', `${id}: opens with a hand`)
  assert.equal(isKick(id, 2), hits[2].limb === 'foot')
  const chain = hits.slice(0, COMBO_LAST)
  for (const h of chain) {
    assert.ok(h.stop >= HIT_STOP.light && h.stop < HIT_PAUSE.big, `${id} ${h.kind}: a short stop`)
    assert.ok(h.limb === 'fist' || h.stop > hits[0].stop, 'a kick bites longer')
  }
  assert.ok(hits[COMBO_LAST].stop >= HIT_PAUSE.big && hits[COMBO_LAST].stop <= HIT_STOP_MAX, `${id}: the finisher always stops the world`)
}
// one at a time (bots): the chain climbs and, from three on, ends in the finisher
assert.deepEqual([4, 3, 2, 1, 0].map((left) => chainStep(5, left)), [0, 1, 2, 3, COMBO_LAST])
assert.deepEqual([2, 1, 0].map((left) => chainStep(3, left)), [0, 1, COMBO_LAST])
assert.deepEqual([1, 0].map((left) => chainStep(2, left)), [0, 1])
assert.equal(chainStep(1, 0), 0)
assert.equal(nextBlow('fire', -1, 0), 0)
assert.equal(nextBlow('fire', 0, 0.42), 1, 'on in the chain')
assert.equal(nextBlow('fire', 2, 2), 0, 'too late: from the top')
assert.equal(nextBlow('fire', COMBO_LAST, 0.1), 0, 'after the finisher, from the top')
assert.ok(blowGap('earth', COMBO_LAST) > COMBOS.earth[COMBO_LAST].dur)

assert.equal(COMBOS.earth[COMBO_LAST].kind, 'slam', 'Earth ends in a ground slam')
assert.ok(COMBOS.earth[COMBO_LAST].minDot <= -1, 'the slam hits all around')
assert.equal(COMBOS.fire[COMBO_LAST].kind, 'spin', 'Fire ends in a spin')
assert.ok(COMBOS.fire[COMBO_LAST].minDot <= -1 && COMBOS.fire[COMBO_LAST].burn > 1, 'the spin hits all around and burns longer')
assert.ok(COMBOS.air[COMBO_LAST].launch > 0, 'Air ends in an aerial finisher')
assert.equal(COMBOS.water[COMBO_LAST].kind, 'sweep', 'Water ends in a sweep')
assert.ok(COMBOS.water[COMBO_LAST].minDot < 0 && COMBOS.water[COMBO_LAST].slow > 1, 'the sweep is very wide and slows longer')
const avg = (id: keyof typeof COMBOS) => COMBOS[id].reduce((s, h) => s + h.dur, 0)
assert.ok(avg('air') < avg('fire') && avg('fire') < avg('water') && avg('water') < avg('earth'), 'Air fastest, Earth slowest')

// --- Holding attack runs the whole chain, each hit once, then rests ---
{
  const hits = COMBOS.fire
  const c = makeCombo()
  const total = hits.reduce((s, h) => s + h.dur, 0)
  const r = run(c, hits, total + 0.12, () => true)
  assert.deepEqual(r.started, [0, 1, 2, 3, 4], 'held: all five hits start in order')
  assert.deepEqual(r.connected, [0, 1, 2, 3, 4], 'each hit connects once')
  assert.ok(!comboActive(c) && c.recoverT > 0, 'rest after the finisher')
  const again = run(c, hits, COMBO_TUNING.finisherRecover + 0.02, () => true)
  assert.deepEqual(again.started, [0], 'a new chain starts from the first hit after the rest')
}

// --- One press, one hit ---
{
  const hits = COMBOS.earth
  const c = makeCombo()
  const r = run(c, hits, 1.5, (t) => t < DT)
  assert.deepEqual(r.started, [0], 'a single tap is a single hit')
  assert.deepEqual(r.connected, [0])
}

// --- Press within the grace window continues; after it, restarts ---
{
  const hits = COMBOS.water
  const c = makeCombo()
  run(c, hits, hits[0].dur + DT, (t) => t < DT)
  assert.ok(!comboActive(c) && c.graceT > 0, 'between hits, waiting')
  const r = run(c, hits, 0.1, (t) => t < DT)
  assert.deepEqual(r.started, [1], 'a press in the grace window gives the second hit')

  const late = makeCombo()
  run(late, hits, hits[0].dur + COMBO_TUNING.grace + 0.1, (t) => t < DT)
  const r2 = run(late, hits, 0.1, (t) => t < DT)
  assert.deepEqual(r2.started, [0], 'too late: back to the first hit')
}

// --- Pressing before the blade lands does not queue (no skipping ahead by mashing early) ---
{
  const hits = COMBOS.earth
  const c = makeCombo()
  // Press only during the wind-up of hit 1.
  const r = run(c, hits, hits[0].dur + 0.02, (t) => t < hits[0].hitAt - 0.05)
  assert.deepEqual(r.started, [0], 'early presses during the wind-up are not queued')
}

// --- Cancel ---
{
  const hits = COMBOS.air
  const c = makeCombo()
  stepCombo(c, hits, true, DT)
  assert.ok(comboActive(c) && !comboConnected(c, hits), 'started, not yet landed')
  cancelCombo(c)
  const r = run(c, hits, 0.5, () => false)
  assert.deepEqual(r.connected, [], 'a cancelled hit never connects')
  assert.ok(!comboActive(c), 'idle after cancel')
  const n = run(c, hits, 0.05, (t) => t < DT)
  assert.deepEqual(n.started, [0], 'after a cancel the chain starts over')
  resetCombo(c)
  assert.deepEqual(c, makeCombo(), 'reset')
}

// --- combat-depth 15: Fire's Flare Cancel: recovery only, once per combo, next light FLARE.lead s sooner ---
{
  const hits = COMBOS.fire
  const c = makeCombo()
  stepCombo(c, hits, true, DT)
  assert.equal(flareCancel(c, hits), false, 'not before the blade lands')
  while (c.t < hits[0].hitAt) stepCombo(c, hits, false, DT)
  assert.equal(flareCancel(c, hits), true, 'in the recovery')
  assert.equal(comboActive(c), false)
  // the dash takes 0.28 s; a press then still continues to hit 2, already FLARE.lead in
  for (let t = 0; t < 0.28; t += DT) stepCombo(c, hits, false, DT)
  stepCombo(c, hits, true, DT)
  assert.equal(c.started, 1, 'the chain goes on')
  assert.ok(Math.abs(c.t - FLARE.lead) < 1e-9, 'next light comes sooner')
  while (c.t < hits[1].hitAt) stepCombo(c, hits, false, DT)
  assert.equal(flareCancel(c, hits), false, 'once per combo')
  // a new combo gets it again
  cancelCombo(c)
  c.graceT = 0
  stepCombo(c, hits, true, DT)
  assert.equal(c.started, 0)
  while (c.t < hits[0].hitAt) stepCombo(c, hits, false, DT)
  assert.equal(flareCancel(c, hits), true, 'a new combo has its own')
  // never on the finisher
  const f = makeCombo()
  f.step = COMBO_LAST
  f.t = hits[COMBO_LAST].hitAt + 0.01
  assert.equal(flareCancel(f, hits), false)
}

// ---- a tap after the finisher has landed is not eaten: whoever keeps the press (game.ts) begins the next chain with it
for (const el of ORDER) {
  const hits = COMBOS[el]
  const c = makeCombo()
  while (c.connected !== COMBO_LAST) stepCombo(c, hits, true, DT)
  const from = hits[COMBO_LAST].hitAt
  const ready = hits[COMBO_LAST].dur + COMBO_TUNING.finisherRecover
  // tapped once, a little before the rest is over
  let kept = 0
  let began = -1
  for (let t = from; t < ready + 0.5 && began < 0; t += DT) {
    if (Math.abs(t - (ready - 0.25)) < DT / 2) kept = COMBO_TUNING.buffer
    stepCombo(c, hits, kept > 0, DT)
    assert.ok(!c.queued, 'nothing is queued behind a finisher')
    kept -= DT
    if (c.started >= 0) began = c.started
  }
  assert.equal(began, 0, `${el}: the next chain begins`)
}
// the press is kept for longer than any wind-up that a blow can follow
for (const el of ORDER) for (const h of COMBOS[el].slice(0, COMBO_LAST)) assert.ok(COMBO_TUNING.buffer > h.hitAt + 1 / 60)

// ---- one tempo at every frame rate
for (const el of ORDER) {
  const at = (dt: number): number => {
    const c = makeCombo()
    let t = -dt // (the first tick only begins the first blow)
    while (c.connected !== COMBO_LAST) {
      stepCombo(c, COMBOS[el], true, dt)
      t += dt
    }
    return t
  }
  assert.ok(Math.abs(at(1 / 30) - at(1 / 120)) < 0.045, `${el}: 30 and 120 frames a second reach the finisher together`)
}

// ---- Block or a jump takes over in the middle of a blow
{
  const hits = COMBOS.earth
  const c = makeCombo()
  stepCombo(c, hits, true, DT)
  cutBlow(c, hits)
  assert.ok(!comboActive(c) && c.last === -1, 'still winding up: lost')
  while (c.connected !== 0) stepCombo(c, hits, true, DT)
  cutBlow(c, hits)
  assert.ok(!comboActive(c) && c.connected === 0)
  stepCombo(c, hits, true, DT)
  assert.equal(c.started, 1, 'landed: the chain goes on from there')
  const f = makeCombo()
  while (f.connected !== COMBO_LAST) stepCombo(f, hits, true, DT)
  cutBlow(f, hits)
  stepCombo(f, hits, true, DT)
  assert.equal(f.started, -1, 'a finisher keeps its rest, however it is cut')
}

console.log('combo tests passed')
