// The city's wind, as plain maths. One clock drives cloth, chimes, vanes and clouds; it goes round every `PERIOD`
// seconds with no jump, because everything that swings does so a whole number of times in it.
export const WIND = {
  /** where it blows to, in the city's own frame (unit) */
  x: 0.8,
  z: 0.6,
  period: 120,
  /** swings per period */
  gust: 13,
  gust2: 31,
  flutter: 96,
  ripple: 141,
  chime: 47,
  /** a cloud crosses its stretch this many times a period, at least and at most */
  driftMin: 1,
  driftMax: 2,
} as const

const TAU = Math.PI * 2

/** Angular speed (rad/s) of something that swings `times` a period. */
export const omega = (times: number): number => (times * TAU) / WIND.period

export function stepClock(time: number, dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return time
  return (time + Math.min(dt, 1)) % WIND.period
}

/** How strong the wind is at a place, about 0.45 .. 1.3. The cloth shader does the same sum. */
export function gustAt(x: number, z: number, time: number): number {
  const ph = x * 0.055 + z * 0.041
  return 0.85 + 0.28 * Math.sin(time * omega(WIND.gust) - ph) + 0.14 * Math.sin(time * omega(WIND.gust2) - ph * 2.3)
}

/** How fast a vane's cups turn (rad/s). */
export function vaneSpeed(x: number, z: number, time: number, wind: number): number {
  return 2.6 * gustAt(x, z, time) * wind
}

/** Which way a vane's arrow points: into the wind, hunting a little. */
export function vaneYaw(x: number, z: number, time: number, wind: number): number {
  const swing = 0.16 * Math.sin(time * omega(WIND.gust) + x) + 0.07 * Math.sin(time * omega(WIND.gust2) + z)
  return Math.atan2(-WIND.x, -WIND.z) + swing * Math.min(1.5, wind)
}
