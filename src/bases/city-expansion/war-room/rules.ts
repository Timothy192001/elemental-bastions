// What the War Table says: army power, defense readiness, how the factions compare, which trophies are won. Pure; it
// only reads the rules other modules already have (roster, war gate, stats, rating) and adds one score of its own.
import { FACTION_NAMES, clamp, type FactionId, type StatId } from '../../core/index.ts'
import { FACTION_STATS, STAT_IDS } from '../../factions/stats/index.ts'
import { TROOP_ROLES, roleCount, troopCounts, troopPower, troopTotal, type TroopCounts, type TroopRole } from '../../army/roster/index.ts'
import { LEAGUES, leagueFor, nextLeague, normalizeRating, type League } from '../../matchmaking/rating/index.ts'
import { defenseReadiness, type DefenseStatus, type Readiness } from '../../war-gate/index.ts'

/** A whole number, never below zero; anything that is not a number is zero. */
const count = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0)
/** Held between 0 and 1; anything that is not a number is zero. */
const share = (n: number): number => (Number.isFinite(n) ? clamp(n, 0, 1) : 0)

export interface WarRoomStatus {
  /** Soldiers ready to fight, and how many the army holds when full. */
  troops: TroopCounts
  capacity: number
  defense: DefenseStatus
  /** The rating on the trophy ladder. */
  trophies: number
}

/** A new player's: nobody trained, walls whole, one turret. */
export function newStatus(): WarRoomStatus {
  return { troops: troopCounts(), capacity: 12, defense: { walls: 1, turretsReady: 1, turretsTotal: 1 }, trophies: 0 }
}

export interface ArmyReport {
  power: number
  soldiers: number
  capacity: number
  /** 0-1 of the army's places filled. */
  filled: number
  roles: readonly { role: TroopRole; count: number }[]
}

export function armyReport(s: WarRoomStatus): ArmyReport {
  const soldiers = troopTotal(s.troops)
  const capacity = Math.max(count(s.capacity), soldiers)
  return {
    power: Math.round(troopPower(s.troops)), soldiers, capacity, filled: capacity ? soldiers / capacity : 0,
    roles: TROOP_ROLES.map((role) => ({ role, count: roleCount(s.troops, role) })),
  }
}

/** How much each part of the defense counts towards the whole. */
export const DEFENSE_WEIGHT = { walls: 0.45, turrets: 0.3, garrison: 0.25 } as const

export interface DefenseReport {
  /** 0-100. */
  score: number
  /** The War Gate's own word on it, so the two never disagree. */
  ready: Readiness
  walls: number
  turrets: number
  garrison: number
  turretsReady: number
  turretsTotal: number
  /** The one thing that would help most; null when nothing is missing. */
  advice: string | null
}

export function defenseReport(s: WarRoomStatus): DefenseReport {
  const turretsTotal = count(s.defense.turretsTotal)
  const turretsReady = Math.min(turretsTotal, count(s.defense.turretsReady))
  const walls = share(s.defense.walls)
  const turrets = turretsTotal ? turretsReady / turretsTotal : 0
  const garrison = armyReport(s).filled
  const w = DEFENSE_WEIGHT
  const missing: [number, string][] = [
    [(1 - walls) * w.walls, 'Repair the walls first.'],
    [(1 - turrets) * w.turrets, turretsTotal ? 'Repair the turrets first.' : 'Build turrets first.'],
    [(1 - garrison) * w.garrison, 'Train more soldiers first.'],
  ]
  missing.sort((a, b) => b[0] - a[0])
  return {
    score: Math.round((walls * w.walls + turrets * w.turrets + garrison * w.garrison) * 100),
    ready: defenseReadiness({ walls, turretsReady, turretsTotal }),
    walls, turrets, garrison, turretsReady, turretsTotal,
    advice: missing[0][0] > 0.004 ? missing[0][1] : null,
  }
}

export interface Matchup {
  /** The bar `mine` leads by most, and the one it trails by most. */
  lead: { stat: StatId; by: number } | null
  trail: { stat: StatId; by: number } | null
}

export function matchup(mine: FactionId, theirs: FactionId): Matchup {
  let lead: Matchup['lead'] = null, trail: Matchup['trail'] = null
  for (const stat of STAT_IDS) {
    const by = FACTION_STATS[mine][stat] - FACTION_STATS[theirs][stat]
    if (by > (lead?.by ?? 0)) lead = { stat, by }
    if (-by > (trail?.by ?? 0)) trail = { stat, by: -by }
  }
  return { lead, trail }
}

export const STAT_NAMES: Readonly<Record<StatId, string>> = {
  power: 'Power', defense: 'Defense', agility: 'Agility', health: 'Health', recovery: 'Recovery', endurance: 'Endurance',
}

/** "Your best edge on Gale is Defense, 50 points ahead. Watch their Agility, 50 ahead of yours." */
export function matchupText(mine: FactionId, theirs: FactionId): string {
  if (mine === theirs) return `The same bars as yours: against ${FACTION_NAMES[theirs]}, army and walls decide.`
  const { lead, trail } = matchup(mine, theirs)
  const a = lead ? `Your best edge on ${FACTION_NAMES[theirs]} is ${STAT_NAMES[lead.stat]}, ${lead.by} points ahead.` : ''
  const b = trail ? `Watch their ${STAT_NAMES[trail.stat]}, ${trail.by} ahead of yours.` : ''
  return `${a} ${b}`.trim()
}

export interface TrophyPlace {
  league: Readonly<League>
  earned: boolean
  current: boolean
}

export interface TrophyReport {
  trophies: number
  league: Readonly<League>
  places: readonly TrophyPlace[]
  next: Readonly<League> | null
  /** Trophies still to win, and how far along the way from this league to the next (0-1). */
  toNext: number
  progress: number
}

export function trophyReport(rating: number): TrophyReport {
  const trophies = normalizeRating(rating)
  const league = leagueFor(trophies)
  const next = nextLeague(trophies)
  return {
    trophies, league, next,
    places: LEAGUES.map((l) => ({ league: l, earned: trophies >= l.min, current: l.id === league.id })),
    toNext: next ? next.min - trophies : 0,
    progress: next ? clamp((trophies - league.min) / (next.min - league.min), 0, 1) : 1,
  }
}
