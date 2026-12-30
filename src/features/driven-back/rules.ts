// A fighter driven back by a blow catches themselves with steps: when they do, how long a step takes, how high it goes and where
// it lands (pure). Metres and seconds. How far and how fast they are driven is the game's.

export const DRIVEN = {
  /** steps begin at this pace (m/s), and below the second one the legs go back to the library, which shuffles them home */
  from: 1.5,
  till: 0.55,
  /** ... and below this one they stand (m/s) */
  rest: 0.08,
  /** for this long after a blow (s) they may begin */
  armed: 0.6,
  /** so much faster from one tick to the next (m/s): nobody runs off like that, they were shoved */
  shove: 2.5,
  /** whoever goes faster than this by themselves (m/s) has a stride to do it with */
  own: 0.8,
  /** a shove dies away at this rate (1/s): `game.ts` */
  drag: 3.2,
  /** how long a boot is in the air (s): at a slow pace and at a fast one (m/s) */
  time: [0.2, 0.15],
  pace: [1, 5],
  /** how high it goes (m), and more for every m/s, to at most the last */
  high: [0.05, 0.016, 0.115],
  /** the time a boot then stands (s): it is set down ahead of the body by half of what that takes them, at most so far (share of a leg) */
  stand: 0.2,
  ahead: 0.28,
  /** a boot this far behind its place in the stance is due (m) */
  due: 0.07,
  /** ... and further from the hips than this (share of a leg) it comes away, whatever the other one does */
  long: 0.44,
} as const

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

/** How long a step takes at that pace (s). */
export function stepTime(speed: number): number {
  const { time, pace } = DRIVEN
  return time[0] + (time[1] - time[0]) * clamp01((speed - pace[0]) / (pace[1] - pace[0]))
}

/** How high it goes (m). */
export function stepHeight(speed: number): number {
  const { high } = DRIVEN
  return Math.min(high[2], high[0] + high[1] * speed)
}

/** For a pace of 1 m/s: how far the shove still carries them in the next `left` seconds (m). */
export function carry(left: number): number {
  return (1 - Math.exp(-DRIVEN.drag * left)) / DRIVEN.drag
}

/** How far beyond its place in the stance the boot is set down, along the way they go (m), for a pace of `speed` now and a landing in
 *  `left` seconds: where they will be by then, and a brake in front of them that comes to nothing as they come to a stop. */
export function landing(speed: number, left: number, leg: number): number {
  const then = speed * Math.exp(-DRIVEN.drag * left)
  return speed * carry(left) + Math.min(DRIVEN.ahead * leg, (then * DRIVEN.stand) / 2)
}

/** How far over the ground a step is after the share `p` of its time: up first, then over, then down. */
export function over(p: number): number {
  const u = clamp01((p - 0.1) / 0.82)
  return u * u * (3 - 2 * u)
}

/** ... and how much of its height it has. */
export function lifted(p: number): number {
  const u = 4 * p * (1 - p)
  return u * (2 - u)
}
