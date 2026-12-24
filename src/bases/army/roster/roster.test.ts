import assert from 'node:assert/strict'
import { makeRng } from '../../core/index.ts'
import {
  ROSTER,
  TROOP_ROLES,
  TROOP_TIERS,
  addTroops,
  buildSiegeSquads,
  capacityFor,
  freeCapacity,
  newRoster,
  recordSiege,
  replenish,
  roleCount,
  setCapacity,
  siegeRecruits,
  sumTroops,
  takeRecruits,
  troopCounts,
  troopPower,
  troopTotal,
} from './index.ts'
import type { ArmyRoster, TroopStack } from './index.ts'

const army = (capacity: number, ...stacks: TroopStack[]): ArmyRoster =>
  stacks.reduce((r, s) => addTroops(r, s).roster, newRoster(capacity))

// Capacity.
assert.equal(capacityFor(1), 12)
assert.equal(capacityFor(2), 18)
assert.equal(capacityFor(0), 12)
assert.equal(capacityFor(99), capacityFor(ROSTER.capacity.maxLevel))
const fresh = newRoster()
assert.equal(freeCapacity(fresh), 12)
const ten = addTroops(fresh, { role: 'vanguard', tier: 1, count: 10 })
assert.equal(ten.added, 10)
assert.equal(troopTotal(fresh.troops), 0, 'the old roster is left alone')
const full = addTroops(ten.roster, { role: 'breacher', tier: 2, count: 5 })
assert.equal(full.added, 2, 'only as many as fit')
assert.equal(freeCapacity(full.roster), 0)
assert.equal(addTroops(full.roster, { role: 'ranged', tier: 1, count: 1 }).added, 0)
for (const count of [-3, NaN, Infinity, 0.9]) {
  assert.equal(addTroops(fresh, { role: 'ranged', tier: 1, count }).added, 0, `${count} adds nobody`)
}
const smaller = setCapacity(full.roster, 5)
assert.equal(troopTotal(smaller.troops), 12, 'a smaller capacity sends nobody away')
assert.equal(freeCapacity(smaller), 0)
assert.equal(addTroops(setCapacity(smaller, 13), { role: 'ranged', tier: 1, count: 4 }).added, 1)

// Casualties and survivors.
const before = army(20, { role: 'vanguard', tier: 1, count: 6 }, { role: 'ranged', tier: 2, count: 4 })
const deployed = troopCounts([{ role: 'vanguard', tier: 1, count: 5 }, { role: 'ranged', tier: 2, count: 4 }])
const lost = troopCounts([{ role: 'vanguard', tier: 1, count: 2 }, { role: 'ranged', tier: 2, count: 1 }])
const after = recordSiege(before, deployed, lost)
assert.equal(after.troops.vanguard[1], 4)
assert.equal(after.troops.ranged[2], 3)
assert.deepEqual(after.fallen, lost)
assert.equal(troopTotal(after.lastSiege!.survivors), 6)
assert.deepEqual(sumTroops([after.lastSiege!.survivors, after.lastSiege!.fallen]), deployed)
assert.equal(troopTotal(before.troops), 10, 'the old roster is left alone')
const twice = recordSiege(after, deployed, lost)
assert.equal(troopTotal(twice.fallen), 6, 'losses add up over sieges')
assert.equal(twice.lastSiege!.deployed.vanguard[1], 4, 'only who is there can be sent')
const tooMany = recordSiege(before, deployed, troopCounts([
  { role: 'vanguard', tier: 1, count: 99 },
  { role: 'breacher', tier: 3, count: 2 },
]))
assert.equal(tooMany.troops.vanguard[1], 1, 'whoever stayed at home is safe')
assert.equal(tooMany.fallen.breacher[3], 0, 'nobody falls who was not sent')

