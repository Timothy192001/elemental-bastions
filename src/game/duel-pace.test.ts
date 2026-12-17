import assert from 'node:assert/strict'
import { DUEL_PACE, duelCostK, energyDelay, energyRegenK, paidCost, refillTime } from './duel-pace.ts'
import { SIGNATURE } from './signature.ts'
import { MIGHT } from './element-might.ts'

// other modes are unchanged
assert.equal(energyDelay(false), SIGNATURE.energy.delay)
assert.equal(energyRegenK(false), MIGHT.energy.regen)
for (const c of [10, 30, 40, 60]) assert.equal(duelCostK(c, false), 1)
assert.equal(paidCost(40, false), 40 * MIGHT.energy.cost)

// small moves cost the same in duel modes; big ones less
assert.equal(duelCostK(10, true), 1, 'a Jab / shot tap costs the same')
assert.equal(duelCostK(DUEL_PACE.bigFrom, true), DUEL_PACE.bigCostK)
assert.ok(paidCost(45, true) < paidCost(45, false))
assert.ok(energyDelay(true) < energyDelay(false))
assert.ok(energyRegenK(true) > energyRegenK(false))

// the aim: a large move every 3 s with two small ones between is sustainable, from Energy alone
for (const big of [35, 40, 45, 60]) {
  const spent = paidCost(big, true) + 2 * paidCost(10, true)
  // three spends in 3 s: each spend waits the delay before refilling, so count the refill time over what is left
  const refill = (3 - 3 * energyDelay(true)) * SIGNATURE.energy.regen * energyRegenK(true)
  assert.ok(refill >= spent, `big ${big}: ${spent.toFixed(1)} spent, ${refill.toFixed(1)} back in 3 s`)
  // and a big move alone refills in well under 3 s
  assert.ok(refillTime(paidCost(big, true), true) < 2, `big ${big} refills in ${refillTime(paidCost(big, true), true).toFixed(2)} s`)
}
// ...but not by a landslide: the most expensive move (Tornado 60) still takes over a second to earn back
assert.ok(refillTime(paidCost(60, true), true) > 1)

console.log('duel-pace tests passed')
