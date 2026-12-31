// How somebody of the ranks goes down when a special move meets them: how far they are thrown, how high, and where they are
// on the way. Pure. Metres and seconds.

export const THROW = {
  /** metres for each m/s a blow shoves with, and never further than this */
  share: 0.2,
  most: 2.6,
  /** how much of a blow's upward throw is seen, and the fastest anybody goes up (m/s) */
  up: 0.7,
  top: 5,
  /** a shove this hard (m/s) takes somebody off their feet even if it does not throw them up; so fast they go up then */
  hard: 6,
  hop: 1.7,
  /** how fast they come down again (m/s2) */
  fall: 14,
  /** the shortest time a throw takes */
  least: 0.32,
} as const

/**
 * Of those who are struck, so many at once are seen and heard to be, so many more each second, each this big: a wave that meets
 * ten in half a second is one blow and not ten (their splashes together turned the picture white).
 */
export const SEEN = { most: 1, again: 2, size: 0.5 } as const
/** Nobody further than this from the hero is asked (m): as far as the hero's moves look for anybody. */
export const REACH = 34
/** Everybody of the ranks is this wide (m, half) and tall. The same as for a punch. */
export const WIDE = 0.4
export const TALL = 1.8

/** How far a blow with this shove throws them (m). */
export function farOf(knock: number): number {
  return Math.min(THROW.most, Math.max(0, knock) * THROW.share)
}

/** How fast they go up (m/s). */
export function upOf(knock: number, launch: number): number {
  return Math.min(THROW.top, Math.max(launch * THROW.up, knock >= THROW.hard ? THROW.hop : 0))
}

/** How long that takes (s). */
export function timeOf(up: number): number {
  return Math.max(THROW.least, (2 * up) / THROW.fall)
}

/** 0-1: how much of the way is behind them after `t` of `time` seconds (fast at first, for they are thrown and not carried). */
export function wayAt(t: number, time: number): number {
  const u = Math.min(1, Math.max(0, t / time))
  return u * (2 - u)
}

/** How high over the ground they are then (m). */
export function highAt(t: number, up: number): number {
  return Math.max(0, up * t - 0.5 * THROW.fall * t * t)
}
