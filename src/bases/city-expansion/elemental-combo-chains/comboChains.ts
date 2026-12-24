// The four elemental chains as numbers (pure: no DOM, no three.js). Three karate strikes each; the third is the finisher.
//
// A strike is a recorded clip of the game's motion library, shown so that its own blow (the clip's `mark`) lands exactly
// `hitAt` seconds after the strike began. Damage and knockback are multipliers on the fighter's own, as in combo.ts.
import type { FactionId } from '../../core/index.ts'

export interface ChainStrike {
  name: string
  /** a role or an extra of the motion library (motion-roles.ts), and the effect mark in it that is the blow */
  clip: string
  mark: string
  /** what plays where an export brings no such extra */
  orElse: string
  /** what strikes, for whoever hangs a trail or a sound on it */
  limb: 'hand_l' | 'hand_r' | 'foot_l' | 'foot_r'
  /** seconds: the blow lands · the next strike may take over from here · the strike is over · the chain is forgotten */
  hitAt: number
  linkFrom: number
  dur: number
  linkTo: number
  damage: number
  knock: number
  /** metres ahead, and the cosine a foe must be inside (1 = dead ahead, 0 = the front half). A finisher's are in FINISHERS */
  reach: number
  minDot: number
  /** seconds the world holds when it lands on somebody */
  stop: number
}

export const CHAIN = {
  /** strikes in a chain; the last is the finisher */
  length: 3,
  /** a press that comes too early is kept this long (s) */
  buffer: 0.22,
  /** after a finisher, before a new chain may begin (s) */
  rest: 0.18,
} as const

/** Out of a flip and into a strike. */
export const FLIP_CANCEL = {
  /** the body is this far round (share of the turn): the eyes are on the target and the feet are under it */
  turned: 0.86,
  /** the flip is over but the strike may still be asked for as one (s) */
  after: 0.24,
  /** the flip has wound the body up already: the strike starts this far in (s) */
  lead: 0.06,
  /** a flip stands for the chain's opener: the first strike out of one is this (0 = the first) */
  enter: 1,
} as const

const S = (name: string, clip: string, mark: string, orElse: string, limb: ChainStrike['limb'], hitAt: number, linkFrom: number, dur: number, damage: number, more: Partial<ChainStrike> = {}): ChainStrike => ({
  name, clip, mark, orElse, limb, hitAt, linkFrom, dur, linkTo: dur + 0.3, damage, knock: 1, reach: 2.3, minDot: 0.32, stop: 0.035, ...more,
})
const END = { linkFrom: Infinity, linkTo: 0, stop: 0.11, minDot: 0.1 }

