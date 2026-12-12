// Combat depth Step 9: how bots fight with the new rules (balance, perfect parry / dodge). Pure: no DOM, no Three.
// A separate table from bot-skill.ts's SKILL (shared with look-and-move): the same three enemy skills, the new
// numbers only. game.ts reads it in `warnSwing` (when a foe's blow is coming), `aiWantsSwing` and `trySwing`.

import type { Difficulty } from './bot-skill.ts'

export interface BotCombat {
  /** of the guards a bot makes, the share timed as a PERFECT parry, and as a normal parry (the rest block) */
  perfectParry: number
  normalParry: number
  /** chance to answer a blow with a perfect dodge instead of a guard */
  perfectDodge: number
  /** keep holding block this long after the blow (s) */
  keepBlock: number
  /** at this share of its own Balance a bot stops attacking and blocks */
  backOff: number
  /** against a broken foe the next swing comes this much sooner (cooldown multiplier) */
  pressBroken: number
}

export const BOT_COMBAT: Record<Difficulty, BotCombat> = {
  recruit: { perfectParry: 0.05, normalParry: 0.1, perfectDodge: 0.03, keepBlock: 0.2, backOff: 0.9, pressBroken: 0.85 },
  samurai: { perfectParry: 0.2, normalParry: 0.2, perfectDodge: 0.12, keepBlock: 0.35, backOff: 0.7, pressBroken: 0.6 },
  shogun: { perfectParry: 0.45, normalParry: 0.2, perfectDodge: 0.3, keepBlock: 0.5, backOff: 0.7, pressBroken: 0.4 },
}

/** Seconds before the blow to press for each kind of guard. */
export const GUARD_LEAD = { perfect: 0.03, normal: 0.12 }

export type GuardKind = 'perfect' | 'normal' | 'block'

/** Which guard the bot makes (from one roll in 0..1). */
export function guardKind(c: BotCombat, roll: number): GuardKind {
  if (roll < c.perfectParry) return 'perfect'
  if (roll < c.perfectParry + c.normalParry) return 'normal'
  return 'block'
}

/**
 * When to press block (s from now), given the plan's press time (it already holds the bot's reaction time: never
 * press sooner than that), the blow `hitIn` s away and the guard kind. A block keeps the plan's own early press.
 */
export function guardPress(planPressIn: number, hitIn: number, kind: GuardKind): number {
  if (kind === 'block') return planPressIn
  const want = hitIn - GUARD_LEAD[kind]
  return Math.max(planPressIn, want)
}

/** Does the bot stop attacking to recover its Balance? */
export function backsOff(c: BotCombat, balanceShare: number): boolean {
  return balanceShare >= c.backOff
}
