// Hero mastery: level 1-50, the XP curve, and Skill Points from levels and from play (Arena duels, Training
// drills, Base Sieges). Pure: every function returns a new `Mastery`, and the time is passed in.
// Tests in mastery.test.ts; how the numbers work out in README.md.

import { clamp } from '../../core/index.ts'

export type DuelSize = '1v1' | '2v2' | '3v3'
export type SiegeSide = 'attack' | 'defense'

/** Something the hero finished. */
export type MasteryActivity =
  /** An In-Base Arena duel; `foeLevel` is the foes' hero level (their average in a team duel). */
  | { kind: 'duel'; size: DuelSize; foeLevel: number; won: boolean }
  /** A Training drill: difficulty 1-5, and how well it went, 0-1. */
  | { kind: 'training'; difficulty: number; score: number }
  /** A Base Siege, tier 1-10. */
  | { kind: 'siege'; side: SiegeSide; tier: number; won: boolean }

export type MasteryTrack = MasteryActivity['kind']

export const MASTERY_TRACKS: readonly MasteryTrack[] = ['duel', 'training', 'siege']

export const MASTERY = {
  maxLevel: 50,
  /** XP from level n+1 to the next: base + linear * n + square * n * n. */
  curve: { base: 100, linear: 25, square: 1.5 },
  /** Skill Points a level gives, and the extra ones every `milestone` levels. */
  points: { perLevel: 1, milestone: 10, milestoneBonus: 2 },
  /** Insight is a Skill Point earned bit by bit through play; `mostPoints` over a hero's whole life. */
  insight: { perPoint: 1000, mostPoints: 40 },
  /** For a win against an equal foe, rested and with no streak. */
  duel: {
    '1v1': { xp: 100, insight: 60 },
    '2v2': { xp: 120, insight: 75 },
    '3v3': { xp: 140, insight: 90 },
  },
  /** For a perfect drill of difficulty 1; each step up adds `perStep`. */
  training: { xp: 40, insight: 20, perStep: 0.25, hardest: 5 },
  /** For a win at tier 1; each tier up adds `perTier`. A tier's defenders count as level tier * `levelsPerTier`. */
  siege: {
    attack: { xp: 220, insight: 150 },
    defense: { xp: 180, insight: 120 },
    perTier: 0.25,
    topTier: 10,
    levelsPerTier: 5,
  },
  /** Share of the reward a loss still pays. */
  lossShare: 0.35,
  /** How many levels of difference it takes for a foe to feel clearly easier or harder. */
  challengeSpread: 8,
  /** What the weakest foe is still worth, so nothing won ever pays nothing (an equal is 1, the strongest 2 minus this). */
  leastChallenge: 0.15,
  /** The streak bonus climbs toward `most`; wins below `minChallenge` do not lengthen a streak. */
  streak: { most: 0.5, pace: 4, minChallenge: 0.5 },
  /** Doing the same thing again and again: heat builds (faster the easier it is), cools by half every
   *  `halfLifeMs`, and at `knee` has cost half of what it can. The reward never falls below `floor`. */
  grind: { floor: 0.1, knee: 8, heatPerEase: 2, trainingHeat: 1.2, halfLifeMs: 45 * 60_000, mostHeat: 60 },
} as const

export interface Heat {
  value: number
  /** When `value` was true, in ms. */
  at: number
}

/** What is stored. Unspent Skill Points are worked out (`skillPoints`), so they can never disagree with it. */
export interface Mastery {
  level: number
  /** XP into the current level; 0 at the top level. */
  xp: number
  /** Insight earned over the hero's life. */
  insight: number
  /** Skill Points spent. */
  spent: number
  /** Duels and sieges won in a row. */
  streak: number
  heat: Record<MasteryTrack, Heat>
}

