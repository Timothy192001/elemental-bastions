import assert from 'node:assert/strict'
import {
  BOT_KIT, botKit, botKitWait,
  KIT, KIT_BUTTON, KIT_LISTS, KIT_NAME, affordLevel, canPound, chargeCost, chargeLevel, inCone, kitCost, nextKit, pickInCone, poundDamage,
  wallCovers, wallLeft,
} from './kit.ts'

const ELS = ['fire', 'water', 'earth', 'air'] as const

// two lists, no move on both, every older move still reachable
assert.deepEqual([...KIT_LISTS.attack], ['shot', 'jab', 'sig', 'tech1', 'tech2'])
assert.deepEqual([...KIT_LISTS.skill], ['wall', 'control', 'utility', 'art'])
assert.equal(KIT_LISTS.attack.filter((s) => KIT_LISTS.skill.includes(s)).length, 0)
for (const s of ['sig', 'tech1', 'tech2', 'art'] as const) assert.ok(KIT_LISTS.attack.includes(s) || KIT_LISTS.skill.includes(s))

// Swap wraps both ways; a slot from the other list starts the list over
assert.equal(nextKit('attack', 'tech2'), 'shot')
assert.equal(nextKit('attack', 'shot', true), 'tech2')
assert.equal(nextKit('skill', 'art'), 'wall')
assert.equal(nextKit('skill', 'shot'), 'wall')
let s = KIT_LISTS.skill[0]
for (let i = 0; i < KIT_LISTS.skill.length; i++) s = nextKit('skill', s)
assert.equal(s, 'wall')

// names and buttons for every new move and element, all different within a move
for (const k of Object.keys(KIT_NAME) as (keyof typeof KIT_NAME)[]) {
  assert.equal(new Set(ELS.map((e) => KIT_NAME[k][e])).size, k === 'shot' || k === 'jab' ? 4 : 4)
  for (const e of ELS) assert.ok(KIT_BUTTON[k][e].length <= 7, `${k} ${e} button fits`)
}

// charge: a tap is level 0, it grows to 1 and stays; cost grows with it
assert.equal(chargeLevel(0.1), 0)
assert.equal(chargeLevel(KIT.charge.full), 1)
assert.equal(chargeLevel(5), 1)
assert.ok(chargeLevel(0.5) > 0 && chargeLevel(0.5) < 1)
assert.ok(chargeLevel(0.7) > chargeLevel(0.5))
assert.equal(chargeCost(0), KIT.charge.minCost)
assert.equal(chargeCost(1), KIT.charge.maxCost)
assert.equal(affordLevel(1, 100), 1)
assert.ok(affordLevel(1, 25) < 1 && chargeCost(affordLevel(1, 25)) <= 25 + 1e-9)
assert.equal(affordLevel(1, 5), 0)

// the moves differ: jabs are cheaper than control moves, Lightning hits hardest and stuns longest of
// the shots, Air's jab pushes most but hurts least, Earth's stuns longest
for (const e of ELS) {
  assert.ok(kitCost('jab', e) < kitCost('control', e))
  assert.ok(KIT.jab[e].damage < KIT.lightning.damage)
}
assert.equal(Math.max(...ELS.map((e) => KIT.jab[e].knock)), KIT.jab.air.knock)
assert.equal(Math.min(...ELS.map((e) => KIT.jab[e].damage)), KIT.jab.air.damage)
assert.equal(Math.max(...ELS.map((e) => KIT.jab[e].stun)), KIT.jab.earth.stun)
assert.ok(KIT.prison.stun > KIT.lightning.stun && KIT.prison.damage < KIT.lightning.damage)
assert.ok(kitCost('control', 'fire') > kitCost('control', 'water'))

// walls: straight walls cover the front only, the Air shield every side; earth stops it all
assert.ok(wallCovers('earth', 0, 1, 0, 5))
assert.ok(!wallCovers('earth', 0, 1, 0, -5))
assert.ok(wallCovers('air', 0, 1, 0, -5))
assert.equal(wallLeft('earth'), 0)
assert.ok(wallLeft('air') > wallLeft('fire'))

// pound: strongest in the middle, weaker at the edge, none past its reach; water reaches further
for (const e of ELS) {
  assert.equal(poundDamage(e, 0), KIT.pound.damage)
  assert.ok(poundDamage(e, 4) < poundDamage(e, 1))
  assert.equal(poundDamage(e, 20), 0)
}
assert.ok(poundDamage('water', 6) > 0 && poundDamage('fire', 6) === 0)
assert.ok(canPound(false, true, 2))
assert.ok(!canPound(false, false, 2))
assert.ok(!canPound(true, true, 2))
assert.ok(!canPound(false, true, 0.2))

// cones
assert.ok(inCone(0, 1, 0, 10, 15, 0.9))
assert.ok(!inCone(0, 1, 10, 0, 15, 0.9))
assert.ok(!inCone(0, 1, 0, 20, 15, 0.9))
assert.equal(pickInCone(0, 1, [{ dx: 0, dz: 12 }, { dx: 0.5, dz: 6 }, { dx: 0, dz: -3 }], 15, 0.7), 1)
assert.equal(pickInCone(0, 1, [{ dx: 0, dz: -3 }], 15, 0.7), -1)

// bots: heal low, armour close, walls when hurt and close, control in band, chase far, else nothing
assert.equal(botKit('water', 20, 0.45, 0.9), 'utility')
assert.equal(botKit('water', 20, 0.6, 0.9), null)
assert.equal(botKit('earth', 4, 0.5, 0.9), 'utility')
assert.equal(botKit('fire', 5, 0.4, 0.2), 'wall')
assert.equal(botKit('air', 5, 0.4, 0.2), 'wall')
assert.equal(botKit('fire', 5, 0.9, 0.2), null) // healthy and too close for Lightning
assert.equal(botKit('fire', 15, 0.9, 0.9), 'control')
assert.equal(botKit('air', 4, 0.9, 0.9), 'control')
assert.equal(botKit('water', 30, 0.9, 0.9), null)
assert.equal(botKit('air', 20, 0.9, 0.2), 'utility')
assert.equal(botKit('air', 20, 0.9, 0.8), null)
assert.equal(botKit('earth', 20, 0.9, 0.2), null) // earth never chases
for (const e of ELS) {
  const [lo, hi] = BOT_KIT.control[e]
  // every band sits inside the move's real reach
  const reach = e === 'fire' ? KIT.lightning.range : e === 'water' ? KIT.prison.range : e === 'earth' ? KIT.pillar.range : KIT.updraft.range
  assert.ok(lo < hi && hi <= reach, e)
}
assert.ok(botKitWait(true, 1, 0.5) < botKitWait(false, 1, 0.5))
assert.ok(botKitWait(true, 2, 0.5) > botKitWait(true, 1, 0.5))
assert.ok(BOT_KIT.onPlayer > 0 && BOT_KIT.onPlayer < 1)

console.log('kit tests passed')
