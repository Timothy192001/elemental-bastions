import assert from 'node:assert/strict'
import { SWORD, bladeSpeed, impactLayers, whooshFor } from './combat-sfx.ts'
import { COMBOS } from './combo.ts'

// every cut in every combo has a whoosh in a sane range
for (const hits of Object.values(COMBOS)) {
  for (const h of hits) {
    const w = whooshFor(h.kind, h.hitAt)
    assert.ok(w.freq >= SWORD.whooshHz * SWORD.minK - 1e-9 && w.freq <= SWORD.whooshHz * SWORD.maxK + 1e-9, `${h.kind} pitch in range`)
    assert.ok(w.dur >= 0.09 && w.dur <= 0.32 && w.gain > 0 && w.sweep >= 1.3 - 1e-9 && w.sweep <= 1.7 + 1e-9)
  }
}

// faster cut = higher pitch, never lower
const slow = whooshFor('overhead', 0.3)
const fast = whooshFor('overhead', 0.13)
assert.ok(fast.freq > slow.freq, 'a faster swing whooshes higher')
assert.ok(fast.sweep >= slow.sweep, 'and rises more')
let prev = 0
for (let t = 0.6; t >= 0.08; t -= 0.02) {
  const f = whooshFor('diagonal', t).freq
  assert.ok(f >= prev - 1e-9, 'pitch rises with speed')
  prev = f
}
// Air's quick cuts are higher than Earth's heavy ones
assert.ok(whooshFor(COMBOS.air[0].kind, COMBOS.air[0].hitAt).freq > whooshFor(COMBOS.earth[0].kind, COMBOS.earth[0].hitAt).freq)
assert.ok(bladeSpeed('thrust', 0.2) < bladeSpeed('diagonal', 0.2), 'a thrust travels less')
assert.equal(whooshFor('slam', 0.5).heavy, true)
assert.equal(whooshFor('diagonal', 0.2).heavy, false)

// impacts: clean / blocked / parried all differ
const clean = impactLayers('clean', false, false)
const armour = impactLayers('clean', true, false)
const block = impactLayers('blocked', true, false)
const parry = impactLayers('parried', true, false)
assert.ok(clean.body > 0 && clean.metal === 0 && clean.ring === 0, 'clean on cloth is a thump only')
assert.ok(armour.metal > 0 && armour.body === clean.body, 'clean on armour adds a clank')
assert.ok(block.metal > armour.metal && block.body < clean.body, 'a block is a clang, less thump')
assert.ok(parry.ring > block.ring && parry.ring === 1, 'a parry rings brightest')
assert.ok(parry.reverb > block.reverb && clean.reverb === 0, 'only parries (and a little on blocks) get the reverb tail')
const heavy = impactLayers('clean', true, true)
assert.ok(heavy.body > armour.body && heavy.metal > armour.metal, 'heavy hits land harder')

console.log('combat sound tests passed')