// Reinforcements: lowest tier first, one at a time, time carried over.
const T = ROSTER.reinforceSeconds
const early = replenish(after, T[1] - 1)
assert.equal(troopTotal(early.returned), 0)
assert.equal(replenish(early.roster, 1).returned.vanguard[1], 1, 'waiting adds up')
const some = replenish(after, T[1] * 2 + 5)
assert.equal(some.returned.vanguard[1], 2)
assert.equal(some.returned.ranged[2], 0)
assert.equal(some.roster.reinforceProgress, 5)
const all = replenish(after, 1e6)
assert.deepEqual(all.roster.troops, before.troops, 'everyone is replaced in the end')
assert.equal(troopTotal(all.roster.fallen), 0)
assert.equal(all.roster.reinforceProgress, 0, 'no time is saved up')
assert.equal(troopTotal(after.fallen), 3, 'the old roster is left alone')
const cramped = replenish(setCapacity(after, 8), 1e6)
assert.equal(troopTotal(cramped.roster.troops), 8, 'never past capacity')
assert.equal(troopTotal(cramped.roster.fallen), 2, 'the rest go on waiting')
assert.equal(cramped.roster.reinforceProgress, 0)
assert.equal(troopTotal(replenish(after, NaN).returned), 0)
let steps = after
for (let i = 0; i < 100; i++) steps = replenish(steps, 7).roster
assert.deepEqual(steps, replenish(after, 700).roster, 'many short waits are one long one')

// Recruits after a siege.
const won = (baseLevel: number) => ({ won: true, baseLevel })
assert.equal(troopTotal(siegeRecruits({ won: false, baseLevel: 10 }, after.lastSiege, makeRng(1))), 0)
assert.equal(troopTotal(siegeRecruits(won(1), after.lastSiege, makeRng(1))), 2)
assert.equal(troopTotal(siegeRecruits(won(9), after.lastSiege, makeRng(1))), 5)
const clean = recordSiege(before, deployed, troopCounts())
assert.equal(troopTotal(siegeRecruits(won(1), clean.lastSiege, makeRng(1))), 3, 'a bonus when most come home')
assert.equal(troopTotal(siegeRecruits(won(1), null, makeRng(1))), 2)
assert.deepEqual(siegeRecruits(won(5), null, makeRng(4)), siegeRecruits(won(5), null, makeRng(4)))
const seen = (level: number) => {
  const rng = makeRng(3)
  return sumTroops(Array.from({ length: 500 }, () => siegeRecruits(won(level), null, rng)))
}
const share = (level: number) => {
  const c = seen(level)
  return TROOP_ROLES.reduce((n, r) => n + c[r][2] + c[r][3], 0) / troopTotal(c)
}
assert.ok(share(10) > share(1) + 0.3, 'harder bases give better soldiers')
for (const role of TROOP_ROLES) assert.ok(roleCount(seen(1), role) > 0, `${role} can join`)
const offer = troopCounts([{ role: 'vanguard', tier: 1, count: 2 }, { role: 'breacher', tier: 3, count: 1 }])
const taken = takeRecruits(setCapacity(before, 11), offer)
assert.equal(taken.joined.breacher[3], 1, 'the best join first')
assert.equal(troopTotal(taken.roster.troops), 11)
assert.equal(taken.turnedAway.vanguard[1], 2)

// Squads.
assert.deepEqual(buildSiegeSquads(newRoster()), [])
assert.equal(buildSiegeSquads(army(9, { role: 'ranged', tier: 1, count: 1 })).length, 1)
const spread = (v: number[]): number => Math.max(...v) - Math.min(...v)
const rng = makeRng(11)
for (let i = 0; i < 400; i++) {
  const stacks = TROOP_ROLES.flatMap((role) =>
    TROOP_TIERS.map((tier) => ({ role, tier, count: Math.floor(rng() * 7) })),
  )
  const r = army(66, ...stacks)
  const total = troopTotal(r.troops)
  if (total === 0) continue
  const squads = buildSiegeSquads(r)
  assert.equal(squads.length, Math.ceil(total / ROSTER.squadSize))
  assert.deepEqual(sumTroops(squads.map((s) => s.troops)), r.troops, 'everyone is in exactly one squad')
  assert.ok(squads.every((s) => s.size <= ROSTER.squadSize && s.size === troopTotal(s.troops)))
  assert.ok(squads.every((s) => s.power === troopPower(s.troops)))
  assert.ok(spread(squads.map((s) => s.size)) <= 1, 'even sizes')
  for (const role of TROOP_ROLES) assert.ok(spread(squads.map((s) => roleCount(s.troops, role))) <= 1, `even ${role}`)
  assert.ok(spread(squads.map((s) => s.power)) <= ROSTER.tierPower[3], 'no squad is ahead by more than one top soldier')
  assert.deepEqual(buildSiegeSquads(r), squads)
}

console.log('bases army roster: ok')
