// The mastery trees (pure): four factions, three branches each, four skills up a branch; what a victory pays, what may be
// unlocked, and what the unlocked skills add up to. Tests in hero-skill-tree.test.ts.
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'

export const BRANCHES = ['offense', 'bastion', 'mobility'] as const
export type Branch = (typeof BRANCHES)[number]
export const BRANCH_NAMES: Readonly<Record<Branch, string>> = { offense: 'Offense', bastion: 'Bastion', mobility: 'Mobility' }

/** Victory points each step up a branch costs. */
export const COSTS = [1, 1, 2, 3] as const
export const TIERS = COSTS.length

/** What a skill can give, in percent. The words are all a person is told, so they come from the numbers. */
export const STATS = {
  damage: '% damage',
  armor: '% less damage taken',
  health: '% health',
  speed: '% speed',
  recovery: '% faster recovery',
  walls: '% tougher city walls',
  push: '% harder push on the walls',
} as const
export type Stat = keyof typeof STATS
export type Gains = Partial<Record<Stat, number>>
export type Bonus = Record<Stat, number>
const STAT_IDS = Object.keys(STATS) as readonly Stat[]

/** What one percent of each is worth. Every branch comes to the same (the test holds it), so no faction pays more. */
export const WORTH: Readonly<Record<Stat, number>> = { damage: 1, armor: 1, health: 1, speed: 1, recovery: 0.2, walls: 1 / 3, push: 0.2 }

export interface Skill { readonly name: string; readonly gives: Gains }
type Four = readonly [Skill, Skill, Skill, Skill]
const s = (name: string, gives: Gains): Skill => ({ name, gives })

export const TREES: Readonly<Record<FactionId, Readonly<Record<Branch, Four>>>> = {
  flame: {
    offense: [s('Kindled Fists', { damage: 1 }), s('Hot Breath', { damage: 2 }), s('Blue Core', { damage: 3 }), s('Kiln Heart', { damage: 3, push: 5 })],
    bastion: [s('Ash Coat', { armor: 1 }), s('Fired Clay', { walls: 6 }), s('Slow Burn', { recovery: 10, health: 1 }), s('Undying Coals', { armor: 2, health: 2 })],
    mobility: [s('Spark Step', { speed: 1 }), s('Rising Heat', { recovery: 10 }), s('Running Flame', { speed: 3 }), s('Comet Heels', { speed: 3, recovery: 5 })],
  },
  tide: {
    offense: [s('Cold Edge', { damage: 1 }), s('Riptide', { push: 10 }), s('Crushing Deep', { damage: 3 }), s('Spring Flood', { damage: 3, push: 5 })],
    bastion: [s('Still Pool', { recovery: 5 }), s('Ice Rind', { armor: 2 }), s('Deep Well', { recovery: 10, health: 1 }), s('Glacier Heart', { health: 2, armor: 1, walls: 3 })],
    mobility: [s('Quick Current', { speed: 1 }), s('Easy Breath', { recovery: 10 }), s('Slipstream', { speed: 3 }), s('Tide Runner', { speed: 2, recovery: 10 })],
  },
  stone: {
    offense: [s('Heavy Hands', { damage: 1 }), s('Shoulder Down', { push: 10 }), s('Fault Line', { damage: 3 }), s('Full Weight', { damage: 2, push: 10 })],
    bastion: [s('Thick Hide', { armor: 1 }), s('Dressed Stone', { walls: 6 }), s('Broad Back', { health: 3 }), s('Unmoved', { armor: 3, health: 1 })],
    mobility: [s('Sure Foot', { speed: 1 }), s('Even Pace', { recovery: 10 }), s('Downhill', { speed: 2, push: 5 }), s('Loose Boulder', { speed: 2, recovery: 10 })],
  },
  gale: {
    offense: [s('Keen Air', { damage: 1 }), s('Headwind', { push: 10 }), s('Thin Blade', { damage: 3 }), s('Storm Eye', { damage: 3, push: 5 })],
    bastion: [s('Light Guard', { armor: 1 }), s('High Walls', { walls: 6 }), s('Deep Lungs', { recovery: 15 }), s('Calm Centre', { health: 2, armor: 2 })],
    mobility: [s('Loose Step', { speed: 1 }), s('Feather Step', { speed: 2 }), s('Open Sky', { speed: 3 }), s('Never Still', { speed: 3, recovery: 5 })],
  },
}

