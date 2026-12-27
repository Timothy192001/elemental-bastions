// How one way of moving is handed over to the next: every number, and the one curve that does it. Pure: no DOM, no three.js,
// and nothing is made in a tick.

export const BLEND = {
  /** seconds the arms and the trunk take from a run into a cast (never past its strike), and out of it into the run again */
  into: 0.17,
  out: 0.26,
  /** A leg in the air is short of time, the next step waits for it: a spring brings it back (its time, s). With the ball of
   *  the foot this low (m) it only keeps to the limits below, for it is about to be set down; from the second on all of it
   *  is handed over. One that is soon down has less time, and a boot that is down is where the stride wants it at once, or
   *  it would slide (s). */
  leg: 0.036,
  low: [0.1, 0.28],
  soon: 0.018,
  land: 0.014,
  /** ... and an arm, which nothing waits for */
  loose: 0.075,
  /** the least time any of it takes (s): a strike that comes nearly at once */
  least: 0.05,
  /** a clip under way to its strike may be played so many times as fast as made (`DRIVE.pace` in motion-drive.ts) */
  hurry: 1.7,
  /** what a limb takes along of the speed it had is at most this (radians a second) */
  carry: 12,
  /** What the hips are too high or too low by goes by a spring as well (its time, s); the feet stay where they are. */
  hips: 0.05,
  /** No settled run turns a limb or lifts the hips faster than this: whatever does is a layer that comes in at once, and what
   *  is too much of it follows by the spring. In degrees a second, with the most measured on all five fighters at 30, 60 and
   *  120 frames a second up to 9.4 m/s: thigh (1240), upper arm (1014), forearm (732). The shin's (1680 at 5.15 m/s, 2260 at
   *  9.4) goes up from the first speed (m/s) by so much a m/s. The hips' in leg lengths a second (4.3). */
  thigh: 1400,
  shin: { base: 1800, from: 5.15, more: 165 },
  arm: 1150,
  forearm: 850,
  rise: 4.8,
  /** Shoulders against the knees while a cast has the chest and the legs run on under it: the most (radians), from and to
   *  which speed (m/s), and how quickly it comes and goes (s) */
  turn: { most: 0.22, speed: [2, 3.4], ease: 0.12 },
  /** ... but none of it round the strike: gone so long before it, and back so long after (clip seconds) */
  aim: { gone: 0.07, from: 0.22, till: 0.08, back: 0.26 },
  /** longer than this between two pictures is no movement to carry on (s) */
  gap: 0.15,
} as const

const RAD = Math.PI / 180

/** What a body does, as far as a hand-over goes: 1 = its legs carry it, 2 = a cast or a blow has the chest, 0 = anything else. */
export function kindOf(state: string): 0 | 1 | 2 {
  if (state === 'loco' || state === 'idle' || state === 'start' || state === 'stop' || state === 'pivot') return 1
  return state.startsWith('move:') ? 2 : 0
}

/** The fastest a limb goes by running, at `v` m/s (radians a second). `limb`: 0 thigh, 1 shin, 2 upper arm, 3 forearm. */
export function limit(limb: number, v: number): number {
  const { base, from, more } = BLEND.shin
  return (limb === 0 ? BLEND.thigh : limb === 2 ? BLEND.arm : limb === 3 ? BLEND.forearm : v > from ? base + (v - from) * more : base) * RAD
}

/** What is left at `u` (0..1 of the time) of the way there was to go: 1 to 0, level at both ends. */
export const left = (u: number): number => (u >= 1 ? 0 : (1 + 2 * u) * (1 - u) * (1 - u))
/** ... and what a limb's own speed adds to it, in times the whole takes: 0 at both ends. */
export const swing = (u: number): number => (u >= 1 ? 0 : u * (1 - u) * (1 - u))

/** Seconds from a run into a cast whose strike is `ahead` seconds of its clip away (0 or less: it has none, or it is past). */
export function intoTime(ahead: number): number {
  if (ahead <= 0) return BLEND.into
  const t = ahead / BLEND.hurry
  return t < BLEND.least ? BLEND.least : t < BLEND.into ? t : BLEND.into
}

/** How much of the counter-turn a cast leaves free `t` seconds into a clip that strikes at `strike` (0: it never does). */
export function freeOfAim(t: number, strike: number): number {
  if (strike <= 0) return 1
  const { gone, from, till, back } = BLEND.aim
  const d = t - strike
  const u = d < 0 ? (-d - gone) / (from - gone) : (d - till) / (back - till)
  return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u)
}
