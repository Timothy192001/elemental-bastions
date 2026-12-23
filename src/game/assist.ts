// Combat depth Step 16: combo assist and the hit-stop table (D3). Pure: no DOM, no Three. With "Combo assist" on
// (default on phones, off on desktop), mashing light picks the ender for you: Breaker against a blocking or shield
// foe, Rising against a shinobi or an airborne foe, the Element ender against a brute, otherwise the normal
// finisher. Assisted enders deal x0.9 damage. Hit-stop per kind of hit, never adding up past 0.15 s.

import { COMBO_LAST } from './combo.ts'
import type { HeavyKind } from './heavy.ts'

export const ASSIST = {
  /** damage multiplier on an ender the assist picked */
  damage: 0.9,
  /** the assist turns this light (1-based, the combo's last) into the ender */
  atHit: COMBO_LAST + 1,
}

export interface AssistTarget {
  blocking: boolean
  shield: boolean
  shinobi: boolean
  airborne: boolean
  brute: boolean
}

/** The ender the assist would use instead of the last light (null = the normal finisher). */
export function pickEnder(t: AssistTarget | null): Exclude<HeavyKind, 'neutral'> | null {
  if (!t) return null
  if (t.blocking || t.shield) return 'breaker'
  if (t.shinobi || t.airborne) return 'rising'
  if (t.brute) return 'ender'
  return null
}

export type StopKind = 'light' | 'heavy' | 'charged' | 'drop' | 'perfectParry' | 'ending'

export const HIT_STOP: Record<StopKind, number> = {
  // smoothness pass (Tim, 12 Dec: Duel "very laggy"): light back to the pre-depth 0.025. (23 Dec: heavy 0.06 -> 0.07,
  // but it lets go softly now, hit-feel.ts `stopSpeed`, so it costs the fight no more time than it did)
  light: 0.025,
  heavy: 0.07,
  charged: 0.1,
  drop: 0.12,
  perfectParry: 0.1,
  ending: 0.15,
}

export const HIT_STOP_MAX = 0.15

/** The hit-stop to ask for when `left` s of one are still running: the new one replaces it, never past the cap. */
export function hitStopFor(kind: StopKind, left: number): number {
  return Math.min(HIT_STOP_MAX, Math.max(HIT_STOP[kind], left))
}

/**
 * Smoothness pass (Tim, 12 Dec): hit-stops slow the world rather than stop it, and small ones do not chain. In a
 * duel nearly every blow involves the player, and back-to-back stops (a 4-hit combo, trading hits) read as lag.
 * `scale`: the world's speed during a small stop (hit-feel.ts `holdFor`; was 0.05). `gap`: after a stop starts, small stops (under `big`) are
 * skipped for this long; big moments (charged heavy, drop, perfect parry, Ending) always stop.
 */
export const HIT_PAUSE = { scale: 0.2, gap: 0.3, big: 0.1, hurt: 0.035, harder: 1.5, harderGap: 0.12 } as const

/** May a stop of `sec` start `sinceLast` s after the last one (`last` s long) started? A clearly harder blow is not
 *  swallowed by the jab before it. */
export function stopAllowed(sec: number, sinceLast: number, last = Infinity): boolean {
  return sec >= HIT_PAUSE.big || sinceLast >= HIT_PAUSE.gap || (sec >= last * HIT_PAUSE.harder && sinceLast >= HIT_PAUSE.harderGap)
}

/** The setting's default: on for touch phones. */
export function assistDefault(touch: boolean): boolean {
  return touch
}
