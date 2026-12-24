// The player's army between sieges: who is in it, how many fit, who fell, who comes back, who joins.
// Pure: every function returns a new roster and leaves the one it was given alone. A roster is plain JSON.
import { clamp } from '../../core/index.ts'
import type { Rng } from '../../core/index.ts'

export type TroopRole = 'vanguard' | 'ranged' | 'shieldbearer' | 'breacher'
export type TroopTier = 1 | 2 | 3

export const TROOP_ROLES: readonly TroopRole[] = ['vanguard', 'ranged', 'shieldbearer', 'breacher']
export const TROOP_TIERS: readonly TroopTier[] = [1, 2, 3]

export const TROOP_ROLE_NAMES: Readonly<Record<TroopRole, string>> = {
  vanguard: 'Vanguard',
  ranged: 'Ranged Elemental',
  shieldbearer: 'Shieldbearer',
  breacher: 'Breacher',
}

/** Every tuning number of the roster. */
export const ROSTER = {
  /** Soldiers that fit at barracks level 1, how many more fit per level, and the highest level. */
  capacity: { base: 12, perLevel: 6, maxLevel: 10 },
  /** A soldier's worth by tier; only used to share strength evenly between squads. */
  tierPower: { 1: 10, 2: 15, 3: 22 } as Readonly<Record<TroopTier, number>>,
  /** Most soldiers in one siege squad. */
  squadSize: 6,
  /** Seconds until one fallen soldier of a tier is replaced. */
  reinforceSeconds: { 1: 120, 2: 240, 3: 480 } as Readonly<Record<TroopTier, number>>,
  /** Recruits for a won siege: `base`, one more every `levelsPerExtra` base levels, `bonus` if enough came home. */
  reward: { base: 2, levelsPerExtra: 3, bonus: 1, bonusSurvivors: 0.8, maxLevel: 10, tier2: 0.05, tier3: 0.02 },
} as const

/** How many soldiers of each role and tier. */
export type TroopCounts = Record<TroopRole, Record<TroopTier, number>>

/** A few soldiers of one kind. */
export interface TroopStack {
  role: TroopRole
  tier: TroopTier
  count: number
}

/** What a siege did to the soldiers sent into it. */
export interface SiegeLosses {
  deployed: TroopCounts
  survivors: TroopCounts
  fallen: TroopCounts
}

export interface ArmyRoster {
  /** Most soldiers the army holds. */
  capacity: number
  /** Soldiers ready to fight. */
  troops: TroopCounts
  /** Fallen soldiers still to be replaced by reinforcements. */
  fallen: TroopCounts
  /** Seconds already waited for the next reinforcement. */
  reinforceProgress: number
  lastSiege: SiegeLosses | null
}

/** A whole number, 0 or more; anything unusable counts as 0. */
function whole(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}

function mapTroops(fn: (role: TroopRole, tier: TroopTier) => number): TroopCounts {
  const row = (role: TroopRole): Record<TroopTier, number> => ({ 1: fn(role, 1), 2: fn(role, 2), 3: fn(role, 3) })
  return {
    vanguard: row('vanguard'),
    ranged: row('ranged'),
    shieldbearer: row('shieldbearer'),
    breacher: row('breacher'),
  }
}

/** Counts from a list of stacks; no list gives an empty army. */
export function troopCounts(stacks: readonly TroopStack[] = []): TroopCounts {
  const out = mapTroops(() => 0)
  for (const s of stacks) out[s.role][s.tier] += whole(s.count)
  return out
}

/** Several counts added up, such as the losses of every squad in a siege. */
export function sumTroops(list: readonly TroopCounts[]): TroopCounts {
  return mapTroops((role, tier) => list.reduce((n, c) => n + c[role][tier], 0))
}

export function roleCount(troops: TroopCounts, role: TroopRole): number {
  return TROOP_TIERS.reduce((n, tier) => n + troops[role][tier], 0)
}

export function troopTotal(troops: TroopCounts): number {
  return TROOP_ROLES.reduce((n, role) => n + roleCount(troops, role), 0)
}

export function troopPower(troops: TroopCounts): number {
  return TROOP_ROLES.reduce(
    (n, role) => n + TROOP_TIERS.reduce((m, tier) => m + troops[role][tier] * ROSTER.tierPower[tier], 0),
    0,
  )
}

