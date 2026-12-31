// What the faces of a decided fight do, by the second of the figure the body is in. Pure numbers.
import { clamp01, ramp } from '../../game/motion-math.ts'

export const FACES = {
  /** the beaten fighter opens their eyes while the hand pushes off the ground (s into the figure) */
  wake: [0.25, 0.85],
  /** the strain of getting up: until it is all there (s), and how long before the last key it begins to leave them, and has */
  strain: { in: 0.6, from: 1, to: 0.1 },
  /** what the strain does to the face at its height */
  spent: { lid: 0.42, lower: 0.35, knit: 0.75, inner: 0.55, stretch: 0.4, pitch: -0.05 },
  /** what stays once they have gathered themselves: a grave face, the lips together, and no smile */
  grave: { inner: 0.4, knit: 0.12, press: 0.45 },
  /** how far the mouth opens for a breath: at its end in, at its end out */
  mouth: [0.1, 0.42],
  /** s before the last key of the salute in which the winner's smile begins: its own way in takes about as long */
  smile: 0.9,
} as const

/** The beaten fighter's eyes: 1 = shut as they fell .. 0 = open. */
export const shutAt = (t: number): number => 1 - ramp(t, FACES.wake[0], FACES.wake[1])

/** How hard it is for them, 0..1; `end`: when the figure's last key is (s). */
export const strainAt = (t: number, end: number): number =>
  clamp01(t / FACES.strain.in) * (1 - ramp(t, end - FACES.strain.from, end - FACES.strain.to))

/** Does the winner smile yet? The flourish before it has a set face. */
export const smilesAt = (t: number, end: number): boolean => t >= end - FACES.smile

/** How far a spent fighter's mouth is open; `phase`: the body's own breath (radians, its sine up = in). */
export const mouthAt = (strain: number, phase: number): number =>
  strain * (FACES.mouth[0] + (FACES.mouth[1] - FACES.mouth[0]) * (0.5 - 0.5 * Math.sin(phase)))