export interface MasteryGain {
  /** XP that went in; what does not fit past the top level is not counted. */
  xp: number
  insight: number
  levels: number
  /** New Skill Points, from levels and insight together. */
  skillPoints: number
  /** What the anti-grind guard left of the reward, 1 = all of it. */
  freshness: number
  /** What the win streak added, 0 = nothing. */
  streakBonus: number
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

const whole = (v: unknown, min: number, max: number): number => Math.floor(clamp(num(v, min), min, max))

const MOST_INSIGHT = MASTERY.insight.mostPoints * MASTERY.insight.perPoint

/** A new hero, or one that already has a level (an older save). */
export function newMastery(level = 1): Mastery {
  const rested = (): Heat => ({ value: 0, at: 0 })
  return {
    level: whole(level, 1, MASTERY.maxLevel),
    xp: 0,
    insight: 0,
    spent: 0,
    streak: 0,
    heat: { duel: rested(), training: rested(), siege: rested() },
  }
}

/** XP needed to go from `level` to the next; 0 at the top level. */
export function xpToNext(level: number): number {
  if (level >= MASTERY.maxLevel) return 0
  const n = Math.max(0, Math.floor(level) - 1)
  const { base, linear, square } = MASTERY.curve
  return Math.round(base + linear * n + square * n * n)
}

/** Skill Points a hero has been given for reaching `level`. */
export function levelPoints(level: number): number {
  const { perLevel, milestone, milestoneBonus } = MASTERY.points
  return (level - 1) * perLevel + Math.floor(level / milestone) * milestoneBonus
}

/** Every Skill Point ever earned, spent or not. */
export function earnedPoints(m: Mastery): number {
  return levelPoints(m.level) + Math.floor(m.insight / MASTERY.insight.perPoint)
}

/** Skill Points free to spend. */
export function skillPoints(m: Mastery): number {
  return Math.max(0, earnedPoints(m) - m.spent)
}

/** How far through the current level, 0-1 (1 at the top level), for a bar. */
export function levelProgress(m: Mastery): number {
  const need = xpToNext(m.level)
  return need === 0 ? 1 : clamp(m.xp / need, 0, 1)
}

/** Put XP in, through as many levels as it reaches. What is left over at the top level is dropped. */
export function addXp(m: Mastery, amount: number): Mastery {
  let level = m.level
  let xp = m.xp + whole(amount, 0, Number.MAX_SAFE_INTEGER)
  while (level < MASTERY.maxLevel && xp >= xpToNext(level)) {
    xp -= xpToNext(level)
    level++
  }
  return { ...m, level, xp: level >= MASTERY.maxLevel ? 0 : xp }
}

/** Spend Skill Points; null if `cost` is not a whole number above 0 or there are not enough. */
export function spendPoints(m: Mastery, cost = 1): Mastery | null {
  if (!Number.isInteger(cost) || cost < 1 || cost > skillPoints(m)) return null
  return { ...m, spent: m.spent + cost }
}

/** Give every spent Skill Point back. */
export function resetPoints(m: Mastery): Mastery {
  return { ...m, spent: 0 }
}

/** What a foe is worth: 1 for an equal, less for a weaker one, more for a stronger one. */
export function challenge(heroLevel: number, foeLevel: number): number {
  const least = MASTERY.leastChallenge
  return least + (2 - 2 * least) / (1 + Math.exp((heroLevel - foeLevel) / MASTERY.challengeSpread))
}

/** What a win streak adds, from 0 at the first win toward `MASTERY.streak.most`. */
export function streakBonus(streak: number): number {
  return MASTERY.streak.most * (1 - Math.exp(-Math.max(0, streak - 1) / MASTERY.streak.pace))
}

/** A track's heat by now. A clock set back neither cools nor heats it. */
export function heatNow(heat: Heat, now: number): number {
  return heat.value * 0.5 ** (Math.max(0, now - heat.at) / MASTERY.grind.halfLifeMs)
}

/** The share of a reward left at this heat, 1 down to `MASTERY.grind.floor`. */
export function freshness(heat: number): number {
  const { floor, knee } = MASTERY.grind
  return floor + (1 - floor) / (1 + (heat / knee) ** 2)
}

/** An activity's reward before streak and grind, how it bears on the streak, and the heat it adds. */
function worth(heroLevel: number, a: MasteryActivity): { xp: number; insight: number; hard: number; heat: number } {
  const { training, siege, grind } = MASTERY
  if (a.kind === 'training') {
    const k = (1 + training.perStep * (whole(a.difficulty, 1, training.hardest) - 1)) * clamp(num(a.score, 0), 0, 1)
    return { xp: training.xp * k, insight: training.insight * k, hard: 0, heat: grind.trainingHeat }
  }
  const tier = a.kind === 'siege' ? whole(a.tier, 1, siege.topTier) : 1
  const base = a.kind === 'siege' ? siege[a.side] : MASTERY.duel[a.size]
  const foe = a.kind === 'siege' ? tier * siege.levelsPerTier : whole(a.foeLevel, 1, MASTERY.maxLevel)
  const hard = challenge(heroLevel, foe)
  // A loss earns no extra for a strong foe and tires like an even fight, so losing on purpose never pays.
  const paid = a.won ? hard : Math.min(1, hard) * MASTERY.lossShare
  const ease = 1 - (a.won ? hard : Math.min(1, hard)) / 2
  const k = paid * (1 + siege.perTier * (tier - 1))
  return { xp: base.xp * k, insight: base.insight * k, hard, heat: grind.heatPerEase * ease * ease }
}

/** Finish an activity at time `now` (ms): the hero after it, and what it gave. */
export function award(m: Mastery, a: MasteryActivity, now: number): { mastery: Mastery; gain: MasteryGain } {
  const w = worth(m.level, a)
  const heat = heatNow(m.heat[a.kind], now)
  const fresh = freshness(heat)

  let streak = m.streak
  if (a.kind !== 'training') {
    if (!a.won) streak = 0
    else if (w.hard >= MASTERY.streak.minChallenge) streak++
  }
  const bonus = a.kind !== 'training' && a.won ? streakBonus(streak) : 0

  const k = fresh * (1 + bonus)
  const next: Mastery = {
    ...addXp(m, Math.round(w.xp * k)),
    insight: Math.min(MOST_INSIGHT, m.insight + Math.round(w.insight * k)),
    streak,
    heat: { ...m.heat, [a.kind]: { value: Math.min(MASTERY.grind.mostHeat, heat + w.heat), at: now } },
  }
  let xp = next.xp - m.xp
  for (let l = m.level; l < next.level; l++) xp += xpToNext(l)
  return {
    mastery: next,
    gain: {
      xp,
      insight: next.insight - m.insight,
      levels: next.level - m.level,
      skillPoints: earnedPoints(next) - earnedPoints(m),
      freshness: fresh,
      streakBonus: bonus,
    },
  }
}

/** A stored value made safe: bad fields back to a new hero's, everything inside its limits. */
export function normalizeMastery(value: unknown): Mastery {
  const rec = (v: unknown): Record<string, unknown> =>
    typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {}
  const v = rec(value)
  const stored = rec(v.heat)
  const out = newMastery(num(v.level, 1))
  out.xp = whole(v.xp, 0, Math.max(0, xpToNext(out.level) - 1))
  out.insight = whole(v.insight, 0, MOST_INSIGHT)
  out.spent = whole(v.spent, 0, earnedPoints(out))
  out.streak = whole(v.streak, 0, Number.MAX_SAFE_INTEGER)
  for (const t of MASTERY_TRACKS) {
    const h = rec(stored[t])
    out.heat[t] = { value: clamp(num(h.value, 0), 0, MASTERY.grind.mostHeat), at: Math.max(0, num(h.at, 0)) }
  }
  return out
}
