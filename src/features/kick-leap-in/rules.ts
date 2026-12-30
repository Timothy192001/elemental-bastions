// Which kicks carry their fighter in, when, and how high the body is off the floor meanwhile (pure).
import { FIRE_AIR, FIRE_AIR_FOLLOW, type FireAirId } from '../../game/bending-fireair-moves.ts'
import { BEND_MOVES, FPS, markFrame, type BendMark, type BendPlan } from '../../game/bending-moves.ts'

export const LEAP_IN = {
  /** how high the body is at the top of the way in (m) */
  high: 0.09,
  /** ... and how much further the leg they stood on is drawn up, and back, at the top (m) */
  tuck: 0.13,
  trail: 0.1,
  /** carried slower than the first (m/s) they stay on the ground, from the second on it is the whole leap */
  fast: [2.2, 4.5],
  /** frames of the clip after the way in until they are down again */
  down: 5,
  /** what is left of a leap that the next move cuts short comes down this fast (m/s) */
  fall: 1.2,
  /** a clip that itself goes up this high (m) flies: it has no boot to slide on */
  flies: 1.5,
} as const

/** A way in: the frames of its clip from which and to which the game carries the body to the foe. */
export interface WayIn {
  readonly from: number
  readonly to: number
}

function add(all: Map<string, WayIn>, plan: BendPlan, close: { from: BendMark; to: BendMark } | undefined): void {
  if (!close) return
  const way = { from: markFrame(plan, close.from), to: markFrame(plan, close.to) }
  if (way.from < 0 || way.to <= way.from || plan.path?.some((p) => p[3] >= LEAP_IN.flies)) return
  all.set(plan.clip, way)
  if (plan.mirror) all.set(plan.mirror, way)
}

/** Every kick of Flame and Gale that closes on the foe, by the name of its clip, from the game's own tables. */
export function waysIn(): Map<string, WayIn> {
  const all = new Map<string, WayIn>()
  for (const id of Object.keys(FIRE_AIR) as FireAirId[]) {
    for (const plan of BEND_MOVES[id].plans) add(all, plan, FIRE_AIR[id].close)
    const next = FIRE_AIR_FOLLOW[id]
    if (next) add(all, next.plan, next.close)
  }
  return all
}

/** How much of a leap that speed is worth (0..1). */
export function leapShare(speed: number): number {
  const [a, b] = LEAP_IN.fast
  const u = speed <= a ? 0 : speed >= b ? 1 : (speed - a) / (b - a)
  return u * u * (3 - 2 * u)
}

/** How high the body is `t` seconds into the clip, for a whole leap (m). */
export function leapHigh(way: WayIn, t: number): number {
  const u = (t * FPS + 1 - way.from) / (way.to + LEAP_IN.down - way.from)
  return u <= 0 || u >= 1 ? 0 : LEAP_IN.high * 4 * u * (1 - u)
}
