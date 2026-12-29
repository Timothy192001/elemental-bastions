// How a soldier of a base siege answers a blow: every number, and the pure sums. Looks only.
import type { HitSide } from '../../game/react.ts'

export const REACTS = {
  /** A blow that leaves them standing tips the body away from it and lets it swing back: radians at no weight and for each
   *  unit of weight (hurt.ts: 1 staggers), the most there is, and the spring (rad/s, share of critical damping). */
  lean: { least: 0.09, weight: 0.15, most: 0.42, spring: 15, damp: 0.5 },
  /** Inside the walls nobody is moved by a blow: the boots give this far for each radian of the lean (m). */
  give: 0.9,
  /** Somebody who falls turns so that the body goes down the way the blow went: over `time` s, at most `least` rad for a
   *  shove of nothing and half a turn from `full` m/s on. No two quite alike: up to `stray` rad more or less. */
  turn: { time: 0.2, least: 1.2, full: 10, stray: 0.22 },
  /** Off the ground: from a shove of `from` m/s on, `per` m for each m/s more, `most` m at most; then once more, `bounce` of
   *  it. How far they go is the siege's own (soldier.ts: a shove wears off at 3.2 a second). */
  hop: { from: 4, per: 0.08, most: 0.85, bounce: 0.13, fall: 9.81 },
  /** In the air the body is laid back along its way: this far (rad) by the time it is down, for the recorded fall stands
   *  upright for its first half second. The middle of the body (`middle` m up) keeps to its way, `keep` of the way. */
  lay: { most: 1.4, middle: 0.9, keep: 0.6 },
  /** The same for those who fall inside, where the siege knows of no shove: how fast it wears off, the most (m/s). */
  slide: { fade: 3.2, most: 14, still: 0.3 },
  /** A blow counts as what felled somebody for this long (s). */
  recent: 0.3,
  /** Below this shove (m/s) its direction says little, and the side they were struck from is taken. */
  aimed: 1.5,
} as const

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))
/** An angle between minus and plus half a turn. */
export const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI

/** How far a blow of this weight tips somebody, rad. */
export const leanFor = (weight: number): number => Math.min(REACTS.lean.most, REACTS.lean.least + REACTS.lean.weight * Math.max(0, weight))

/** The speed (rad/s) that takes a resting spring `lean` far: an under-damped spring's first peak. */
export function kickFor(lean: number): number {
  const { spring: w, damp: z } = REACTS.lean
  const r = Math.sqrt(1 - z * z)
  return lean * w * Math.exp((z / r) * Math.acos(z))
}

/** How high somebody goes who is sent off at `speed` m/s, and how long they are up (s). */
export const hopHigh = (speed: number): number => clamp((speed - REACTS.hop.from) * REACTS.hop.per, 0, REACTS.hop.most)
export const hopTime = (high: number): number => 2 * Math.sqrt((2 * high) / REACTS.hop.fall)

/** Height over the ground `t` s after the blow. */
export function hopAt(high: number, t: number): number {
  if (high <= 0 || t <= 0) return 0
  const first = hopTime(high)
  if (t < first) return (4 * high * t * (first - t)) / (first * first)
  const low = high * REACTS.hop.bounce
  const second = hopTime(low)
  const u = t - first
  return u < second ? (4 * low * u * (second - u)) / (second * second) : 0
}

/** What is missing `t` s after the blow for a body to lie as it should there, when the fall that plays has it at `now` rad. */
export function layAt(high: number, t: number, now: number): number {
  if (high <= 0) return 0
  const want = REACTS.lay.most * smooth(t / hopTime(high)) * clamp(high / 0.4, 0, 1)
  return Math.max(0, want - now)
}

/** The way a blow went (a yaw), from the side it came from on somebody who faces `yaw`. */
export const awayFrom = (side: HitSide, yaw: number): number => yaw + (side === 'front' ? Math.PI : side === 'back' ? 0 : side === 'left' ? -Math.PI / 2 : Math.PI / 2)

/**
 * How far to turn somebody who faces `yaw` and whose body falls toward `lie` (from their own front), so that it goes down
 * toward `away`. A light blow only turns them part of the way.
 */
export function turnFor(yaw: number, lie: number, away: number, speed: number, own: number): number {
  const { least, full, stray } = REACTS.turn
  const most = least + (Math.PI - least) * clamp(speed / full, 0, 1)
  return clamp(wrap(away - lie - yaw + (own - 0.5) * 2 * stray), -most, most)
}
