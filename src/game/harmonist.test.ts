import assert from 'node:assert/strict'
import {
  BENDER_ORDER, HARMONY, HARMONY_MOVES, damageScale, harmonyMove, inFlow, moveCost, nextHarmony, normalizeBender, pickBotStance, stanceColor,
} from './harmonist.ts'
import { techFor } from './techniques.ts'

// eight moves, two per element, no repeats, each a real move
assert.equal(HARMONY_MOVES.length, 8)
for (const el of ['fire', 'water', 'earth', 'air'] as const) assert.equal(HARMONY_MOVES.filter((m) => m.el === el).length, 2, el)
assert.equal(new Set(HARMONY_MOVES.map((m) => `${m.el}:${m.slot}`)).size, 8)
for (const m of HARMONY_MOVES) assert.ok(m.slot === 'sig' || techFor(m.el, m.slot), `${m.el} ${m.slot}`)
assert.equal(techFor('fire', HARMONY_MOVES[0].slot), 'volley')
assert.equal(techFor('water', HARMONY_MOVES[3].slot), 'daggers')
assert.equal(techFor('earth', HARMONY_MOVES[4].slot), 'boulder')
assert.equal(techFor('earth', HARMONY_MOVES[5].slot), 'quake')
assert.equal(techFor('air', HARMONY_MOVES[6].slot), 'cannon')
// the two moves of an element sit together, so Swap goes element by element
for (let i = 0; i < 8; i += 2) assert.equal(HARMONY_MOVES[i].el, HARMONY_MOVES[i + 1].el)

// the cycle wraps both ways and visits every move once
assert.equal(nextHarmony(7), 0)
assert.equal(nextHarmony(0, true), 7)
const seen = new Set<number>()
let i = 0
for (let k = 0; k < 8; k++) { seen.add(i); i = nextHarmony(i) }
assert.equal(seen.size, 8)
assert.equal(i, 0)
assert.equal(nextHarmony(NaN), 1)
assert.equal(harmonyMove(9).el, harmonyMove(1).el)
assert.equal(harmonyMove(-1).slot, HARMONY_MOVES[7].slot)

// costs: a plain bender pays the base; a Harmonist pays more, except in flow
assert.equal(moveCost(30, false), 30)
assert.equal(moveCost(30, true), 30 * HARMONY.costMul)
assert.equal(moveCost(30, true, true), 30)
assert.ok(HARMONY.costMul > 1 && HARMONY.costMul <= 1.5)
assert.ok(inFlow(0.5, false))
assert.ok(!inFlow(0.5, true))
assert.ok(!inFlow(HARMONY.flowWindow + 0.1, false))
assert.ok(!inFlow(-1, false))

// softer hits, but not much
assert.equal(damageScale(false), 1)
assert.ok(damageScale(true) < 1 && damageScale(true) >= 0.75)

// four different colours
assert.equal(new Set(['fire', 'water', 'earth', 'air'].map((e) => stanceColor(e as 'fire'))).size, 4)

// setup field
assert.deepEqual([...BENDER_ORDER], ['element', 'harmonist'])
assert.equal(normalizeBender('harmonist'), 'harmonist')
assert.equal(normalizeBender('x'), 'element')
assert.equal(normalizeBender(undefined), 'element')

// bot picks: close moves near, far moves far, always a valid index
assert.equal(HARMONY_MOVES[pickBotStance(3, 0.1)].el, 'earth')
assert.equal(HARMONY_MOVES[pickBotStance(40, 0.1)].el, 'air')
for (const d of [0, 5, 10, 20, 30, 80]) for (const r of [0, 0.49, 0.5, 0.99]) {
  const k = pickBotStance(d, r)
  assert.ok(k >= 0 && k < 8)
}

console.log('harmonist tests passed')
