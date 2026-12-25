// What a fight brings home besides gold and essence, and what it is good for: stone, which builds barracks wings, and
// beds, which a won siege adds at once. Pure: every number of this feature is here.
import { troopTotal } from '../../bases/army/roster/index.ts'
import type { ArenaModeId } from '../../bases/arena-gate/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { siegePayout, type SiegeSide } from '../../bases/economy/rewards/index.ts'
import type { BaseFight, FightEnd } from '../../bases/integration/stage2/index.ts'
import { HOUSING, baseLevel, type Profile } from '../../bases/integration/stage2/profile.ts'
import { bonusesOf, earn, openRanks, rosterOf } from '../../bases/integration/stage2/rules.ts'
import { award, freshness, heatNow } from '../../bases/progression/mastery/index.ts'
import type { Difficulty } from '../../game/bot-skill.ts'

export const STONE = {
  /** an arena win on Easy, and what team size and difficulty make of it; training pays none */
  arena: 12,
  size: { '1v1': 1, '2v2': 1.5, '3v3': 2, training: 0 } as Readonly<Record<ArenaModeId, number>>,
  difficulty: { recruit: 1, samurai: 1.25, shogun: 1.5, master: 2 } as Readonly<Record<Difficulty, number>>,
  /** a level 1 base brought down whole; each level is `growth` times the one before */
  siege: 30,
  growth: 1.35,
  /** a win pays at least this share, the rest by how well it went; holding a base pays `defense` of attacking one */
  least: 0.5,
  defense: 0.6,
  /** a fight lost, but fought to its end */
  loss: 0.25,
  /** the first wing's price, and what each further one is times the one before */
  wing: 60,
  wingGrowth: 2,
} as const

const share = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export interface Extra { stone: number; beds: number }
const NOTHING: Readonly<Extra> = Object.freeze({ stone: 0, beds: 0 })

function siegeStone(side: SiegeSide, level: number, won: boolean, destroyed: number): number {
  const full = STONE.siege * STONE.growth ** (Math.min(10, Math.max(1, Math.floor(level) || 1)) - 1) * (side === 'attacker' ? 1 : STONE.defense)
  const well = side === 'attacker' ? share(destroyed) : 1 - share(destroyed)
  return full * (won ? STONE.least + (1 - STONE.least) * well : STONE.loss * well)
}

/** What a fight from the base brings on top of its own pay. `before`: the profile as the fight ended, for the same fight
 *  over and over pays less and less, as its gold does. One that was left brings nothing. */
export function extraFor(what: BaseFight, end: Pick<FightEnd, 'outcome' | 'destroyed'>, before: Profile, now: number): Extra {
  if (end.outcome === 'left') return NOTHING
  const won = end.outcome === 'win'
  if (what.kind === 'siege') return { stone: Math.round(siegeStone(what.side, what.level, won, end.destroyed)), beds: won ? 1 : 0 }
  const { mode, difficulty } = what.config
  const fresh = freshness(heatNow(before.mastery.heat.duel, now))
  return { stone: Math.round(STONE.arena * STONE.size[mode] * STONE.difficulty[difficulty] * (won ? 1 : STONE.loss) * fresh), beds: 0 }
}

/** The profile with it, as far as there is room. */
export function bring(p: Profile, x: Readonly<Extra>): Profile {
  const stone = Math.min(HOUSING.mostStone, p.stone + x.stone)
  const beds = Math.min(HOUSING.mostBeds, p.housing.beds + x.beds)
  return stone === p.stone && beds === p.housing.beds ? p : { ...p, stone, housing: { ...p.housing, beds } }
}

export interface RaidEnd {
  held: boolean
  /** waves beaten, 0-1 of all */
  waves: number
  /** what is left of the gate, 0-1 */
  gate: number
}

/** The raid on the walkable city (its War Gate's Defend). It pays as a base siege that was held does; one that was lost
 *  takes nothing and leaves some rubble to build with. */
export function payRaid(p: Profile, f: FactionId, r: RaidEnd, now: number): Profile {
  const level = baseLevel(p)
  const { mastery, gain } = award(p.mastery, { kind: 'siege', side: 'defense', tier: level, won: r.held }, now)
  const { earned } = siegePayout('defender', { winner: r.held ? 'defender' : 'attacker', defenderLevel: level, destructionPct: (1 - share(r.gate)) * 100 }, p.wallet)
  const k = gain.freshness * (1 + bonusesOf(p, f).income)
  const paid = earn({ ...p, mastery }, { gold: Math.round(earned.gold * k), essence: Math.round(earned.essence * k) }, 'City held').profile
  const stone = siegeStone('defender', level, r.held, r.held ? 1 - share(r.gate) : 1 - share(r.waves)) * gain.freshness
  return bring(paid, { stone: Math.round(stone), beds: r.held ? 1 : 0 })
}

// ---- barracks wings ---------------------------------------------------------------------------------------------------

/** The next wing's price in stone; null once all stand. */
export const wingCost = ({ housing }: Pick<Profile, 'housing'>): number | null =>
  housing.wings >= HOUSING.mostWings ? null : STONE.wing * STONE.wingGrowth ** housing.wings

/** A wing built and paid for; the very same profile if it cannot be. */
export function buildWing(p: Profile): Profile {
  const cost = wingCost(p)
  if (cost === null || p.stone < cost) return p
  return { ...p, stone: p.stone - cost, housing: { ...p.housing, wings: p.housing.wings + 1 } }
}

// ---- what there is, and what changed ----------------------------------------------------------------------------------

export const HOLDINGS = ['gold', 'essence', 'stone', 'army', 'cap', 'level'] as const
/** `army`: soldiers ready; `cap`: how many there is room for; `level`: the hero's. */
export type Holdings = Record<(typeof HOLDINGS)[number], number>

export const holdings = (p: Profile, f: FactionId): Holdings => ({
  gold: p.wallet.gold, essence: p.wallet.essence, stone: p.stone,
  army: troopTotal(rosterOf(p, f).troops), cap: openRanks(p, f).capacity, level: p.mastery.level,
})

export const change = (from: Holdings, to: Holdings): Holdings =>
  Object.fromEntries(HOLDINGS.map((k) => [k, to[k] - from[k]])) as Holdings

const signed = (n: number): string => `${n < 0 ? '\u2212' : '+'}${Math.abs(n).toLocaleString('en-US')}`

/** One short piece for each thing that changed. */
export function changeWords(d: Holdings): string[] {
  const people = Math.abs(d.army) === 1 ? 'soldier' : 'soldiers'
  const named: [number, string][] = [[d.gold, 'gold'], [d.essence, 'essence'], [d.stone, 'stone'], [d.army, people], [d.cap, 'army cap']]
  const words = named.filter(([n]) => n !== 0).map(([n, name]) => `${signed(n)} ${name}`)
  if (d.level > 0) words.push(`Hero level ${signed(d.level)}`)
  return words
}
/** What this feature adds to the line the base puts on the end screen, which names all the rest. */
export const extraWords = (d: Holdings): string[] => changeWords({ ...d, gold: 0, essence: 0, army: 0, level: 0 })
