import assert from 'node:assert/strict'
import { COMBOS, COMBO_TUNING, FLARE, cancelCombo, flareCancel, comboActive, comboConnected, makeCombo, resetCombo, stepCombo, type ComboState } from './combo.ts'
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
  assert.equal(hits.length, 4, `${id}: four hits`)
  for (const h of hits) {
    assert.ok(h.hitAt > 0 && h.hitAt < h.dur, `${id} ${h.kind}: connects inside the hit`)
    assert.ok(h.damage > 0 && h.move > 0 && h.move <= 1, `${id} ${h.kind}: sane numbers`)
  }
  const fin = hits[3]
  assert.ok(hits.slice(0, 3).every((h) => h.damage < fin.damage), `${id}: the finisher hits hardest`)
  assert.ok(new Set(hits.map((h) => h.kind)).size >= 3, `${id}: the cuts look different`)
  // Damage per second over a full chain stays close to the element's old single swing.
  const time = hits.reduce((s, h) => s + h.dur, 0) + COMBO_TUNING.finisherRecover
  const dps = hits.reduce((s, h) => s + h.damage, 0) / time
  assert.ok(dps > 1.3 && dps < 2.3, `${id}: combo dps multiplier ${dps.toFixed(2)} in range`)
}
assert.equal(COMBOS.earth[3].kind, 'slam', 'Earth ends in a ground slam')
assert.ok(COMBOS.earth[3].minDot <= -1, 'the slam hits all around')
assert.equal(COMBOS.fire[3].kind, 'spin', 'Fire ends in a spin')
assert.ok(COMBOS.fire[3].minDot <= -1 && COMBOS.fire[3].burn > 1, 'the spin hits all around and burns longer')
assert.ok(COMBOS.air[3].launch > 0, 'Air ends in an aerial finisher')
assert.equal(COMBOS.water[3].kind, 'sweep', 'Water ends in a sweep')
assert.ok(COMBOS.water[3].minDot < 0 && COMBOS.water[3].slow > 1, 'the sweep is very wide and slows longer')
const avg = (id: keyof typeof COMBOS) => COMBOS[id].reduce((s, h) => s + h.dur, 0)
assert.ok(avg('air') < avg('fire') && avg('fire') < avg('water') && avg('water') < avg('earth'), 'Air fastest, Earth slowest')

// --- Holding attack runs the whole chain, each hit once, then rests ---
{
  const hits = COMBOS.fire
  const c = makeCombo()
  const total = hits.reduce((s, h) => s + h.dur, 0)
  const r = run(c, hits, total + 0.05, () => true)
  assert.deepEqual(r.started, [0, 1, 2, 3], 'held: all four hits start in order')
  assert.deepEqual(r.connected, [0, 1, 2, 3], 'each hit connects once')
  assert.ok(!comboActive(c) && c.recoverT > 0, 'rest after the finisher')
  const again = run(c, hits, COMBO_TUNING.finisherRecover + 0.05, () => true)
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
  f.step = 3
  f.t = hits[3].hitAt + 0.01
  assert.equal(flareCancel(f, hits), false)
}

console.log('combo tests passed')
