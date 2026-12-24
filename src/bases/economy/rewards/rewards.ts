// What a siege pays (EB 2.9): loot for the attacker who wins, a defense bonus for the defender who holds, and a
// small loss for whoever does not. Pure: it only says what is earned and lost; the wallet, the roster and hero
// mastery do the paying. Nothing taken from one side goes to the other. Tests in rewards.test.ts.

import { clamp, type Resources } from '../../core/index.ts'
import { STARTER_RESOURCES } from '../../factions/save/index.ts'

export type SiegeSide = 'attacker' | 'defender'

export interface SiegeResult {
  winner: SiegeSide
  /** Level of the base that was attacked, 1-10. */
  defenderLevel: number
  /** How much of that base was brought down, in percent: 0-100. */
  destructionPct: number
}

export interface SiegeLoot extends Resources {
  skillPoints: number
  /** Bonus soldiers who join, on top of what the barracks train. */
  soldiers: number
}

export interface SiegePayout {
  side: SiegeSide
  won: boolean
  /** All zero after a loss. */
  earned: Readonly<SiegeLoot>
  /** What the loss costs, as amounts of 0 or more; all zero after a win. Never more than the side owns. */
  penalty: Readonly<Resources>
}

/** Every tuning number of the siege payouts. */
export const SIEGE_REWARDS = {
  maxLevel: 10,
  /** Gold and essence for bringing down a whole level 1 base; each level is `growth` times the one before, the
   *  pace at which upgrade costs grow, so a siege stays worth the same share of an upgrade. */
  loot: { gold: 240, essence: 40, growth: 1.6 },
  /** At level 1, and what each level adds, before the destruction share. */
  skillPoints: { base: 1, perLevel: 1 / 3 },
  soldiers: { base: 2, perLevel: 1 / 3 },
  /** The share of the loot a win pays even at the worst destruction; the rest comes with doing better. */
  leastShare: 0.5,
  /** A defense bonus next to an attacker's loot from the same base. Holding the walls recruits nobody. */
  defense: 0.6,
  /** A loss takes at most this share of what is owned, and at most this share of the base's full loot. A side
   *  that fought well loses down to `leastShare` of that. */
  penalty: { ofOwned: 0.05, ofLoot: 0.1 },
  /** A loss never takes a side below this: what every player starts with. */
  safe: STARTER_RESOURCES,
} as const

const NO_LOOT: Readonly<SiegeLoot> = Object.freeze({ gold: 0, essence: 0, skillPoints: 0, soldiers: 0 })
const NO_PENALTY: Readonly<Resources> = Object.freeze({ gold: 0, essence: 0 })

/** Levels above the first, 0-9; a level that is not a number counts as 1. */
function levelsUp(level: number): number {
  return Number.isNaN(level) ? 0 : clamp(Math.floor(level), 1, SIEGE_REWARDS.maxLevel) - 1
}

/** Gold and essence for the whole of a base of this level. */
function fullLoot(level: number): Resources {
  const { gold, essence, growth } = SIEGE_REWARDS.loot
  const k = growth ** levelsUp(level)
  return { gold: gold * k, essence: essence * k }
}

/** From `leastShare` to 1, as `x` goes from 0 to 1. */
function share(x: number): number {
  return SIEGE_REWARDS.leastShare + (1 - SIEGE_REWARDS.leastShare) * x
}

/** 0-1 of the base brought down; a value that is not a number counts as none of it. */
function destroyed(siege: SiegeResult): number {
  return Number.isNaN(siege.destructionPct) ? 0 : clamp(siege.destructionPct, 0, 100) / 100
}

function earnings(side: SiegeSide, siege: SiegeResult): SiegeLoot {
  const { skillPoints, soldiers, defense } = SIEGE_REWARDS
  const up = levelsUp(siege.defenderLevel)
  const full = fullLoot(siege.defenderLevel)
  const attacking = side === 'attacker'
  const k = attacking ? share(destroyed(siege)) : defense * share(1 - destroyed(siege))
  const some = (n: { base: number; perLevel: number }): number => Math.max(1, Math.round((n.base + n.perLevel * up) * k))
  return {
    gold: Math.round(full.gold * k),
    essence: Math.round(full.essence * k),
    skillPoints: some(skillPoints),
    soldiers: attacking ? some(soldiers) : 0,
  }
}

function penaltyFor(side: SiegeSide, siege: SiegeResult, owned: Readonly<Resources>): Resources {
  const { penalty, safe } = SIEGE_REWARDS
  const full = fullLoot(siege.defenderLevel)
  // An attacker who broke much, or a defender who saved much, loses less.
  const k = share(side === 'attacker' ? 1 - destroyed(siege) : destroyed(siege))
  const take = (c: keyof Resources): number => {
    const has = Number.isFinite(owned[c]) ? owned[c] : 0
    const cost = Math.min(has * penalty.ofOwned, full[c] * penalty.ofLoot) * k
    return Math.floor(clamp(cost, 0, Math.max(0, has - safe[c])))
  }
  return { gold: take('gold'), essence: take('essence') }
}

/** What the siege means for one side. `owned` is what that side has when the siege ends. */
export function siegePayout(side: SiegeSide, siege: SiegeResult, owned: Readonly<Resources>): SiegePayout {
  const won = siege.winner === side
  return {
    side,
    won,
    earned: won ? earnings(side, siege) : NO_LOOT,
    penalty: won ? NO_PENALTY : penaltyFor(side, siege, owned),
  }
}

/** Both sides of one siege. */
export function settleSiege(
  siege: SiegeResult,
  owned: Readonly<Record<SiegeSide, Readonly<Resources>>>,
): Record<SiegeSide, SiegePayout> {
  return {
    attacker: siegePayout('attacker', siege, owned.attacker),
    defender: siegePayout('defender', siege, owned.defender),
  }
}