export const CHAINS: Readonly<Record<FactionId, readonly ChainStrike[]>> = {
  // quick and forward: straight punch, roundhouse, and a rising arm that opens a crescent of fire
  flame: [
    S('Kindling Fist', 'fire.jab.l', 'fire_jab', 'fire.jab.l', 'hand_l', 0.17, 0.27, 0.44, 0.85),
    S('Brand Roundhouse', 'fire.roundhouse', 'fire_kick', 'fire.kick', 'foot_r', 0.28, 0.5, 0.66, 1.05, { reach: 2.6, minDot: 0, stop: 0.05 }),
    S('Ember Crescent', 'fire.arc.r', 'fire_arc', 'fire.arc.r', 'hand_r', 0.32, 0, 0.78, 1.8, { ...END, knock: 1.6 }),
  ],
  // round and unbroken: every strike begins where the last one ended
  tide: [
    S('Current Palm', 'water.whip.1', 'whip', 'water.whip.1', 'hand_r', 0.2, 0.29, 0.5, 0.85, { minDot: 0.15 }),
    S('Undertow Sweep', 'water.whip.3', 'whip', 'water.whip.3', 'hand_r', 0.24, 0.35, 0.58, 1, { minDot: 0, reach: 2.6 }),
    S('Breaker Lash', 'water.whip.4', 'crack', 'water.whip.4', 'hand_r', 0.4, 0, 0.88, 1.7, { ...END, knock: 1.7 }),
  ],
  // slow, low and heavy: hook, uppercut, and a stamp that brings the bedrock up
  stone: [
    S('Quarry Hook', 'earth.gauntlets.hook', 'hook', 'earth.gauntlets.hook', 'hand_l', 0.24, 0.35, 0.58, 1, { minDot: 0.1 }),
    S('Lodestone Rise', 'earth.gauntlets.uppercut', 'uppercut', 'earth.gauntlets.uppercut', 'hand_r', 0.28, 0.41, 0.64, 1.15, { knock: 1.2, stop: 0.05 }),
    S('Bedrock Surge', 'earth.pillar', 'pillar', 'earth.pillar', 'foot_r', 0.46, 0, 1.02, 2, { ...END, knock: 2.2 }),
  ],
  // light and fast: a cutting palm, a snap kick, and both palms behind a cyclone
  gale: [
    S('Feather Cut', 'air.volley', 'wind_blade', 'air.blade', 'hand_r', 0.17, 0.23, 0.4, 0.75),
    S('Snapping Reed', 'air.snap', 'wind_kick', 'fire.kick', 'foot_r', 0.24, 0.43, 0.58, 0.95, { reach: 2.7, minDot: 0.4, stop: 0.05 }),
    S('Cyclone Palm', 'air.push', 'gale', 'air.push', 'hand_r', 0.38, 0, 0.82, 1.6, { ...END, knock: 2 }),
  ],
}

export interface FinisherShape {
  /** how far from the fighter it goes (m), and how wide it is to each side where it has got to (m): near, far */
  reach: number
  half: readonly [number, number]
  /** seconds it takes to get there, and until the last of it is gone */
  run: number
  life: number
}

/** Where each finisher is at each moment. The effects are drawn from this and `finisherHits` reads it: what is seen is what hits. */
export const FINISHERS: Readonly<Record<FactionId, FinisherShape>> = {
  flame: { reach: 5.2, half: [0.9, 2.2], run: 0.42, life: 0.75 },
  tide: { reach: 5.6, half: [1.1, 1.9], run: 0.62, life: 1.2 },
  stone: { reach: 5.4, half: [0.7, 1.5], run: 0.36, life: 1.9 },
  gale: { reach: 6, half: [0.6, 1.5], run: 0.5, life: 0.95 },
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)

/** How far its front has gone, `age` seconds after the blow (m): off the mark at once, slowing toward the end. */
export function finisherFront(f: FactionId, age: number): number {
  const u = clamp01(age / FINISHERS[f].run)
  return FINISHERS[f].reach * (1 - (1 - u) ** (f === 'stone' ? 1.25 : 1.7))
}

/** Half its width, `along` metres out. */
export function finisherHalf(f: FactionId, along: number): number {
  const { half, reach } = FINISHERS[f]
  return half[0] + (half[1] - half[0]) * clamp01(along / reach)
}

/**
 * Has the front passed over (dx, dz) between `was` and `age`? (From the fighter, in the world; `yaw` as everywhere: 0 faces
 * +Z. `radius` is the foe's.) Ask once a tick from `was` = -1 on: each place is passed exactly once.
 */
export function finisherHits(f: FactionId, yaw: number, dx: number, dz: number, was: number, age: number, radius = 0.4): boolean {
  if (was >= age) return false
  const s = Math.sin(yaw), c = Math.cos(yaw)
  const along = dx * s + dz * c
  const across = Math.abs(dx * c - dz * s)
  if (along < -radius || across > finisherHalf(f, along) + radius) return false
  const near = Math.max(0, along - radius)
  return near <= finisherFront(f, age) && (was < 0 || near > finisherFront(f, was))
}

/** Is a foe at (dx, dz) inside strike `s`? For the first two of a chain; a finisher goes by `finisherHits`. */
export function strikeHits(s: ChainStrike, yaw: number, dx: number, dz: number, radius = 0.4): boolean {
  const d = Math.hypot(dx, dz)
  if (d <= radius) return true
  return d - radius <= s.reach && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d >= s.minDot
}
