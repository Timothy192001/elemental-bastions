/** Pure landing rules (look plan Step 48): which landing a touchdown is, and how much the ground reacts.
 *  The fall speed is `impact` (0..1 of move.ts MOVE.hardLandSpeed, as `MoveState.landImpact`). */

export type LandKind = 'soft' | 'hard' | 'roll' | 'runout' | 'heavy'

export const LANDING = {
  /** moving at least this fast (m/s) on a landing short of heavy: keep running with a dip, no slow-down */
  runOut: 5,
  /** from this impact a run-out is still a run-out (below it is just a soft step anyway) */
  runOutFrom: 0.35,
  /** a hard landing from this impact */
  hard: 0.9,
  /** the three-point landing: a ground pound always, or a fall this hard (m/s) without the speed to roll */
  heavyFall: 18,
  /** the three-point pose: seconds, crouch depth (m), forward lean (rad), and the hand reaching down (0..1) */
  pose: { time: 0.42, drop: 0.38, lean: 0.5 },
  /** the run-out's dip (m) at full impact */
  runDip: 0.12,
  /** ground reactions: dust ring particles and reach, pressed grass, Earth crack size, splash */
  dust: { soft: 0, hard: 8, roll: 6, runout: 4, heavy: 16 } as Record<LandKind, number>,
  ring: { soft: 0, hard: 1.1, roll: 0.9, runout: 0.7, heavy: 2.2 } as Record<LandKind, number>,
  grass: { soft: 0.35, hard: 0.8, roll: 0.7, runout: 0.6, heavy: 1 } as Record<LandKind, number>,
  crack: { soft: 0, hard: 1.1, roll: 0, runout: 0, heavy: 2.2 } as Record<LandKind, number>,
}

/** The landing a touchdown is. `fall` m/s down, `speed` m/s along the ground, `rolled` = move.ts turned it into a roll. */
export function landKind(impact: number, fall: number, speed: number, rolled: boolean, pound: boolean): LandKind {
  if (pound) return 'heavy'
  if (rolled) return 'roll'
  if (fall >= LANDING.heavyFall) return 'heavy'
  if (speed >= LANDING.runOut && impact >= LANDING.runOutFrom) return 'runout'
  return impact >= LANDING.hard ? 'hard' : 'soft'
}

/** Does this landing keep the run going (no landing slow-down)? */
export function keepsRunning(kind: LandKind): boolean {
  return kind === 'runout' || kind === 'roll'
}

/** The ground's reaction, scaled by fall speed (impact 0..1): dust count, ring reach, grass press, crack size. */
export function groundReaction(kind: LandKind, impact: number): { dust: number; ring: number; grass: number; crack: number } {
  const k = 0.5 + 0.5 * Math.max(0, Math.min(1, impact))
  return {
    dust: Math.round(LANDING.dust[kind] * k),
    ring: LANDING.ring[kind] * k,
    grass: Math.min(1, LANDING.grass[kind] * (0.6 + 0.4 * k)),
    crack: LANDING.crack[kind] * k,
  }
}

/** The three-point landing's weight t seconds after touchdown: down fast, held, up again (0 after). */
export function heavyPose(t: number): number {
  const T = LANDING.pose.time
  if (t < 0 || t >= T) return 0
  const u = t / T
  return u < 0.2 ? u / 0.2 : u < 0.55 ? 1 : 1 - (u - 0.55) / 0.45
}
