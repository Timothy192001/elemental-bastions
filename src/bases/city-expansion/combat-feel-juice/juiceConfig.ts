// Every number of the combat feel: how far the camera trembles, how the ribbons behind hands and feet look, how the
// sparks fly. Pure.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

export type JuiceTier = 'low' | 'medium' | 'high'

/** What a shader is told a faction is: its place in `FACTION_IDS` (stone 0, flame 1, gale 2, tide 3). */
export const factionIndex = (f: FactionId): number => FACTION_IDS.indexOf(f)

export type ImpactKind = 'cannon' | 'gate' | 'slam' | 'finisher' | 'strike'

export interface ImpactSpec {
  /** Trauma up close (0 = the camera never moves); whole within `near` m of the camera, none past `far`. */
  shake: number
  near: number
  far: number
  /** Sparks on High, and how big and how fast they are against a strike's. */
  sparks: number
  size: number
  speed: number
  /** Further from the camera than this (m) no sparks are made. */
  seen: number
}

export const IMPACTS: Readonly<Record<ImpactKind, ImpactSpec>> = {
  /** a wall cannon's shot goes off, or lands */
  cannon: { shake: 0.45, near: 8, far: 45, sparks: 22, size: 1.7, speed: 1.35, seen: 70 },
  /** a ram, a boulder or an element on the gate */
  gate: { shake: 0.6, near: 8, far: 55, sparks: 28, size: 1.9, speed: 1.45, seen: 80 },
  /** a heavy elemental slam */
  slam: { shake: 0.55, near: 6, far: 35, sparks: 24, size: 1.5, speed: 1.25, seen: 50 },
  /** blows never shake the camera: the game's own hit-feel answers for them */
  finisher: { shake: 0, near: 0, far: 0, sparks: 16, size: 1.25, speed: 1.15, seen: 34 },
  strike: { shake: 0, near: 0, far: 0, sparks: 9, size: 1, speed: 1, seen: 34 },
}

export const SHAKE = {
  /** Trauma dies away at this rate (1/s); the tremble is trauma squared, so it dies twice as fast. */
  damp: 5,
  /** The tremble eases in at this rate (1/s): no jolt within a single frame. */
  rise: 45,
  /** Under this much trauma the camera is still. */
  still: 0.03,
  /** Trauma never passes `most`; a shock on top of another adds only this share of the smaller one. */
  most: 0.7,
  stack: 0.3,
  /** Shocks in a row tell less and less (a battery of cannons is not an earthquake); `rest` 1/s forgets them. */
  tire: 1,
  rest: 0.5,
  /** How far it turns at a tremble of 1 (degrees), and how often a second. The camera only turns, never moves. */
  pitch: 2.4,
  yaw: 1.6,
  roll: 0.8,
  hz: [6.7, 10.9],
} as const

/** The hands and feet, in the order of the game's own `CaptainAnimator.limbEnd`. */
export type Limb = 'foot_l' | 'foot_r' | 'hand_l' | 'hand_r'
export const LIMBS: readonly Limb[] = ['foot_l', 'foot_r', 'hand_l', 'hand_r']

export type TrailMove = 'backflip' | 'sideflip' | 'finisher'

export const TRAIL = {
  /** Fighters with ribbons at once. On Low a flip trails the feet only. */
  fighters: { low: 2, medium: 4, high: 6 } as Readonly<Record<JuiceTier, number>>,
  /** Places kept per ribbon, the least time between two (s), and pieces drawn from one to the next. */
  samples: 26,
  every: 1 / 75,
  between: 2,
  /** How long a place shows (s), and the width there (m). */
  life: { stone: 0.3, flame: 0.26, gale: 0.24, tide: 0.32 } as Readonly<Record<FactionId, number>>,
  width: { foot: 0.11, hand: 0.075 },
  /** A finisher's one limb leaves a broader ribbon. */
  finisher: 1.5,
  alpha: 0.56,
  /** A limb slower than the first (m/s) leaves nothing, from the second on the whole ribbon. */
  speed: [1.2, 4],
  /** A limb that is this far off in one frame (m) was put there: the ribbon starts again. */
  jump: 2.5,
  /** Not fed for this long (s): the move is over, whatever happened to the fighter. */
  lost: 0.25,
} as const

export interface SparkSpec {
  /** m/s, and how wide they spread about the way of the blow (0 = a line, 1 = all round) */
  speed: number
  spread: number
  /** air drag (1/s), fall (m/s2) */
  drag: number
  fall: number
  life: number
  size: number
}

export const SPARKS: Readonly<Record<FactionId, SparkSpec>> = {
  stone: { speed: 5, spread: 0.75, drag: 1.6, fall: 13, life: 0.6, size: 0.055 },
  flame: { speed: 7.5, spread: 0.6, drag: 4, fall: 5, life: 0.42, size: 0.03 },
  gale: { speed: 9, spread: 0.5, drag: 6, fall: 0, life: 0.3, size: 0.026 },
  tide: { speed: 5.5, spread: 0.65, drag: 2.2, fall: 11, life: 0.5, size: 0.045 },
}

export const SPARK_POOL = {
  /** Sparks alive at once, for everybody together, and the share of a burst that is made. */
  room: { low: 96, medium: 192, high: 320 } as Readonly<Record<JuiceTier, number>>,
  share: { low: 0.45, medium: 0.7, high: 1 } as Readonly<Record<JuiceTier, number>>,
  /** Bursts a frame; past it only the player's own are made. */
  bursts: { low: 3, medium: 5, high: 8 } as Readonly<Record<JuiceTier, number>>,
  /** The flash at the middle of a burst: seconds, and its radius against a spark's size. */
  flash: { life: 0.1, size: 7 },
} as const

/** Whole up to `near`, gone at `far`, eased in between. */
export function nearness(d: number, near: number, far: number): number {
  if (!(d < far)) return 0
  if (d <= near) return 1
  const u = (far - d) / (far - near)
  return u * u * (3 - 2 * u)
}
