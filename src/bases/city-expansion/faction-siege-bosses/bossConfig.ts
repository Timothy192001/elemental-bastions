// The four Siege Champions as numbers: who they are, how tough, and what beating one pays. Pure.
import { clamp, type FactionId } from '../../core/index.ts'
import { SIEGE_REWARDS, type SiegeLoot } from '../../economy/rewards/index.ts'

export type BossDetail = 'low' | 'medium' | 'high'

export interface BossIdentity {
  name: string
  title: string
  /** Metres to the top of the helm, without crests. A soldier is 1.8. */
  height: number
  /** Metres a second at a walk, and radians a second. */
  speed: number
  turn: number
  /** Metres between two footfalls. */
  stride: number
  /** Metres from its middle that others are kept out of. */
  radius: number
  /** Multiplies the shared health. */
  tough: number
  /** Trim and glow of the health bar, the ground rings and its own lights (0xrrggbb). */
  glow: number
}

export const SIEGE_BOSSES: Readonly<Record<FactionId, BossIdentity>> = {
  tide: { name: 'Glacier Warden', title: 'Keeper of the Drowned Gate', height: 5.1, speed: 2.1, turn: 1.7, stride: 1.75, radius: 1.3, tough: 1.15, glow: 0x7fe0ff },
  stone: { name: 'Granite Juggernaut', title: 'The Hill That Walks', height: 4.7, speed: 1.8, turn: 1.3, stride: 1.25, radius: 1.7, tough: 1.2, glow: 0xa6e05a },
  flame: { name: 'Obsidian Warlord', title: 'Lord of the Black Forge', height: 5.0, speed: 2.4, turn: 2.0, stride: 1.7, radius: 1.35, tough: 1.15, glow: 0xff6a1e },
  gale: { name: 'Tempest Master', title: 'Voice of the High Storm', height: 5.0, speed: 2.9, turn: 2.6, stride: 1.85, radius: 1.15, tough: 1.05, glow: 0xbfe6ff },
}

/** Every tuning number the four share. Damage is on the siege's own scale: a soldier has about 100 health. */
export const BOSS = {
  /** Longest step; a longer one is cut up. */
  tick: 0.05,
  hp: 4400,
  /** What a level (1-10) adds. */
  perLevel: { hp: 0.083, damage: 0.06 },
  /** It strides in and roars, and cannot be hurt. */
  enter: 2.6,
  /** The second half of its health: it roars once, then winds up and rests less, and uses its third attack. */
  enrage: { at: 0.5, roar: 2, taken: 0.35, windup: 0.86, rest: 0.68 },
  /** Damage in quick succession breaks its stance: any blow it was winding up is lost, and it takes more for a while. */
  poise: { share: 0.13, holds: 2.2, drains: 0.1, broken: 3.4, taken: 1.4, again: 9 },
  /** How far it turns aside from its way for a foe, and how much more it does to soldiers and walls than to heroes. */
  notice: 13,
  against: { hero: 1, guard: 1.5, wall: 2.4 },
  /** It only begins a blow at what stands this nearly before it (radians). */
  facing: 0.4,
  /** Falling, lying there and crumbling away. */
  dying: 5.2,
} as const

export interface BossReward {
  faction: FactionId
  level: number
  /** Gold, essence, Skill Points and soldiers, as every siege payout has them. */
  loot: Readonly<SiegeLoot>
  /** Its slams never touched a hero: the loot is `REWARD.flawless` times as much. */
  flawless: boolean
  /** Seconds the fight took. */
  seconds: number
}

/** Beside the siege's own payout: this share of a full base's loot, with essence counted heavier. */
export const REWARD = { gold: 0.35, essence: 0.6, skillPoints: 1, soldiers: 1, flawless: 1.25 } as const

export function levelOf(level: number): number {
  return Number.isFinite(level) ? clamp(Math.floor(level), 1, SIEGE_REWARDS.maxLevel) : 1
}

export function bossHealth(faction: FactionId, level: number): number {
  return Math.round(BOSS.hp * SIEGE_BOSSES[faction].tough * (1 + BOSS.perLevel.hp * (levelOf(level) - 1)))
}

export function bossReward(faction: FactionId, level: number, flawless: boolean, seconds: number): BossReward {
  const l = levelOf(level)
  const k = SIEGE_REWARDS.loot.growth ** (l - 1) * (flawless ? REWARD.flawless : 1)
  return {
    faction, level: l, flawless, seconds,
    loot: {
      gold: Math.round(SIEGE_REWARDS.loot.gold * REWARD.gold * k),
      essence: Math.round(SIEGE_REWARDS.loot.essence * REWARD.essence * k),
      skillPoints: REWARD.skillPoints,
      soldiers: REWARD.soldiers,
    },
  }
}

/** Does this wave (counted from 1) end with a champion? The last one always does; in an endless defense every fifth. */
export function isBossWave(wave: number, waves: number | null): boolean {
  if (!Number.isInteger(wave) || wave < 1) return false
  return waves === null ? wave % 5 === 0 : wave === waves
}
