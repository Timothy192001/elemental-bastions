import assert from 'node:assert/strict'
import { FACTION_IDS, type StatBlock } from '../../core/index.ts'
import {
  FACTION_MULTIPLIERS, FACTION_STATS, MULTIPLIER, SIGNATURE_STATS, STAT_IDS, STAT_TOTAL,
  STRENGTHS, WEAKNESSES, multipliersFrom, statMultiplier, statTotal,
} from './index.ts'

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
const inRange = (m: number) => m >= 1 - MULTIPLIER.limit - 1e-9 && m <= 1 + MULTIPLIER.limit + 1e-9

// The table: the agreed bars, 420 points each.
const bars = (id: (typeof FACTION_IDS)[number]) => STAT_IDS.map((s) => FACTION_STATS[id][s])
assert.deepEqual(bars('stone'), [85, 95, 45, 70, 60, 65])
assert.deepEqual(bars('gale'), [55, 45, 95, 50, 95, 80])
assert.deepEqual(bars('tide'), [45, 70, 65, 95, 85, 60])
assert.deepEqual(bars('flame'), [95, 65, 70, 60, 45, 85])
assert.equal(STAT_TOTAL, 420)
assert.deepEqual(Object.keys(FACTION_STATS).sort(), [...FACTION_IDS].sort())

for (const id of FACTION_IDS) {
  const s = FACTION_STATS[id]
  assert.equal(statTotal(s), STAT_TOTAL, `${id} spends 420 points`)
  assert.ok(STAT_IDS.every((k) => s[k] >= 0 && s[k] <= 100), `${id} stays on the bars`)

  // Its two signature stats stand above its other four, and nobody beats it at the first.
  const [first, second] = SIGNATURE_STATS[id]
  assert.notEqual(first, second)
  for (const k of STAT_IDS)
    if (k !== first && k !== second) assert.ok(s[k] < Math.min(s[first], s[second]), `${id}: ${k} is below its signature stats`)
  for (const other of FACTION_IDS)
    if (other !== id) assert.ok(FACTION_STATS[other][first] < s[first], `${id} leads everyone in ${first}`)

  assert.ok(STRENGTHS[id].length > 0 && WEAKNESSES[id].length > 0)
  for (const [k, m] of Object.entries(FACTION_MULTIPLIERS[id])) assert.ok(inRange(m), `${id} ${k} ${m} within 20%`)
}

// Each multiplier reads its own bar, the right way round.
{
  const { stone, gale, tide, flame } = FACTION_MULTIPLIERS
  assert.ok(near(flame.damage, 1.1) && near(tide.damage, 0.9))
  assert.ok(near(stone.damageTaken, 0.9) && near(gale.damageTaken, 1.1), 'high Defense takes less')
  assert.ok(near(gale.moveSpeed, 1.1) && near(stone.moveSpeed, 0.9))
  assert.ok(near(tide.maxHp, 1.1) && near(gale.maxHp, 0.92))
  assert.ok(near(gale.recoveryRate, 1.1) && near(gale.cooldown, 0.9), 'high Recovery waits less')
  assert.ok(near(flame.recoveryRate, 0.9) && near(flame.cooldown, 1.1))
  assert.ok(near(flame.abilityEndurance, 1.06) && near(tide.abilityEndurance, 0.96))
}

// Neutral changes nothing, and the clamp holds for bars nobody should have.
assert.equal(statMultiplier(MULTIPLIER.neutral), 1)
assert.ok(near(statMultiplier(1000), 1.2) && near(statMultiplier(-1000), 0.8))
assert.ok(near(statMultiplier(1000, true), 0.8) && near(statMultiplier(-1000, true), 1.2))
for (const v of [0, 100, -500, 500]) {
  const s = Object.fromEntries(STAT_IDS.map((k) => [k, v])) as unknown as StatBlock
  assert.ok(Object.values(multipliersFrom(s)).every(inRange), `bars of ${v} stay within 20%`)
}

// Fair on paper: trading blows with no footwork, the best faction is less than 1.4 times the worst.
{
  const worth = FACTION_IDS.map((id) => {
    const m = FACTION_MULTIPLIERS[id]
    return (m.damage * m.recoveryRate * m.maxHp) / m.damageTaken
  })
  assert.ok(Math.max(...worth) / Math.min(...worth) < 1.4)
}
console.log('faction stats: ok')
