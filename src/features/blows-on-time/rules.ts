// When in its clip a blow lands, and how far into the clip it is at each moment before and after (pure). README.md has the why.
import { DRIVE, type StrikePlan } from '../../game/motion-drive.ts'

export const BLOW = {
  /** a clip's own strike this near the window in which it can hit is the blow (s) */
  near: 0.04,
} as const

/** Blows whose whole swing lies in three or four frames of the clip: the fist goes round behind the back and past the foe at up to
 *  38 m/s, too fast to be seen. The swing gets more of the time the blow has, as it does in every blow that is put right by
 *  `blowAt`. The number is the second at which the hand is out in front of the fighter, where the clip's own mark comes a frame
 *  after it (0: the mark is right). */
export const SWUNG: Readonly<Record<string, number>> = {
  'earth.gauntlets.hook': 0.3, 'earth.gauntlets.uppercut': 0, 'earth.gauntlets.hammer': 0,
  'water.whip.1': 0.3, 'water.whip.2': 0,
}

export const SWING = {
  /** how much of the clip's own unevenness is taken out: 0 = none, 1 = the fist goes at one speed all the way */
  even: 0.65,
  /** its speed as shares of its mean on the way in: as the blow begins, and as it lands */
  begin: 0.4,
  meet: 1.3,
  /** ... no more than this many times its mean on the way out, and what is left of that at the end */
  out: 2.4,
  end: 0.2,
  /** hands that hold still for a moment still go on: as if they went this fast (m/s) */
  still: 0.6,
} as const

/** What the export says of a clip. */
export interface Told {
  readonly strike: number
  readonly hit: readonly [number, number] | null
  readonly fx: readonly { readonly t: number }[]
}

/** The second at which the clip's blow lands. The library takes the first effect for it; where that is only the gathering of
 *  power or the leap (it is over before the clip can hit anybody), it is the first effect within the window that can. */
export function blowAt({ strike, hit, fx }: Told): number {
  if (!hit || strike >= hit[0] - BLOW.near) return strike
  for (const e of fx) if (e.t >= hit[0] - 0.005 && e.t <= hit[1]) return e.t
  return hit[0]
}

/** Whether a blow at `blow` can be shown `lead` seconds after the beginning without cutting too much of its wind-up away: the
 *  game's own bar (`clipFor` in motion-drive.ts). */
export const inTime = (blow: number, lead: number): boolean => blow - lead * DRIVE.pace[1] <= blow * DRIVE.rushed

/** From 0 to 1 over `u` 0..1, setting out with slope `a` and arriving with slope `b` (never back, while both are at most 3). */
export function glide(u: number, a: number, b: number): number {
  const x = u < 0 ? 0 : u > 1 ? 1 : u
  return x * (a + x * (3 - 2 * a - b + x * (a + b - 2)))
}

/** The way gone by `t`, of a way told frame by frame (`fps` a second, each at least a little further than the one before). */
export function wayAt(way: Float32Array, fps: number, t: number): number {
  const last = way.length - 1
  const x = t * fps
  if (x <= 0) return way[0]
  if (x >= last) return way[last]
  const f = Math.floor(x)
  return way[f] + (way[f + 1] - way[f]) * (x - f)
}

/** ... and when `s` of it is behind them: the other way round. */
export function timeAt(way: Float32Array, fps: number, s: number): number {
  let lo = 0
  let hi = way.length - 1
  if (s <= way[0]) return 0
  if (s >= way[hi]) return hi / fps
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (way[m] <= s) lo = m
    else hi = m
  }
  return (lo + (s - way[lo]) / (way[hi] - way[lo])) / fps
}

/** What one frame of the clip counts for, in which the faster hand goes `far` metres. */
export const frameWay = (far: number, fps: number): number => ((far + SWING.still / fps) * fps) ** SWING.even / fps

/** The clip's second, `t` seconds after the blow began: the plan's own as the blow begins, lands and ends. */
export function swingTime(way: Float32Array, fps: number, p: StrikePlan, t: number): number {
  const a = wayAt(way, fps, p.from)
  const b = wayAt(way, fps, p.strike)
  const c = wayAt(way, fps, p.end)
  const after = p.over - p.lead
  const goes = (b - a) / p.lead
  const left = (c - b) / after
  // (one speed on both sides of the blow: the fist goes through)
  const meet = Math.min(SWING.meet * goes, SWING.out * left)
  return t <= p.lead
    ? timeAt(way, fps, a + (b - a) * glide(t / p.lead, SWING.begin, meet / goes))
    : timeAt(way, fps, b + (c - b) * glide((t - p.lead) / after, meet / left, SWING.end))
}
