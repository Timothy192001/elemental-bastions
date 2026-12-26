// The champion of a War Gate siege's third wave (pure: no page, no Three): when it comes, who it is, how tough, how hard it
// strikes. Its attacks, the marked ground and its rage are the siege bosses' own (`faction-siege-bosses`), in its own size.
import { BOSS_ATTACKS, SiegeBossFight, type BossAttack, type BossSetup, type ZonePlan } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { SIEGE_BOSSES, levelOf } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import type { FactionId } from '../../bases/core/index.ts'

export interface ChampionDef {
  name: string
  /** its body against the great champions' (about 5 m; a soldier is 1.8 m), and the ground it hits against theirs */
  scale: number
  ground: number
  hp: number
  /** its blows against theirs, and how much longer it shows them first */
  damage: number
  windup: number
}

/** Tide wears one down, Stone is a wall that hits hardest and slowest, Flame presses, Gale is light and quick. */
export const CHAMPIONS: Readonly<Record<FactionId, ChampionDef>> = {
  tide: { name: 'Tide Warden', scale: 0.66, ground: 0.78, hp: 1900, damage: 0.9, windup: 1.1 },
  stone: { name: 'Stone Colossus', scale: 0.76, ground: 0.84, hp: 2200, damage: 1.1, windup: 1.2 },
  flame: { name: 'Flame Warlord', scale: 0.68, ground: 0.78, hp: 1800, damage: 1, windup: 1.1 },
  gale: { name: 'Gale Tempest', scale: 0.62, ground: 0.74, hp: 1550, damage: 0.85, windup: 1.15 },
}

/** Every number they share. */
export const SIEGE_CHAMPION = {
  /** the wave it comes with */
  wave: 3,
  /** A siege counts no waves of its own. The second begins this many seconds into the fight, the third so many; or as soon as
   *  this share of the attackers has fallen; and a breach is the third in any case, so no siege goes by without one. */
  waves: { second: 35, third: 70, losses: [0.15, 0.34] },
  perLevel: 0.06,
  /** m it drops from as it comes, so that everybody sees it land */
  drop: 9,
  /** what its blows are worth on soldiers and on stone (heroes have the siege's own measure: `HERO` in stage3.ts) */
  guard: 0.13,
  wall: 0.02,
  /** of a squad in its marked ground at most this many are struck at once, and none of them thrown far: the champion is the
   *  hero's to fight, and a siege it is left alone in must not be lost by that alone (lab/balance.ts) */
  most: 2,
  knock: 0.2,
  /** soldiers beside it strike back: how many at most, how near, how often (s) and for how much each */
  nibble: { men: 6, reach: 3.2, every: 0.5, damage: 3 },
  /** s between two looks at who is there, and at where to go */
  look: 0.1,
  plan: 0.5,
  /** m from it within which anybody counts (more than its longest lane) */
  minds: 20,
} as const

/** Which wave a siege is in, from 1. `seconds` of fighting at the outer wall, `lost` the attackers' losses (0..1). */
export function waveOf(seconds: number, lost: number, breached: boolean): 1 | 2 | 3 {
  const { second, third, losses } = SIEGE_CHAMPION.waves
  if (breached || seconds >= third || lost >= losses[1]) return 3
  return seconds >= second || lost >= losses[0] ? 2 : 1
}

function sized(z: ZonePlan, k: number): ZonePlan {
  return {
    ...z, outer: z.outer * k, ahead: (z.ahead ?? 0) * k, side: (z.side ?? 0) * k, inner: (z.inner ?? 0) * k,
    // (a lane's is half its width, a cone's half its angle)
    half: z.shape === 'lane' ? (z.half ?? 0) * k : z.half,
  }
}

/** Two heavy strikes from the start and a third once it is enraged, each told on the ground it will hit. */
export function strikesOf(faction: FactionId): BossAttack[] {
  const { ground: k, damage, windup } = CHAMPIONS[faction]
  return BOSS_ATTACKS[faction].map((a) => ({
    ...a, damage: a.damage * damage, windup: a.windup * windup, reach: [a.reach[0] * k, a.reach[1] * k] as const, zones: a.zones.map((z) => sized(z, k)),
  }))
}

export const healthOf = (faction: FactionId, level: number): number => Math.round(CHAMPIONS[faction].hp * (1 + SIEGE_CHAMPION.perLevel * (levelOf(level) - 1)))
export const radiusOf = (faction: FactionId): number => SIEGE_BOSSES[faction].radius * CHAMPIONS[faction].scale

export class ChampionFight extends SiegeBossFight {
  override readonly attacks: readonly BossAttack[]
  override readonly maxHp: number

  constructor(setup: BossSetup) {
    super(setup)
    this.attacks = strikesOf(setup.faction)
    this.hp = this.maxHp = healthOf(setup.faction, this.level)
    this.y = SIEGE_CHAMPION.drop
  }

  override get radius(): number {
    return radiusOf(this.faction)
  }
}
