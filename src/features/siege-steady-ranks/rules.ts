// How a squad inside the walls walks on the screen: every number, and the small sums (pure). Metres and seconds.

export const RANKS = {
  /** the squad's front wheels round at most this fast (rad/s), the faster the more is left (a second) */
  wheel: 2.4,
  turn: 5,
  /** further round than this (rad) is an about-turn */
  about: 1.2,
  /** a column opens into a line, and closes again, in about 1 / `open` s; slots are laid out anew for changes from `grain` on */
  open: 1.5,
  grain: 0.02,
  /** a soldier makes up what is missing to their place in about this long, at `fast` m/s at most (the siege's own is 5.2) */
  close: 0.3,
  fast: 5.6,
  /** nobody is drawn further than about this from where the siege has them (m) */
  stray: 0.9,
  /** what legs can do: speeding up and braking (m/s2) */
  push: 14,
  /** who stands goes on standing until their place is this far off, and stands again this near to it (m) */
  leave: 0.45,
  there: 0.12,
  /** a squad slower than this (m/s) stands */
  rest: 0.4,
  /** the squad's own pace is taken over in about this long */
  settle: 0.1,
  /** who strikes stands on both feet, unless their place is further off than this (m) */
  plant: 1.1,
  /** a blow that is only for show is left out by whoever is still running (m/s) */
  strike: 1.2,
  /** above this pace a soldier looks where they walk (m/s), below it where the squad looks; how fast they turn (a second) */
  face: 0.7,
  yaw: 9,
  /** kept clear of the houses (m), as the siege keeps their places clear */
  room: 0.45,
} as const

/** The way round from one bearing to another, -PI..PI. */
export function angle(from: number, to: number): number {
  const d = to - from
  return d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI
}

/** What of a gap closes in `dt` s when it closes to 1/e in 1 / `rate` s: the same at 30 and at 120 pictures a second. */
export const share = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)
