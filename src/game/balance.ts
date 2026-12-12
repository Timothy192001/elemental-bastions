// Combat depth Step 4: Balance (posture). Pure: no DOM, no Three. Every fighter has a Balance bar that FILLS as it
// takes pressure (hits, blocked hits, being parried). Full = Broken: it cannot attack, block or dodge for a moment,
// and can be finished (Ending Strike, Step 28). The bar drains back after a short wait, faster while guarding and
// slower the more hurt the fighter is, so a beaten fighter is easier to break.

import type { ElementId } from './elements.ts'

export type BalanceKind = 'captain' | 'hero' | 'rival' | 'soldier' | 'vanguard' | 'brute' | 'warlord'

export const BALANCE = {
  /** bar size per kind */
  max: { captain: 100, hero: 120, rival: 120, soldier: 40, vanguard: 60, brute: 110, warlord: 240 } as Record<BalanceKind, number>,
  /** a clean light punch puts this much on the victim, per attacker element */
  light: { earth: 12, fire: 9, air: 7, water: 9 } as Record<ElementId, number>,
  /** other hits: the light number times the hit's damage over the attacker's base damage, kept in this range */
  scaleMin: 0.5,
  scaleMax: 4,
  /** a blocked hit puts this share of its balance on the blocker */
  blockShare: 0.6,
  /** parries: what the defender and the attacker take (normal / perfect, light / heavy) */
  parry: {
    normal: { defender: 4, attacker: 30, attackerHeavy: 45 },
    perfect: { defender: 0, attacker: 50, attackerHeavy: 70 },
    /** parries on the same fighter within `flurryTime` s stack +`flurryStep` each */
    flurryTime: 1.2,
    flurryStep: 0.25,
  },
  /** recovery: starts this long after the last balance damage (enemies sooner; 0.9 not 0.6: Earth's combo has 0.95 s gaps, Step 5), then this many points a second */
  delay: 1.0,
  delayEnemy: 0.9,
  regen: 16,
  /** x2 while holding block and not being hit */
  guardK: 2,
  /** recovery scaled by health share: at or above each line, this multiplier */
  health: [
    { at: 0.75, k: 1 },
    { at: 0.5, k: 0.66 },
    { at: 0.25, k: 0.33 },
    { at: 0, k: 0.15 },
  ],
  /** broken time per kind; the player's own is shorter */
  broken: { captain: 2.2, hero: 2.2, rival: 2.6, soldier: 1.4, vanguard: 1.4, brute: 1.4, warlord: 2.6 } as Record<BalanceKind, number>,
  brokenPlayer: 1.2,
  /** after a break the bar resets to this share */
  reset: 0.5,
  /** the player can roll out of a break after this long, with these i-frames */
  safetyAfter: 0.5,
  safetyIframes: 0.25,
  /** health damage multiplier on a broken soldier (captains get the Ending Strike instead) */
  brokenSoldierK: 1.5,
  /** the HUD warns from this share */
  warn: 0.8,
}

export type BalanceHit = 'hit' | 'block' | 'parry'

export interface BalanceState {
  kind: BalanceKind
  player: boolean
  value: number
  max: number
  /** seconds since the last balance damage */
  since: number
  /** seconds of Broken left (0 = not broken) */
  brokenT: number
  /** how long this break lasts in all (for the pose and safety roll) */
  brokenLen: number
  /** flurry: parries taken lately and the time since the last */
  flurryN: number
  flurryT: number
  /** one-tick event: broke this tick */
  broke: boolean
  /** breaks so far */
  breaks: number
}

export function makeBalance(kind: BalanceKind, player = false): BalanceState {
  return { kind, player, value: 0, max: BALANCE.max[kind], since: 99, brokenT: 0, brokenLen: 0, flurryN: 0, flurryT: 99, broke: false, breaks: 0 }
}

/** Balance a hit puts on its victim before blocks: the element's light number, scaled by the hit's size. */
export function hitBalance(el: ElementId, damage: number, baseDamage: number): number {
  const k = baseDamage > 0 ? damage / baseDamage : 1
  return BALANCE.light[el] * Math.min(BALANCE.scaleMax, Math.max(BALANCE.scaleMin, k))
}

/** What a parry puts on the attacker (who was parried) and on the defender. */
export function parryBalance(perfect: boolean, heavy: boolean): { attacker: number; defender: number } {
  const p = perfect ? BALANCE.parry.perfect : BALANCE.parry.normal
  return { attacker: heavy ? p.attackerHeavy : p.attacker, defender: p.defender }
}

export function isBroken(s: BalanceState): boolean {
  return s.brokenT > 0
}

export function brokenLeft(s: BalanceState): number {
  return s.brokenT
}

export function share(s: BalanceState): number {
  return s.max > 0 ? s.value / s.max : 0
}

/**
 * Add balance damage. `how`: 'block' takes `blockShare` of `amount`; 'parry' stacks the flurry bonus (the fighter
 * being parried again and again breaks faster). Nothing lands while already broken. Returns true if this broke it.
 */
export function addBalance(s: BalanceState, amount: number, how: BalanceHit = 'hit'): boolean {
  if (amount <= 0 || s.brokenT > 0) return false
  let a = how === 'block' ? amount * BALANCE.blockShare : amount
  if (how === 'parry') {
    s.flurryN = s.flurryT <= BALANCE.parry.flurryTime ? s.flurryN + 1 : 0
    s.flurryT = 0
    a *= 1 + BALANCE.parry.flurryStep * s.flurryN
  }
  s.value += a
  s.since = 0
  if (s.value >= s.max) {
    s.value = s.max
    s.brokenLen = s.player ? BALANCE.brokenPlayer : BALANCE.broken[s.kind]
    s.brokenT = s.brokenLen
    s.broke = true
    s.breaks++
    return true
  }
  return false
}

/** Health multiplier on recovery (the lower the health, the slower the bar drains). */
export function healthK(hpShare: number): number {
  for (const row of BALANCE.health) if (hpShare >= row.at) return row.k
  return BALANCE.health[BALANCE.health.length - 1].k
}

/** One tick. Clears the `broke` event, runs the break down (then resets the bar), and drains the bar. */
export function stepBalance(s: BalanceState, dt: number, o: { guarding: boolean; attacking: boolean; staggered: boolean; hpShare: number }): void {
  s.broke = false
  s.since += dt
  s.flurryT += dt
  if (s.brokenT > 0) {
    s.brokenT = Math.max(0, s.brokenT - dt)
    if (s.brokenT === 0) {
      s.value = s.max * BALANCE.reset
      s.since = 0
    }
    return
  }
  const delay = s.player ? BALANCE.delay : BALANCE.delayEnemy
  if (s.since < delay || o.attacking || o.staggered) return
  const k = (o.guarding ? BALANCE.guardK : 1) * healthK(o.hpShare)
  s.value = Math.max(0, s.value - BALANCE.regen * k * dt)
}

/** Can the player roll out of the break now (after `safetyAfter` s of it)? */
export function canSafetyRoll(s: BalanceState): boolean {
  return s.player && s.brokenT > 0 && s.brokenLen - s.brokenT >= BALANCE.safetyAfter
}

/** End the break early (safety roll): the bar resets as after a full break. */
export function endBreak(s: BalanceState): void {
  if (s.brokenT <= 0) return
  s.brokenT = 0
  s.value = s.max * BALANCE.reset
  s.since = 0
}
