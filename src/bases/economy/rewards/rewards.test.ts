// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/economy/rewards/rewards.test.ts
import assert from 'node:assert/strict'
import type { Resources } from '../../core/index.ts'
import { STARTER_RESOURCES } from '../../factions/save/index.ts'
import { SIEGE_REWARDS, settleSiege, siegePayout, type SiegeResult, type SiegeSide } from './index.ts'

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const PCTS = [0, 1, 25, 50, 75, 99, 100]
const SIDES: SiegeSide[] = ['attacker', 'defender']
const rich: Resources = { gold: 1e9, essence: 1e9 }
const siege = (winner: SiegeSide, defenderLevel: number, destructionPct: number): SiegeResult => ({ winner, defenderLevel, destructionPct })
const earned = (side: SiegeSide, level: number, pct: number) => siegePayout(side, siege(side, level, pct), rich).earned
const lost = (side: SiegeSide, level: number, pct: number, owned: Resources) =>
  siegePayout(side, siege(side === 'attacker' ? 'defender' : 'attacker', level, pct), owned).penalty
const NOTHING = { gold: 0, essence: 0, skillPoints: 0, soldiers: 0 }

// The agreed numbers at the ends of the table.
assert.deepEqual(earned('attacker', 1, 100), { gold: 240, essence: 40, skillPoints: 1, soldiers: 2 })
assert.deepEqual(earned('attacker', 1, 0), { gold: 120, essence: 20, skillPoints: 1, soldiers: 1 })
assert.deepEqual(earned('attacker', 10, 100), { gold: 16493, essence: 2749, skillPoints: 4, soldiers: 5 })
assert.deepEqual(earned('defender', 1, 0), { gold: 144, essence: 24, skillPoints: 1, soldiers: 0 })

// Every win pays something of everything, in whole numbers; better play and bigger bases never pay less.
for (const level of LEVELS) {
  for (const [i, pct] of PCTS.entries()) {
    const a = earned('attacker', level, pct)
    const d = earned('defender', level, pct)
    for (const n of [...Object.values(a), ...Object.values(d)]) assert.ok(Number.isSafeInteger(n) && n >= 0)
    assert.ok(a.gold > 0 && a.essence > 0 && a.skillPoints > 0 && a.soldiers > 0)
    assert.ok(d.gold > 0 && d.essence > 0 && d.skillPoints > 0)
    assert.equal(d.soldiers, 0)
    for (const k of ['gold', 'essence', 'skillPoints', 'soldiers'] as const) {
      if (i > 0) {
        assert.ok(a[k] >= earned('attacker', level, PCTS[i - 1])[k], `attack ${k} rises with destruction`)
        assert.ok(d[k] <= earned('defender', level, PCTS[i - 1])[k], `defense ${k} falls with destruction`)
      }
      if (level > 1) {
        assert.ok(a[k] >= earned('attacker', level - 1, pct)[k], `attack ${k} rises with level`)
        assert.ok(d[k] >= earned('defender', level - 1, pct)[k], `defense ${k} rises with level`)
      }
    }
  }
}

// Losing earns nothing, winning costs nothing, and both sides are settled at once, each on what it owns.
{
  const s = siege('attacker', 4, 80)
  const owned = { attacker: { gold: 500, essence: 90 }, defender: { gold: 4000, essence: 700 } }
  const both = settleSiege(s, owned)
  assert.deepEqual(both.attacker, siegePayout('attacker', s, owned.attacker))
  assert.deepEqual(both.defender, siegePayout('defender', s, owned.defender))
  assert.equal(both.attacker.won, true)
  assert.deepEqual(both.attacker.penalty, { gold: 0, essence: 0 })
  assert.equal(both.defender.won, false)
  assert.deepEqual(both.defender.earned, NOTHING)
  assert.ok(both.defender.penalty.gold > 0)
  assert.deepEqual(owned, { attacker: { gold: 500, essence: 90 }, defender: { gold: 4000, essence: 700 } }, 'nothing given is changed')
}

// A loss is small: at most 5% of what is owned, and the poorest win at that level pays for at least five of them.
for (const side of SIDES) {
  for (const level of LEVELS) {
    for (const pct of PCTS) {
      for (const owned of [{ gold: 300, essence: 60 }, { gold: 5000, essence: 900 }, rich]) {
        const p = lost(side, level, pct, owned)
        for (const c of ['gold', 'essence'] as const) {
          assert.ok(Number.isSafeInteger(p[c]) && p[c] >= 0)
          assert.ok(p[c] <= owned[c] * SIEGE_REWARDS.penalty.ofOwned)
          assert.ok(p[c] * 5 <= earned('attacker', level, 0)[c])
        }
      }
    }
  }
}

// Fighting well makes a loss cheaper.
assert.ok(lost('attacker', 5, 90, rich).gold < lost('attacker', 5, 10, rich).gold)
assert.ok(lost('defender', 5, 50, rich).gold < lost('defender', 5, 100, rich).gold)

// Never stuck: a loss takes nothing from a player at or below the starting stock, and no run of losses gets there.
for (const side of SIDES) {
  for (const poor of [{ gold: 0, essence: 0 }, { gold: 12, essence: 3 }, STARTER_RESOURCES]) {
    assert.deepEqual(lost(side, 10, 50, poor), { gold: 0, essence: 0 })
  }
  assert.deepEqual(lost(side, 10, 50, { gold: 251, essence: 51 }), { gold: 1, essence: 1 })
  const owned = { gold: 20000, essence: 4000 }
  for (let i = 0; i < 2000; i++) {
    const p = lost(side, 10, 50, owned)
    owned.gold -= p.gold
    owned.essence -= p.essence
  }
  assert.ok(owned.gold >= STARTER_RESOURCES.gold && owned.essence >= STARTER_RESOURCES.essence)
}

// Values out of range are held to it, and broken ones pay as the least.
assert.deepEqual(earned('attacker', 99, 400), earned('attacker', 10, 100))
assert.deepEqual(earned('attacker', Infinity, Infinity), earned('attacker', 10, 100))
assert.deepEqual(earned('attacker', -3, -20), earned('attacker', 1, 0))
assert.deepEqual(earned('attacker', 3.9, 50), earned('attacker', 3, 50))
assert.deepEqual(earned('attacker', NaN, NaN), earned('attacker', 1, 0))
assert.deepEqual(lost('attacker', 5, 50, { gold: NaN, essence: -40 }), { gold: 0, essence: 0 })

console.log('bases rewards: ok')