/** "+3% damage, +5% harder push on the walls" */
export const describe = (g: Gains): string => STAT_IDS.filter((k) => g[k]).map((k) => `+${g[k]}${STATS[k]}`).join(', ')

// ---- one save slot's mastery -------------------------------------------------------------------------------------------

/** How many skills up each branch are unlocked. */
export type Ranks = Readonly<Record<Branch, number>>
/** Plain data, never changed in place. What is left to spend is worked out, so the two cannot disagree. */
export interface Mastery {
  /** every victory point ever won */
  readonly earned: number
  readonly trees: Readonly<Record<FactionId, Ranks>>
}

export const MOST_POINTS = 9999
const NO_RANKS: Ranks = { offense: 0, bastion: 0, mobility: 0 }
const every = (make: (f: FactionId) => Ranks): Mastery['trees'] => Object.fromEntries(FACTION_IDS.map((f) => [f, make(f)])) as Record<FactionId, Ranks>

export const newMastery = (earned = 0): Mastery => ({ earned, trees: every(() => NO_RANKS) })

const costTo = (rank: number): number => COSTS.slice(0, rank).reduce<number>((a, c) => a + c, 0)
export const spentOn = (m: Mastery, f: FactionId): number => BRANCHES.reduce((a, b) => a + costTo(m.trees[f][b]), 0)
export const pointsLeft = (m: Mastery): number => m.earned - FACTION_IDS.reduce((a, f) => a + spentOn(m, f), 0)

const whole = (v: unknown, most: number): number => (typeof v === 'number' && v > 0 ? Math.min(most, Math.floor(v)) : 0)

/** A stored value made safe. A tree that its points cannot pay for is empty again; the points stay. */
export function readMastery(value: unknown): Mastery {
  const raw = (value ?? {}) as { earned?: unknown; trees?: Partial<Record<FactionId, Partial<Record<Branch, unknown>> | null>> | null }
  let m = newMastery(whole(raw.earned, MOST_POINTS))
  for (const f of FACTION_IDS) {
    const of = raw.trees?.[f]
    const next = { ...m, trees: { ...m.trees, [f]: Object.fromEntries(BRANCHES.map((b) => [b, whole(of?.[b], TIERS)])) as Record<Branch, number> } }
    if (pointsLeft(next) >= 0) m = next
  }
  return m
}

export type SkillState = 'learned' | 'open' | 'dear' | 'locked'

/** Learned; can be unlocked now; only the points are missing; or the skill before it is. `tier` counts from 0. */
export function skillState(m: Mastery, f: FactionId, b: Branch, tier: number): SkillState {
  const rank = m.trees[f][b]
  if (tier < rank) return 'learned'
  if (tier > rank) return 'locked'
  return pointsLeft(m) >= COSTS[tier] ? 'open' : 'dear'
}

/** The same object if it cannot be unlocked now. */
export function unlock(m: Mastery, f: FactionId, b: Branch, tier: number): Mastery {
  if (skillState(m, f, b, tier) !== 'open') return m
  return { ...m, trees: { ...m.trees, [f]: { ...m.trees[f], [b]: tier + 1 } } }
}

/** One faction's skills given back for all their points. */
export const takeBack = (m: Mastery, f: FactionId): Mastery => (spentOn(m, f) ? { ...m, trees: { ...m.trees, [f]: NO_RANKS } } : m)

export function bonusOf(m: Mastery, f: FactionId): Bonus {
  const out: Bonus = { damage: 0, armor: 0, health: 0, speed: 0, recovery: 0, walls: 0, push: 0 }
  for (const b of BRANCHES)
    for (const { gives } of TREES[f][b].slice(0, m.trees[f][b])) for (const k of STAT_IDS) out[k] += gives[k] ?? 0
  return out
}

// ---- victories ---------------------------------------------------------------------------------------------------------

/** What a won fight was: a duel, any other match, or a raid held on the city's walls. */
export type Victory = { kind: 'duel' | 'match'; master: boolean } | { kind: 'raid' }

export const PAY = { duel: 1, match: 2, raid: 2, master: 1 } as const
export const PAY_LINE = 'Win a duel: 1 point. Win any other match or hold your city walls: 2. Master skill: 1 more.'

export const payFor = (v: Victory): number => PAY[v.kind] + (v.kind !== 'raid' && v.master ? PAY.master : 0)
export const pay = (m: Mastery, v: Victory): Mastery => ({ ...m, earned: Math.min(MOST_POINTS, m.earned + payFor(v)) })