/** How many soldiers fit at a barracks level. */
export function capacityFor(barracksLevel: number): number {
  const { base, perLevel, maxLevel } = ROSTER.capacity
  return base + perLevel * (clamp(whole(barracksLevel), 1, maxLevel) - 1)
}

export function newRoster(capacity: number = capacityFor(1)): ArmyRoster {
  return {
    capacity: whole(capacity),
    troops: troopCounts(),
    fallen: troopCounts(),
    reinforceProgress: 0,
    lastSiege: null,
  }
}

/** A new capacity. A smaller one sends nobody away; the army just takes nobody in until there is room again. */
export function setCapacity(roster: ArmyRoster, capacity: number): ArmyRoster {
  return { ...roster, capacity: whole(capacity) }
}

export function freeCapacity(roster: ArmyRoster): number {
  return Math.max(0, roster.capacity - troopTotal(roster.troops))
}

/** Takes in as many of the stack as fit. */
export function addTroops(roster: ArmyRoster, stack: TroopStack): { roster: ArmyRoster; added: number } {
  const added = Math.min(whole(stack.count), freeCapacity(roster))
  if (added === 0) return { roster, added }
  return { roster: { ...roster, troops: sumTroops([roster.troops, troopCounts([{ ...stack, count: added }])]) }, added }
}

/**
 * Takes a siege's losses out of the army and puts them down for reinforcement. Nobody can be deployed who is not in
 * the army, and nobody can fall who was not deployed: higher numbers are cut down.
 */
export function recordSiege(roster: ArmyRoster, deployed: TroopCounts, fallen: TroopCounts): ArmyRoster {
  const sent = mapTroops((role, tier) => Math.min(whole(deployed[role][tier]), roster.troops[role][tier]))
  const lost = mapTroops((role, tier) => Math.min(whole(fallen[role][tier]), sent[role][tier]))
  const survivors = mapTroops((role, tier) => sent[role][tier] - lost[role][tier])
  return {
    ...roster,
    troops: mapTroops((role, tier) => roster.troops[role][tier] - lost[role][tier]),
    fallen: sumTroops([roster.fallen, lost]),
    lastSiege: { deployed: sent, survivors, fallen: lost },
  }
}

/** Who is replaced next: the lowest tier first, then the role with the most missing. */
function nextReinforcement(fallen: TroopCounts): TroopStack | null {
  for (const tier of TROOP_TIERS) {
    let best: TroopRole | null = null
    for (const role of TROOP_ROLES) {
      if (fallen[role][tier] > (best ? fallen[best][tier] : 0)) best = role
    }
    if (best) return { role: best, tier, count: 1 }
  }
  return null
}

/**
 * Lets time pass: fallen soldiers are replaced one after another, by the same role and tier, while there is room.
 * Time left over counts toward the next one; with nobody to replace or no room, no time is saved up.
 */
export function replenish(roster: ArmyRoster, seconds: number): { roster: ArmyRoster; returned: TroopCounts } {
  const troops = sumTroops([roster.troops])
  const fallen = sumTroops([roster.fallen])
  const returned = troopCounts()
  let time = roster.reinforceProgress + (Number.isFinite(seconds) ? Math.max(0, seconds) : 0)
  let room = freeCapacity(roster)
  let next = nextReinforcement(fallen)
  while (next && room > 0 && time >= ROSTER.reinforceSeconds[next.tier]) {
    const { role, tier } = next
    time -= ROSTER.reinforceSeconds[tier]
    fallen[role][tier]--
    troops[role][tier]++
    returned[role][tier]++
    room--
    next = nextReinforcement(fallen)
  }
  return { roster: { ...roster, troops, fallen, reinforceProgress: next && room > 0 ? time : 0 }, returned }
}

export interface SiegeOutcome {
  won: boolean
  /** Level of the base that was attacked, from 1. Higher ones give more recruits, and better ones. */
  baseLevel: number
}

