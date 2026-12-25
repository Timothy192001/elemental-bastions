// The one-player campaign's ranks (pure: no DOM, no storage). Duels and sieges won, and over whom, make the rank; the rank
// is the least the base has: its Citadel (the base's tier), its Training Ground (the army cap), and how many stars the
// campaign map asks for before a Grand Citadel can be besieged. What was bought beyond that is never touched.
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import { getBuildingStats, type BuildingLevels } from '../../bases/economy/upgrades/index.ts'

/** 'duel': 1v1, 2v2 and 3v3 alike. */
export type WinKind = 'duel' | 'attack' | 'defend'
export const WIN_KINDS: readonly WinKind[] = ['duel', 'attack', 'defend']

export interface Win {
  kind: WinKind
  /** Who was beaten; null where a fight has no one faction on the other side. */
  over: FactionId | null
}

export interface Rank {
  name: string
  /** What it takes: wins of any kind, how many of them sieges, and how many different factions beaten. */
  wins: number
  sieges: number
  rivals: number
  /** What it gives, at least: levels of the base's own two buildings. */
  citadel: number
  training: number
  /** Stars asked for before a Grand Citadel opens (its keep has to be taken as well). */
  stars: number
}

/** The first is where everybody begins; its `stars` are the campaign map's own. */
export const RANKS: readonly Rank[] = [
  { name: 'Watchpost', wins: 0, sieges: 0, rivals: 0, citadel: 1, training: 1, stars: 10 },
  { name: 'Palisade', wins: 3, sieges: 1, rivals: 1, citadel: 2, training: 2, stars: 8 },
  { name: 'Stronghold', wins: 7, sieges: 2, rivals: 2, citadel: 4, training: 3, stars: 6 },
  { name: 'Fortress', wins: 13, sieges: 4, rivals: 3, citadel: 6, training: 4, stars: 3 },
  { name: 'High Citadel', wins: 20, sieges: 6, rivals: 4, citadel: 8, training: 5, stars: 0 },
]

export interface Progress {
  wins: Readonly<Record<WinKind, number>>
  /** Wins over each faction. */
  beaten: Readonly<Record<FactionId, number>>
  /** The highest rank reached, 1 to 5. It never falls, also if the ranks should ask for more one day. */
  rank: number
}

const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1e6, Math.max(0, Math.floor(v))) : 0)
const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Whatever was stored, made safe. */
export function normalizeProgress(value: unknown): Progress {
  const v = record(value)
  const read = <K extends string>(keys: readonly K[], from: unknown): Record<K, number> =>
    Object.fromEntries(keys.map((k) => [k, count(record(from)[k])])) as Record<K, number>
  const p = { wins: read(WIN_KINDS, v.wins), beaten: read(FACTION_IDS, v.beaten), rank: Math.min(RANKS.length, Math.max(1, count(v.rank))) }
  return { ...p, rank: Math.max(p.rank, reached(p)) }
}

export const newProgress = (): Progress => normalizeProgress(null)

export const winsOf = ({ wins }: Pick<Progress, 'wins'>): number => WIN_KINDS.reduce((n, k) => n + wins[k], 0)
export const siegesOf = ({ wins }: Pick<Progress, 'wins'>): number => wins.attack + wins.defend
const unbeaten = ({ beaten }: Pick<Progress, 'beaten'>): FactionId[] => FACTION_IDS.filter((f) => !beaten[f])
const rivalsOf = (p: Pick<Progress, 'beaten'>): number => FACTION_IDS.length - unbeaten(p).length

/** The rank these wins are worth, 1 to 5: each one needs all before it. */
export function reached(p: Pick<Progress, 'wins' | 'beaten'>): number {
  const short = RANKS.findIndex((r) => winsOf(p) < r.wins || siegesOf(p) < r.sieges || rivalsOf(p) < r.rivals)
  return short < 0 ? RANKS.length : short
}

export function addWin(p: Progress, w: Win): Progress {
  const next = {
    wins: { ...p.wins, [w.kind]: p.wins[w.kind] + 1 },
    beaten: w.over ? { ...p.beaten, [w.over]: p.beaten[w.over] + 1 } : p.beaten,
  }
  return { ...next, rank: Math.max(p.rank, reached(next)) }
}

export const rankOf = (p: Progress): Rank => RANKS[p.rank - 1]

/** The levels a base of this rank has at least. The very same object when it has them already. */
export function raise<L extends Readonly<BuildingLevels>>(levels: L, rank: Rank): L {
  if (levels['citadel-vault'] >= rank.citadel && levels['training-ground'] >= rank.training) return levels
  return {
    ...levels,
    'citadel-vault': Math.max(levels['citadel-vault'], rank.citadel),
    'training-ground': Math.max(levels['training-ground'], rank.training),
  }
}

/** The base's tier as its yard shows it: the Citadel at 1, 4 and 8. */
export const tierOf = (levels: Readonly<BuildingLevels>): number => (levels['citadel-vault'] >= 8 ? 3 : levels['citadel-vault'] >= 4 ? 2 : 1)
export const armyCapOf = (levels: Readonly<BuildingLevels>): number => getBuildingStats('training-ground', levels['training-ground']).troopCapacity

// ---- words

const many = (n: number, one: string): string => `${n} more ${one}${n === 1 ? '' : 's'}`

/** What is missing for the next rank; empty at the last one. */
export function missing(p: Progress): string {
  const next = RANKS[p.rank]
  if (!next) return ''
  const wins = Math.max(0, next.wins - winsOf(p))
  const sieges = Math.max(0, next.sieges - siegesOf(p))
  const rivals = Math.max(0, next.rivals - rivalsOf(p))
  const left = unbeaten(p).map((f) => FACTION_NAMES[f])
  return [
    wins ? many(wins, 'win') : '',
    sieges ? many(sieges, 'siege') : '',
    rivals ? `beat ${rivals === left.length ? left.join(', ') : `${rivals} of ${left.join(', ')}`}` : '',
  ].filter(Boolean).join(' · ')
}

/** One line for the campaign map. */
export function standing(p: Progress, levels: Readonly<BuildingLevels>): { rank: string; next: string } {
  const next = RANKS[p.rank]
  return {
    rank: `Rank ${p.rank} of ${RANKS.length}, ${rankOf(p).name}: base tier ${tierOf(levels)}, army cap ${armyCapOf(levels)}`,
    next: next ? `Next, ${next.name}: ${missing(p)}` : 'Every rank is reached',
  }
}

/** What a new rank has opened, one short piece each: only what really is new for this base. */
export function opened(was: Readonly<BuildingLevels>, now: Readonly<BuildingLevels>, from: Rank, to: Rank): string[] {
  const out: string[] = []
  if (tierOf(now) > tierOf(was)) out.push(`Base tier ${tierOf(now)}`)
  else if (now['citadel-vault'] > was['citadel-vault']) out.push(`Citadel Vault level ${now['citadel-vault']}`)
  if (armyCapOf(now) > armyCapOf(was)) out.push(`Army cap ${armyCapOf(now)}`)
  if (to.stars < from.stars) out.push(to.stars ? `Grand Citadels open at ${to.stars} stars` : 'Grand Citadels open once their keep falls')
  return out
}
