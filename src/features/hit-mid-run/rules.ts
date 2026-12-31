// A runner stopped by a blow: how the boots come down to catch them, where they stand, and how far the hips give (pure). Metres,
// seconds, radians. How hard the blow is, how long it holds them and how far it shoves them is the game's.

export const CAUGHT = {
  /** whoever goes at least this fast as the blow lands was running (m/s) */
  run: 3,
  /** longest that the legs are ours, and how long they take to go back to the library's (s; the second: to do something else) */
  most: 0.46,
  back: 0.18,
  quick: 0.09,
  /** a boot further off than this: they were put somewhere else (m) */
  away: 1.6,
  /** ... carried so high over the ground at most on that way (m) */
  over: 0.07,
  /** the boots in the air come down one after the other: the one that swings ahead first (s) */
  first: 0.11,
  second: 0.17,
  /** a boot this low is as good as down (m): it stays where it is, and is flat after so long (s) */
  low: 0.06,
  flat: 0.05,
  /** what is left of the swing's own speed on the way down (share), and at most how much of the way it is (m) */
  swing: 0.5,
  far: 0.7,
  /** where they stand to it, from under the hips: ahead, behind and to the side, and how far the back boot turns out */
  ahead: 0.24,
  behind: -0.24,
  side: 0.11,
  out: 0.4,
  /** shoved on, they step after it: a boot this far off its place goes once the other one stands, and one further off than the
   *  second (m) as soon as that is so far along its own step (share) */
  off: 0.15,
  lost: 0.4,
  turn: 0.8,
  step: 0.15,
  /** how high a step goes: at least, more for each m/s of the shove, at most (m) */
  high: [0.055, 0.016, 0.13],
  /** it lands so far ahead of the shove (s of it), at most (m); the boot that stands on that side anyway, this share of it */
  brake: 0.09,
  braced: 0.24,
  near: 0.7,
  /** a shove dies away at this rate (1/s): `game.ts` */
  drag: 3.2,
  /** the hips: how far below standing they give (m; and for each m/s of the run), how fast they get there (s) */
  give: 0.055,
  more: 0.005,
  sink: 0.24,
  /** they go on for a moment the way they ran (share of the run's speed), and end up behind the blow (m) */
  carry: 0.4,
  lean: -0.05,
  settle: 0.3,
} as const

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

/** Soft at both ends. */
export function ease(u: number): number {
  const t = clamp01(u)
  return t * t * (3 - 2 * t)
}

/** How far a shove of `speed` m/s still carries somebody in the next `left` seconds (m). */
export function shoved(speed: number, left: number): number {
  return (speed * (1 - Math.exp(-CAUGHT.drag * left))) / CAUGHT.drag
}

/** How far beyond its place a boot is set down so that it still stands there a moment later (m; `speed` along one axis). */
export function braced(speed: number): number {
  const far = speed * CAUGHT.brake
  return far < -CAUGHT.braced ? -CAUGHT.braced : far > CAUGHT.braced ? CAUGHT.braced : far
}

/** How high a boot goes in a step, for a shove of `speed` m/s (m). */
export function stepHeight(speed: number): number {
  return Math.min(CAUGHT.high[2], CAUGHT.high[0] + CAUGHT.high[1] * speed)
}

/** Where a boot is on its way down after the share `u` of it: it left `from` with the speed that would take it `gone` in that time,
 *  and comes to rest on `to`. */
export function down(from: number, gone: number, to: number, u: number): number {
  const t = clamp01(u)
  const r = 1 - t
  return from * r * r * (1 + 2 * t) + gone * t * r * r + to * t * t * (3 - 2 * t)
}

/** ... and how high: it only ever comes down. A boot that takes a step goes up by `high` on the way. */
export function height(from: number, high: number, u: number): number {
  const t = clamp01(u)
  const k = 4 * t * (1 - t)
  return from * (1 - t) * (1 - t) * (1 + t) + high * k
}

/** How far the hips are under where they stand upright, for somebody who ran at `speed` (m). */
export function give(speed: number): number {
  return CAUGHT.give + CAUGHT.more * Math.min(9, speed)
}
