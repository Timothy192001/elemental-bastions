import assert from 'node:assert/strict'
import { AURA, HIT_SOURCES, applyAura, applyWorld, auraFor, canApply, clearAura, makeAura, stepAura, worldAura } from './aura.ts'

// element -> aura
assert.equal(auraFor('fire', false), 'scorched')
assert.equal(auraFor('water', false), 'soaked')
assert.equal(auraFor('water', true), 'chilled')
assert.equal(auraFor('earth', false), 'dusted')
assert.equal(auraFor('air', false), null, 'Air leaves no aura')

// every hit source is in the table; only water moves are ice
for (const [k, v] of Object.entries(HIT_SOURCES)) {
  assert.ok(v.element === 'caster' || v.element === 'none', k)
  if (v.element === 'none') assert.equal(v.ice.length, 0, k)
}
for (const k of ['combo', 'heavy', 'drop', 'bend', 'technique', 'kit', 'signature', 'pound', 'storm', 'tower', 'hazard']) assert.ok(HIT_SOURCES[k], k)

// apply, last, the per-attacker cooldown, replace, run out
{
  const s = makeAura()
  assert.equal(applyAura(s, 'scorched', 1, 0), true)
  assert.equal(s.kind, 'scorched')
  assert.equal(s.left, AURA.time.scorched)
  assert.equal(applyAura(s, 'scorched', 1, 0.3), false, 'same attacker within 0.5 s')
  assert.equal(canApply(s, 2, 0.3), true, 'another attacker can')
  assert.equal(applyAura(s, 'soaked', 1, 0.5), true)
  assert.equal(s.kind, 'soaked')
  assert.equal(s.left, AURA.time.soaked)
  stepAura(s, 2)
  assert.equal(s.left, AURA.time.soaked - 2)
  stepAura(s, 10)
  assert.equal(s.kind, null)
  applyAura(s, 'dusted', 3, 5)
  clearAura(s)
  assert.equal(s.kind, null)
  // a world top-up never shortens a longer aura of the same kind
  applyAura(s, 'soaked', 4, 9)
  applyAura(s, 'soaked', AURA.worldId, 9, AURA.world)
  assert.equal(s.left, AURA.time.soaked)
}

// a world aura never overwrites a hit's aura of another element
{
  const s = makeAura()
  applyAura(s, 'dusted', 1, 0)
  assert.equal(applyWorld(s, 'soaked', 0), false)
  assert.equal(s.kind, 'dusted')
  clearAura(s)
  assert.equal(applyWorld(s, 'soaked', 0), true)
  assert.equal(s.left, AURA.world)
}
// world auras
assert.equal(worldAura({ lava: true, ice: false, water: false, rain: true }), 'scorched')
assert.equal(worldAura({ lava: false, ice: true, water: false, rain: false }), 'chilled')
assert.equal(worldAura({ lava: false, ice: false, water: true, rain: false }), 'soaked')
assert.equal(worldAura({ lava: false, ice: false, water: false, rain: true }), 'soaked')
assert.equal(worldAura({ lava: false, ice: false, water: false, rain: false }), null)
// colours are all different
assert.equal(new Set(Object.values(AURA.colour)).size, 4)
console.log('aura ok')

// ---- combat-depth 19: every element on every aura (and frozen) ----
import { REACTION, canReact, firestorm, makeReact, react, reacted, reactionDamage, stepReact } from './aura.ts'
{
  const H = (el: 'fire' | 'water' | 'earth' | 'air', ice = false, heavy = false) => ({ el, ice, heavy })
  const want: Record<string, string | null> = {
    'scorched fire': null, 'scorched water': 'quench', 'scorched ice': 'quench', 'scorched earth': 'magma', 'scorched air': 'swirl',
    'soaked fire': 'steam', 'soaked water': null, 'soaked ice': 'freeze', 'soaked earth': 'mire', 'soaked air': 'swirl',
    'chilled fire': 'melt', 'chilled water': 'freeze', 'chilled ice': null, 'chilled earth': null, 'chilled air': 'swirl',
    'dusted fire': null, 'dusted water': 'mudlock', 'dusted ice': 'mudlock', 'dusted earth': null, 'dusted air': 'sandblast',
    'none fire': null, 'none water': null, 'none ice': null, 'none earth': null, 'none air': null,
  }
  for (const [k, r] of Object.entries(want)) {
    const [aura, h] = k.split(' ')
    const hit = h === 'ice' ? H('water', true) : H(h as 'fire' | 'water' | 'earth' | 'air')
    assert.equal(react(aura === 'none' ? null : (aura as 'scorched'), false, hit), r, k)
  }
  // frozen: Fire melts, Earth or any heavy shatters, light water / air on a frozen foe with no aura: nothing
  assert.equal(react(null, true, H('fire')), 'melt')
  assert.equal(react(null, true, H('earth')), 'shatter')
  assert.equal(react(null, true, H('air', false, true)), 'shatter')
  assert.equal(react(null, true, H('water')), null)
  // cooldown, freeze length by kind, immunity
  const s = makeReact()
  assert.equal(canReact(s, 'steam', 0), true)
  assert.equal(reacted(s, 'freeze', 0, 'soldier'), REACTION.freeze.soldier)
  assert.equal(canReact(s, 'steam', 0.5), false, 'one reaction a second')
  assert.equal(canReact(s, 'steam', 1.0), true)
  assert.equal(canReact(s, 'freeze', 3), false, 'immune to Freeze')
  assert.equal(canReact(s, 'freeze', 1.2 + 4 + 0.01), true)
  {
    const f = makeReact()
    reacted(f, 'freeze', 10, 'captain')
    assert.equal(canReact(f, 'shatter', 10.5), true, 'a Freeze can be shattered inside the cooldown')
    assert.equal(canReact(f, 'steam', 10.5), false)
  }
  stepReact(s, 2)
  assert.equal(s.frozenLeft, 0)
  assert.equal(reacted(makeReact(), 'freeze', 0, 'captain'), 0.8)
  assert.equal(reacted(makeReact(), 'freeze', 0, 'rival'), 0.5)
  const m = makeReact()
  reacted(m, 'freeze', 0, 'soldier')
  reacted(m, 'shatter', 0.5, 'soldier')
  assert.equal(m.frozenLeft, 0, 'shatter ends the freeze')
  assert.equal(reactionDamage('steam'), 1.5)
  assert.equal(reactionDamage('melt'), 2)
  assert.equal(reactionDamage('shatter'), 1.6)
  assert.equal(reactionDamage('magma'), 1)
  assert.equal(firestorm('fire', 0.5), true)
  assert.equal(firestorm('fire', 1.5), false)
  assert.equal(firestorm('water', 0.5), false)
  console.log('reactions ok')
}
