// When the legs of a kick thrown on the run are the stride's and when the kick's (pure). README.md has the why.
import { ramp } from '../../game/motion-math.ts'

export const KICK = {
  /** the figure ran at least this fast (m/s) for so long before the blow (s): longer than the game throws them at a foe */
  run: 3,
  since: 0.25,
  /** slower than the first there is no stride to run on, wholly from the second (m/s) */
  going: [1.6, 2.8],
  /** ... and faster than these the game throws them at the foe: that is a step in, not a stride (m/s) */
  thrown: [10.5, 12],
  /** the kick has the legs to itself this long before it lands, and takes them over in so long before that (s) */
  own: 0.07,
  over: 0.12,
  /** ... or up to this much sooner, for a boot that lands just then: they take off from it (s) */
  sooner: 0.12,
  /** a boot has just landed for so long (s) */
  landed: 0.035,
  /** the boot they take off from stands until its leg is this long (share of it) */
  reach: 0.95,
  /** ... and no longer than until this long before the kick lands, or it would pull the hips down as it does (s) */
  free: 0.05,
} as const

/** Whether the kick takes the legs now, `t` seconds into a blow that lands at `lead`; `stood`: seconds since a boot landed. */
export function takesOver(t: number, lead: number, stood: number): boolean {
  const last = lead - KICK.own - KICK.over
  return t >= last || (t >= last - KICK.sooner && stood <= KICK.landed)
}

/** How much of the legs the stride still has (0..1), `since` seconds after the kick began to take them (below 0: not yet). */
export function strideShare(since: number, speed: number): number {
  if (since >= KICK.over) return 0
  return (since < 0 ? 1 : 1 - ramp(since, 0, KICK.over)) * ramp(speed, KICK.going[0], KICK.going[1]) * (1 - ramp(speed, KICK.thrown[0], KICK.thrown[1]))
}