/** The soldiers who offer to join after a siege; nobody after a lost one. `losses` is the siege's `lastSiege`. */
export function siegeRecruits(outcome: SiegeOutcome, losses: SiegeLosses | null, rng: Rng): TroopCounts {
  const out = troopCounts()
  if (!outcome.won) return out
  const R = ROSTER.reward
  const level = clamp(whole(outcome.baseLevel), 1, R.maxLevel)
  const sent = losses ? troopTotal(losses.deployed) : 0
  const cameHome = losses && sent > 0 ? troopTotal(losses.survivors) / sent : 0
  const count = R.base + Math.floor(level / R.levelsPerExtra) + (cameHome >= R.bonusSurvivors ? R.bonus : 0)
  for (let i = 0; i < count; i++) {
    const role = TROOP_ROLES[Math.floor(rng() * TROOP_ROLES.length)]
    const roll = rng()
    const tier3 = R.tier3 * level
    const tier: TroopTier = roll < tier3 ? 3 : roll < tier3 + R.tier2 * level ? 2 : 1
    out[role][tier]++
  }
  return out
}

/** Takes a siege's recruits in, the best first; those who do not fit are turned away. */
export function takeRecruits(
  roster: ArmyRoster,
  recruits: TroopCounts,
): { roster: ArmyRoster; joined: TroopCounts; turnedAway: TroopCounts } {
  let next = roster
  const joined = troopCounts()
  for (const tier of [...TROOP_TIERS].reverse()) {
    for (const role of TROOP_ROLES) {
      const r = addTroops(next, { role, tier, count: recruits[role][tier] })
      next = r.roster
      joined[role][tier] = r.added
    }
  }
  return { roster: next, joined, turnedAway: mapTroops((r, t) => whole(recruits[r][t]) - joined[r][t]) }
}

export interface SiegeSquad {
  /** Its place in the list, from 0. */
  id: number
  troops: TroopCounts
  size: number
  power: number
}

/**
 * Splits everyone who can fight into as few squads as hold them. Between any two squads the size, and the number of
 * each role, differ by at most one, and strength is evened out as far as swaps allow. The same roster always gives the
 * same squads.
 */
export function buildSiegeSquads(roster: ArmyRoster): SiegeSquad[] {
  const n = Math.ceil(troopTotal(roster.troops) / ROSTER.squadSize)
  const squads: SiegeSquad[] = Array.from({ length: n }, (_, id) => ({ id, troops: troopCounts(), size: 0, power: 0 }))
  const byPower = (a: SiegeSquad, b: SiegeSquad): number => a.power - b.power || a.id - b.id
  for (const role of TROOP_ROLES) {
    const tiers = [...TROOP_TIERS].reverse().flatMap((t) => Array.from({ length: roster.troops[role][t] }, () => t))
    // One soldier of the role per squad and round; a short last round goes to the smallest squads.
    for (let i = 0; i < tiers.length; i += n) {
      const round = tiers.slice(i, i + n)
      const takers = [...squads].sort((a, b) => a.size - b.size || byPower(a, b)).slice(0, round.length).sort(byPower)
      round.forEach((tier, k) => {
        const s = takers[k]
        s.troops[role][tier]++
        s.size++
        s.power += ROSTER.tierPower[tier]
      })
    }
  }
  while (evenOut(squads)) { /* one swap at a time, until none helps */ }
  return squads
}

/**
 * Swaps two soldiers of the same role but different tiers between two squads, if that brings the squads' strength
 * closer together. Sizes and roles stay as they are. False when no swap helps.
 */
function evenOut(squads: SiegeSquad[]): boolean {
  const order = [...squads].sort((a, b) => b.power - a.power || a.id - b.id)
  for (const strong of order) {
    for (const weak of [...order].reverse()) {
      const gap = strong.power - weak.power
      if (gap <= 0) break
      for (const role of TROOP_ROLES) {
        for (const high of TROOP_TIERS) {
          for (const low of TROOP_TIERS) {
            const moved = ROSTER.tierPower[high] - ROSTER.tierPower[low]
            if (moved <= 0 || moved >= gap || !strong.troops[role][high] || !weak.troops[role][low]) continue
            strong.troops[role][high]--
            strong.troops[role][low]++
            weak.troops[role][low]--
            weak.troops[role][high]++
            strong.power -= moved
            weak.power += moved
            return true
          }
        }
      }
    }
  }
  return false
}
