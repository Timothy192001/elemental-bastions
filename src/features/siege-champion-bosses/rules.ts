// The champions who lead the waves between the first and the last (pure: no page, no Three): which wave has one, who it is,
// how tough, what it strikes with and what its fall pays. The last wave has a greater one already (`combat-siege`).
import { BOSS_ATTACKS, type BossAttack, type ZonePlan } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'

export type Rank = 1 | 2 | 3

export interface RankDef {
  /** against the greatest champion's body (about 5 m): a soldier is 1.8 m */
  scale: number
  hp: number
  /** Coins for its fall */
  bounty: number
  /** how many of its faction's three attacks it knows; the third only comes once it is enraged */
  attacks: 1 | 2 | 3
  /** blades of its wave that stay at home for it: a raid is not to become harder than it was, only different */
  instead: number
}

/** Every number. */
export const CHAMPIONS = {
  ranks: {
    1: { scale: 0.6, hp: 1200, bounty: 5, attacks: 1, instead: 5 },
    2: { scale: 0.66, hp: 1600, bounty: 10, attacks: 2, instead: 7 },
    3: { scale: 0.72, hp: 2100, bounty: 15, attacks: 3, instead: 9 },
  } satisfies Record<Rank, RankDef>,
  /** Coins of one day together: two raids' worth */
  day: 60,
  /** s into its wave until it comes out of the haze, behind the first ranks (they keep it company) */
  joins: 3,
  /** where it comes from, how far to the side of the rams' road it walks, and how near the gate it goes (z) */
  from: RAID.from - 2,
  side: 5,
  stop: RAID.gate + 2.2,
  /** its blows against those of the greatest: all of them, and then those on the gate and on the hero */
  damage: 0.7,
  gate: 0.2,
  hero: 0.7,
  /** each one felled is mourned: this many blades fewer dare to come in the last wave */
  cowed: 2,
  /** its number among the raiders: far from any the raid gives out, and not the last champion's */
  id: 800000,
} as const

/** Weakest first. */
export const NAMES: Readonly<Record<FactionId, readonly [string, string, string]>> = {
  flame: ['Ember Reaver', 'Slag Marauder', 'Pyre Tyrant'],
  tide: ['Frost Harrower', 'Brine Breaker', 'Floe Sovereign'],
  stone: ['Shale Bruiser', 'Basalt Crusher', 'Quarry Colossus'],
  gale: ['Squall Duelist', 'Cyclone Lancer', 'Thunder Regent'],
}

/** Who leads this wave (from 1); null: nobody of this feature. */
export function rankOf(wave: number, waves: number = RAID.waves): Rank | null {
  if (!Number.isInteger(wave) || wave < 2 || wave >= waves) return null
  return Math.min(3, wave - 1) as Rank
}

/** Takes up to `n` blades out of those still on their way, from the back, and leaves a rank of them. Returns how many. */
export function thin(owed: string[], n: number): number {
  let gone = 0
  for (let i = owed.length - 1; i >= 0 && gone < n && owed.length > RAID.rank; i--) if (owed[i] === 'blade') gone += owed.splice(i, 1).length
  return gone
}

/** Ground as much smaller as the one who strikes it. Angles and delays stay. */
function shrink(z: ZonePlan, k: number): ZonePlan {
  return {
    ...z, outer: z.outer * k, ahead: (z.ahead ?? 0) * k, side: (z.side ?? 0) * k, inner: (z.inner ?? 0) * k,
    // (a lane's is half its width, a cone's half its angle)
    half: z.shape === 'lane' ? (z.half ?? 0) * k : z.half,
  }
}

/** What it strikes with: its faction's own attacks, in the size of its body. */
export function attacksOf(faction: FactionId, rank: Rank): BossAttack[] {
  const { scale, attacks } = CHAMPIONS.ranks[rank]
  return BOSS_ATTACKS[faction].slice(0, attacks).map((a) => ({
    ...a, damage: a.damage * CHAMPIONS.damage, knock: a.knock * CHAMPIONS.damage,
    reach: [a.reach[0] * scale, a.reach[1] * scale] as const, zones: a.zones.map((z) => shrink(z, scale)),
  }))
}

/** What a fall pays, when this much has been paid today. */
export function bountyOf(rank: Rank, today: number): number {
  return Math.max(0, Math.min(CHAMPIONS.ranks[rank].bounty, CHAMPIONS.day - Math.max(0, today)))
}

export const bountyLine = (coins: number): string => (coins > 0 ? `+${coins} Coins` : 'Daily bounty reached')

/** The light bar behind the health: where it was a moment ago. */
export function trail(late: number, now: number, dt: number): number {
  return late <= now ? now : Math.max(now, late - dt * Math.max(0.12, (late - now) * 1.6))
}
