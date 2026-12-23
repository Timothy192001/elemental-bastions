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
  master: { perfectParry: 0.52, normalParry: 0.22, perfectDodge: 0.34, keepBlock: 0.5, backOff: 0.65, pressBroken: 0.35 },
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

/** combat-depth 17: bot captains' heavies (D3): after a chain of lights, the chance its last blow is an ender; the
 * chance a heavy opens a chain charged (and how long it is held, s); shogun picks the ender that answers the foe. */
export const BOT_HEAVY: Record<Difficulty, { ender: number; charged: number; hold: number; answer: boolean }> = {
  recruit: { ender: 0.1, charged: 0, hold: 0.5, answer: false },
  samurai: { ender: 0.25, charged: 0.1, hold: 0.6, answer: false },
  shogun: { ender: 0.4, charged: 0.2, hold: 1.05, answer: true },
  master: { ender: 0.5, charged: 0.22, hold: 1.05, answer: true },
}

export type BotHeavyKind = 'neutral' | 'rising' | 'breaker' | 'ender' | 'surge' // combat-depth 24: 'surge' = Surge Strike

/**
 * What a bot captain does instead of its next light, if anything. `lights`: lights landed in this chain so far;
 * `chainEnds`: this blow would end the chain; `foe`: the target's class ('vanguard' / 'shinobi' / other) and whether
 * it is blocking. Returns null (a plain light) or the heavy and how long to hold it.
 */
export function botHeavy(d: Difficulty, lights: number, chainEnds: boolean, foe: { cls: string; blocking: boolean } | null, roll: number, roll2: number): { kind: BotHeavyKind; hold: number } | null {
  const c = BOT_HEAVY[d]
  if (lights === 0) return roll < c.charged ? { kind: 'neutral', hold: c.hold } : null
  if (!chainEnds || roll >= c.ender) return null
  if (c.answer && foe) {
    if (foe.blocking || foe.cls === 'vanguard') return { kind: 'breaker', hold: 0 }
    if (foe.cls === 'shinobi') return { kind: 'rising', hold: 0 }
  }
  const n = Math.min(3, lights)
  // lower skills mostly take the ender their light count gives, sometimes a plain one
  if (!c.answer && roll2 < 0.3) return { kind: 'ender', hold: 0 }
  return { kind: n >= 3 ? 'ender' : n === 2 ? 'breaker' : 'rising', hold: 0 }
}


/** combat-depth 24-27: how bot captains spend Surge (same rules and meter as the player). Per swing chance with the
 * segments it needs: Surge Strike (1), Ultimate (3); Last Breath when its health allows (every captain may). */
export const BOT_SURGE: Record<Difficulty, { strike: number; ultimate: number; lastBreath: number }> = {
  recruit: { strike: 0.04, ultimate: 0.1, lastBreath: 0.3 },
  samurai: { strike: 0.1, ultimate: 0.25, lastBreath: 0.5 },
  shogun: { strike: 0.18, ultimate: 0.5, lastBreath: 0.8 },
  master: { strike: 0.22, ultimate: 0.6, lastBreath: 0.85 },
}

/** What a bot captain spends Surge on at its next swing, if anything. */
export function botSurge(d: Difficulty, segs: number, lastBreath: boolean, foeDist: number, roll: number): 'strike' | 'ultimate' | 'lastBreath' | null {
  const c = BOT_SURGE[d]
  if (lastBreath && foeDist <= 3.5 && roll < c.lastBreath) return 'lastBreath'
  if (segs >= 3 && foeDist <= 6 && roll < c.ultimate) return 'ultimate'
  if (segs >= 1 && foeDist <= 4 && roll < c.strike) return 'strike'
  return null
}
