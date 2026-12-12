import assert from 'node:assert/strict'
import { AFFINITY, BEATS, affinity, affinityBalance, affinityDamage, affinityParry } from './affinity.ts'
import { COMBOS } from './combo.ts'
import { ELEMENTS, type ElementId } from './elements.ts'
import { BALANCE } from './balance.ts'
import { BOT_COMBAT } from './bot-combat.ts'

const ELS: ElementId[] = ['earth', 'fire', 'air', 'water']

// the cycle
assert.equal(affinity('water', 'fire'), 'aligned')
assert.equal(affinity('fire', 'water'), 'against')
assert.equal(affinity('fire', 'air'), 'aligned')
assert.equal(affinity('air', 'earth'), 'aligned')
assert.equal(affinity('earth', 'water'), 'aligned')
assert.equal(affinity('fire', 'earth'), 'neutral')
assert.equal(affinity('water', 'air'), 'neutral')
assert.equal(affinity('fire', 'fire'), 'neutral')
assert.equal(affinity('water', 'fire', false), 'neutral', 'setting off')
for (const e of ELS) {
  assert.equal(ELS.filter((o) => affinity(e, o) === 'aligned').length, 1, `${e} beats one`)
  assert.equal(ELS.filter((o) => affinity(e, o) === 'against').length, 1, `${e} loses to one`)
  assert.notEqual(BEATS[BEATS[e]], e)
}
assert.equal(affinityDamage('aligned'), AFFINITY.aligned.damage)
assert.equal(affinityDamage('against'), AFFINITY.against.damage)
assert.equal(affinityBalance('aligned'), 1.25)
assert.equal(affinityParry('aligned'), -0.03)
assert.equal(affinityParry('neutral'), 0)

// ---- D5 balance sims (seeded) ----
let seed = 12345
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)

/** a captain's light-combo damage per second and balance per second */
function rates(e: ElementId) {
  const hits = COMBOS[e]
  const t = hits.reduce((a, h) => a + h.dur, 0)
  const mult = hits.reduce((a, h) => a + h.damage, 0)
  return { dps: (ELEMENTS[e].playerDamage * mult) / t, bps: (BALANCE.light[e] * hits.length) / t, hp: ELEMENTS[e].playerHp }
}

/** one duel at samurai skill: lights with blocks and parries, balance breaks, a ±25% skill roll per side */
function duel(a: ElementId, b: ElementId): 0 | 1 {
  const sk = BOT_COMBAT.samurai
  const side = [a, b].map((e) => ({ e, ...rates(e), bal: 0, broken: 0, skill: 0.75 + rnd() * 0.5 }))
  side[0].hp = side[0].hp
  for (let t = 0; t < 120; t += 0.1) {
    for (let i = 0; i < 2; i++) {
      const me = side[i]
      const them = side[1 - i]
      if (me.broken > 0) {
        me.broken -= 0.1
        continue
      }
      if (rnd() > 0.55) continue // not attacking this moment (spacing, defending)
      const aff = affinity(me.e, them.e)
      const roll = rnd()
      const parry = (sk.perfectParry + sk.normalParry) * (aff === 'aligned' ? 0.75 : 1)
      if (them.broken <= 0 && roll < parry) {
        me.bal += 20 // parried: the attacker's balance
      } else if (them.broken <= 0 && roll < parry + 0.25) {
        them.bal += me.bps * 0.1 * 0.6 * affinityBalance(aff) * 1.8
        them.hp -= me.dps * 0.1 * 0.25 * affinityDamage(aff) * me.skill * 1.8
      } else {
        them.bal += me.bps * 0.1 * affinityBalance(aff) * 1.8
        them.hp -= me.dps * 0.1 * affinityDamage(aff) * me.skill * (them.broken > 0 ? 1.5 : 1) * 1.8
      }
      if (them.bal >= 100) {
        them.bal = 50
        them.broken = 2.2
      }
      if (me.bal >= 100) {
        me.bal = 50
        me.broken = 2.2
      }
      me.bal = Math.max(0, me.bal - 1.6)
      if (them.hp <= 0) return i as 0 | 1
    }
  }
  return side[0].hp / rates(a).hp >= side[1].hp / rates(b).hp ? 0 : 1
}

const wins: Record<string, number> = {}
const games: Record<string, number> = {}
for (const e of ELS) wins[e] = games[e] = 0
for (let n = 0; n < 2000; n++) {
  const a = ELS[Math.floor(rnd() * 4)]
  let b = ELS[Math.floor(rnd() * 4)]
  if (b === a) b = ELS[(ELS.indexOf(a) + 1 + Math.floor(rnd() * 3)) % 4]
  const w = duel(a, b)
  games[a]++
  games[b]++
  wins[w === 0 ? a : b]++
}
const duelRate: Record<string, number> = {}
for (const e of ELS) {
  duelRate[e] = +(wins[e] / games[e]).toFixed(3)
  assert.ok(duelRate[e] >= 0.4 && duelRate[e] <= 0.6, `${e} 1v1 ${duelRate[e]}`)
}

// 4-team match model: teams fight in random pairs (outcome by the 1v1 odds), a team out after 3 lost fights; the
// last team standing wins
const pair: Record<string, number> = {}
for (const a of ELS) for (const b of ELS) if (a !== b) {
  let w = 0
  for (let n = 0; n < 300; n++) w += duel(a, b) === 0 ? 1 : 0
  pair[a + b] = w / 300
}
const matchWins: Record<string, number> = {}
for (const e of ELS) matchWins[e] = 0
for (let m = 0; m < 1000; m++) {
  const lost: Record<string, number> = {}
  for (const e of ELS) lost[e] = 0
  let alive = [...ELS]
  while (alive.length > 1) {
    const a = alive[Math.floor(rnd() * alive.length)]
    const rest = alive.filter((x) => x !== a)
    const b = rest[Math.floor(rnd() * rest.length)]
    const loser = rnd() < pair[a + b] ? b : a
    if (++lost[loser] >= 3) alive = alive.filter((x) => x !== loser)
  }
  matchWins[alive[0]]++
}
const matchRate: Record<string, number> = {}
for (const e of ELS) {
  matchRate[e] = matchWins[e] / 1000
  assert.ok(matchRate[e] >= 0.18 && matchRate[e] <= 0.32, `${e} 4-team ${matchRate[e]}`)
}
console.log('affinity ok', JSON.stringify({ duel1v1: duelRate, fourTeam: matchRate }))
