// What hangs on a fighter and how each kind of it moves. Pure data. All angles in radians.
import type { StyleId } from '../terms.ts'

export type StrandKind = 'robe' | 'hem' | 'cloak' | 'sash' | 'hood' | 'hair'

export interface StrandPreset {
  /** how quickly it swings (rad/s), and how soon it is still (share of critical damping) */
  speed: number
  damp: number
  /** swing per m/s2 its own end is pushed, and per m/s of air past it */
  inertia: number
  drag: number
  /** the hardest swing away from the body, INTO it (kept tiny: this is what keeps cloth out of the torso) and sideways */
  out: number
  into: number
  side: number
  /** swing per unit of gravity it falls short of hanging straight (upside down in a flip) */
  sag: number
  /** flutter per m/s of air */
  flutter: number
  /** where its loose end is, from its bone (m): away from the body, and down */
  end: readonly [number, number]
}

export const STRANDS: Record<StrandKind, StrandPreset> = {
  robe: { speed: 10, damp: 0.53, inertia: 0.0045, drag: 0.017, out: 0.2, into: 0.03, side: 0.12, sag: 0.04, flutter: 0.004, end: [0.1, 0.35] },
  hem: { speed: 8, damp: 0.44, inertia: 0.006, drag: 0.034, out: 0.34, into: 0.035, side: 0.2, sag: 0.06, flutter: 0.007, end: [0.1, 0.25] },
  cloak: { speed: 6.5, damp: 0.36, inertia: 0.008, drag: 0.06, out: 0.7, into: 0.03, side: 0.25, sag: 0.1, flutter: 0.01, end: [0.1, 0.8] },
  sash: { speed: 9, damp: 0.38, inertia: 0.011, drag: 0.06, out: 0.75, into: 0.05, side: 0.5, sag: 0.12, flutter: 0.016, end: [0.05, 0.4] },
  hood: { speed: 13, damp: 0.5, inertia: 0.0016, drag: 0.006, out: 0.07, into: 0.015, side: 0.05, sag: 0.012, flutter: 0.0015, end: [0.1, 0.1] },
  hair: { speed: 15, damp: 0.44, inertia: 0.005, drag: 0.013, out: 0.24, into: 0.05, side: 0.2, sag: 0.05, flutter: 0.006, end: [0.09, 0.06] },
}

/** How each style's own air stirs its cloth while it stands: m/s of it, how much of that turns round, waves a second, lift. */
export interface Breeze {
  calm: number
  swirl: number
  rate: number
  rise: number
  /** its cloth is heavier (above 1) or lighter */
  weight: number
}
export const BREEZE: Record<StyleId, Breeze> = {
  flame: { calm: 0.5, swirl: 0.5, rate: 1.9, rise: 0.7, weight: 1 },
  tide: { calm: 0.6, swirl: 0.6, rate: 0.55, rise: 0.1, weight: 1.08 },
  stone: { calm: 0.25, swirl: 0.2, rate: 0.4, rise: 0, weight: 1.3 },
  gale: { calm: 1.1, swirl: 1.3, rate: 0.9, rise: 0.4, weight: 0.8 },
}

export const MOTION = {
  /** the end's speed is taken over this long (s): a frame's jitter is no push */
  ease: 0.04,
  /** the hardest push it feels (m/s2) */
  pushMost: 60,
  /** the share of a push up along the cloth that flares it out */
  flare: 0.5,
  /** put somewhere else, not carried there: further than this (m), and this much more per second of the frame (m/s) */
  leap: 1.5,
  leapSpeed: 30,
  /** a longer frame than this (s) is a pause: the cloth starts again at rest */
  pause: 0.3,
} as const

/** The style's own air at time `t` for a strand at `place` (radians round the body): [x, up, z] m/s. */
export function breezeAt(style: StyleId, t: number, place: number, out: number[] | Float32Array): void {
  const b = BREEZE[style]
  const w = t * b.rate * Math.PI * 2
  const pulse = 0.65 + 0.35 * Math.sin(w * 0.37 + place * 0.5)
  out[0] = pulse * (b.calm * Math.sin(w * 0.21) + b.swirl * Math.cos(w + place))
  out[1] = pulse * b.rise * (0.6 + 0.4 * Math.sin(w * 1.7 + place * 2))
  out[2] = pulse * (b.calm * Math.cos(w * 0.17) + b.swirl * Math.sin(w + place))
}
