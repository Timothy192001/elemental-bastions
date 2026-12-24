// How a Siege Champion stands and moves: its proportions, its key poses, and the solver that turns a pose into the place
// of every bone. Three's maths only, no scene. Everything is in the boss's own frame: +z before it, +x to its left.
//
// A pose says where the hands and feet are; knees and elbows follow (two-bone IK), so feet stay on the ground they stand
// on, a weapon in two hands stays in both, and a weapon never goes through the ground.
import { Quaternion, Vector3 } from 'three'
import { clamp, type FactionId } from '../../core/index.ts'
import type { BossState } from './bossAttackPatterns.ts'
import { SIEGE_BOSSES } from './bossConfig.ts'

export const BONES = [
  'pelvis', 'belly', 'chest', 'head',
  'upperR', 'foreR', 'handR', 'upperL', 'foreL', 'handL',
  'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL',
  'pauldronR', 'pauldronL', 'tassetR', 'tassetL',
  'weapon', 'cape0', 'cape1', 'cape2', 'cape3', 'skirtF', 'skirtB', 'halo', 'shield',
] as const
export type BoneId = (typeof BONES)[number]
export const BONE = Object.fromEntries(BONES.map((b, i) => [b, i])) as Readonly<Record<BoneId, number>>

export interface Frame {
  hipX: number; hipY: number; thigh: number; shin: number
  belly: number; chest: number
  shX: number; shY: number; shZ: number; upper: number; fore: number
  neckY: number; neckZ: number
  /** Feet: how far apart to each side, and how far the left one is before the right. */
  stand: number; lead: number
  /** From the grip to the weapon's two ends, and how far along it the second hand holds. */
  tip: number; butt: number; second: number
  /** Where the cape hangs from, and how long it is (0: none). */
  capeY: number; capeZ: number; cape: number
}

export const FRAMES: Readonly<Record<FactionId, Frame>> = {
  tide: { hipX: 0.33, hipY: 2.5, thigh: 1.12, shin: 1.08, belly: 2.75, chest: 3.12, shX: 0.8, shY: 4.02, shZ: 0, upper: 0.98, fore: 0.92, neckY: 4.28, neckZ: 0.02, stand: 0.52, lead: 0.5, tip: 2.75, butt: 2.35, second: -0.9, capeY: 4.0, capeZ: -0.52, cape: 3.1 },
  stone: { hipX: 0.46, hipY: 1.85, thigh: 0.8, shin: 0.75, belly: 2.05, chest: 2.4, shX: 1.3, shY: 3.42, shZ: 0.1, upper: 1.12, fore: 1.1, neckY: 3.5, neckZ: 0.5, stand: 0.82, lead: 0.3, tip: 0, butt: 0, second: 0, capeY: 0, capeZ: 0, cape: 0 },
  flame: { hipX: 0.36, hipY: 2.36, thigh: 1.05, shin: 1.0, belly: 2.6, chest: 2.96, shX: 0.9, shY: 3.86, shZ: 0, upper: 0.96, fore: 0.9, neckY: 4.1, neckZ: 0.06, stand: 0.62, lead: 0.7, tip: 3.5, butt: 0.75, second: -0.48, capeY: 3.86, capeZ: -0.56, cape: 2.9 },
  gale: { hipX: 0.27, hipY: 2.55, thigh: 1.16, shin: 1.1, belly: 2.78, chest: 3.14, shX: 0.66, shY: 4.0, shZ: 0, upper: 0.96, fore: 0.92, neckY: 4.24, neckZ: 0.02, stand: 0.44, lead: 0.75, tip: 2.5, butt: 2.3, second: -0.8, capeY: 3.95, capeZ: -0.36, cape: 2.7 },
}

/** A body's joints at rest: arms and legs straight down. */
export function restJoints(f: Frame): Vector3[] {
  const knee = f.hipY - f.thigh
  const ankle = knee - f.shin
  const elbow = f.shY - f.upper
  const at: Record<BoneId, [number, number, number]> = {
    pelvis: [0, f.hipY, 0], belly: [0, f.belly, 0], chest: [0, f.chest, 0], head: [0, f.neckY, f.neckZ],
    upperR: [-f.shX, f.shY, f.shZ], foreR: [-f.shX, elbow, f.shZ], handR: [-f.shX, elbow - f.fore, f.shZ],
    upperL: [f.shX, f.shY, f.shZ], foreL: [f.shX, elbow, f.shZ], handL: [f.shX, elbow - f.fore, f.shZ],
    thighR: [-f.hipX, f.hipY, 0], shinR: [-f.hipX, knee, 0], footR: [-f.hipX, ankle, 0],
    thighL: [f.hipX, f.hipY, 0], shinL: [f.hipX, knee, 0], footL: [f.hipX, ankle, 0],
    pauldronR: [-f.shX, f.shY, f.shZ], pauldronL: [f.shX, f.shY, f.shZ],
    tassetR: [-f.hipX, f.hipY, 0], tassetL: [f.hipX, f.hipY, 0],
    weapon: [0, 0, 0],
    cape0: [0, f.capeY, f.capeZ], cape1: [0, f.capeY - f.cape * 0.25, f.capeZ], cape2: [0, f.capeY - f.cape * 0.5, f.capeZ], cape3: [0, f.capeY - f.cape * 0.75, f.capeZ],
    skirtF: [0, f.hipY + 0.1, 0.3], skirtB: [0, f.hipY + 0.1, -0.3],
    halo: [0, f.chest + 0.7, -0.6],
    shield: [f.shX, elbow - f.fore * 0.55, f.shZ],
  }
  return BONES.map((b) => new Vector3(...at[b]))
}

type V3 = readonly [number, number, number]
type Arm = readonly [out: number, up: number, ahead: number, reach: number]

/** Angles in radians (pitch: + bows forward; yaw: + turns to its left), distances in metres. */
export interface Pose {
  /** Hips: up / down, forward, pitch, yaw. */
  hips: readonly [number, number, number, number]
  /** Chest against the hips: pitch, yaw, roll. */
  chest: V3
  /** Where it looks: pitch, yaw. */
  look: readonly [number, number]
  /** From the shoulder toward the hand, and how much of the arm's length that is. `out` is away from the body. */
  right: Arm
  left: Arm
  /** The way the weapon points. */
  weapon: V3
  /** 0..1: the left hand is on the weapon; the blade lies flat for a level sweep. */
  both: number
  flat: number
  /** Feet from where they stand: out, ahead, up. */
  footR: V3
  footL: V3
}

const SIZE = 30
const LAYOUT: readonly [keyof Pose, number][] = [['hips', 4], ['chest', 3], ['look', 2], ['right', 4], ['left', 4], ['weapon', 3], ['both', 1], ['flat', 1], ['footR', 3], ['footL', 3]]
const AT = { hips: 0, chest: 4, look: 7, right: 9, left: 13, weapon: 17, both: 20, flat: 21, footR: 22, footL: 25 } as const

function write(out: Float32Array, p: Partial<Pose>): void {
  for (const [key, n] of LAYOUT) {
    const v = p[key]
    if (v === undefined) continue
    if (typeof v === 'number') out[AT[key]] = v
    else for (let i = 0; i < n; i++) out[AT[key] + i] = v[i]
  }
}

/** `at`: 0 the wind-up begins, 1 the blow lands, 2 it is back on its guard. `ease`: above 1 it starts slow and comes in fast. */
interface Key extends Partial<Pose> { at: number; ease?: number }

const NONE: V3 = [0, 0, 0]
const GUARD: Readonly<Record<FactionId, Pose>> = {
  tide: { hips: [-0.16, 0, 0.02, 0.18], chest: [0.05, 0.05, 0], look: [0.08, 0], right: [0.5, -0.8, 0.42, 0.82], left: [0.05, -0.62, 0.75, 0.66], weapon: [-0.05, 1, 0.08], both: 0, flat: 0, footR: NONE, footL: NONE },
  stone: { hips: [-0.16, 0, 0.16, 0], chest: [0.3, 0, 0], look: [0.1, 0], right: [0.42, -0.86, 0.34, 0.92], left: [0.42, -0.86, 0.34, 0.92], weapon: [0, 1, 0], both: 0, flat: 0, footR: NONE, footL: NONE },
  flame: { hips: [-0.2, 0, 0.05, 0.3], chest: [0.12, -0.12, 0], look: [0.08, 0], right: [-0.38, -0.62, 0.62, 0.72], left: [-0.3, -0.7, 0.6, 0.7], weapon: [0.12, 0.62, 0.72], both: 1, flat: 0, footR: NONE, footL: NONE },
  gale: { hips: [-0.2, 0, 0.02, 0.4], chest: [0.04, 0, 0], look: [0.05, 0], right: [0.62, -0.66, -0.1, 0.84], left: [-0.1, -0.2, 0.95, 0.78], weapon: [-0.25, 0.95, 0.3], both: 0, flat: 0, footR: NONE, footL: NONE },
}

const OVERHEAD: Partial<Pose> = { hips: [-0.02, -0.12, -0.1, -0.1], chest: [-0.24, -0.1, 0], look: [-0.05, 0] }
const DOWN: Partial<Pose> = { hips: [-0.62, 0.28, 0.42, 0.05], chest: [0.42, 0.05, 0], look: [0.3, 0] }

const CLIPS: Readonly<Record<string, readonly Key[]>> = {
  // the long axe swung over the head
  'tide-slam': [
    { at: 0.3, hips: [-0.32, -0.05, 0.05, -0.35], chest: [0.05, -0.35, 0], right: [0.55, -0.35, -0.6, 0.8], left: [0, -0.2, 0.9, 0.7], weapon: [-0.4, 0.75, -0.5], both: 0.6 },
    { at: 0.72, ...OVERHEAD, right: [-0.05, 0.93, -0.18, 0.9], left: [-0.1, 0.9, 0.2, 0.8], weapon: [0.05, 0.45, -0.9], both: 1, footL: [0, 0.2, 0.1] },
    { at: 0.86, ...OVERHEAD, right: [-0.05, 0.95, -0.1, 0.92], weapon: [0, 0.35, -0.94], footL: [0, 0.3, 0.18] },
    { at: 1, ease: 2.2, ...DOWN, right: [-0.25, -0.35, 0.92, 0.94], left: [-0.3, -0.5, 0.8, 0.8], weapon: [0, -0.35, 0.94], both: 1, footL: [0, 0.55, 0] },
    { at: 1.55, ...DOWN, right: [-0.25, -0.4, 0.88, 0.9], weapon: [0, -0.35, 0.94], footL: [0, 0.55, 0] },
  ],
  // the point driven into the ground: the ice runs from it
  'tide-lane': [
    { at: 0.45, hips: [-0.1, -0.2, -0.08, -0.4], chest: [-0.12, -0.3, 0], right: [0.45, 0.65, -0.6, 0.85], left: [-0.1, 0.1, 0.98, 0.9], weapon: [0.1, -0.25, 0.96] },
    { at: 0.84, hips: [-0.06, -0.25, -0.1, -0.45], chest: [-0.16, -0.35, 0], right: [0.4, 0.75, -0.55, 0.9], weapon: [0.1, -0.35, 0.93] },
    { at: 1, ease: 2, hips: [-0.7, 0.35, 0.4, 0.3], chest: [0.35, 0.3, 0], look: [0.05, 0], right: [-0.05, -0.5, 0.85, 0.9], left: [0.6, -0.6, -0.4, 0.8], weapon: [0.05, -0.75, 0.66], footL: [0, 0.6, 0], footR: [0, -0.3, 0] },
    { at: 1.6, hips: [-0.66, 0.35, 0.35, 0.3], chest: [0.3, 0.3, 0], right: [-0.05, -0.5, 0.85, 0.88], weapon: [0.05, -0.75, 0.66], footL: [0, 0.6, 0], footR: [0, -0.3, 0] },
  ],
  // the shaft raised high in both hands and stamped down between its feet
  'tide-ring': [
    { at: 0.35, hips: [-0.4, 0, 0.1, 0], chest: [0.15, 0, 0], look: [0.35, 0], right: [-0.4, -0.55, 0.75, 0.7], weapon: [0, 1, 0.02], both: 1 },
    { at: 0.8, hips: [0.02, -0.05, -0.1, 0], chest: [-0.25, 0, 0], look: [-0.35, 0], right: [-0.42, 0.72, 0.55, 0.9], weapon: [0, 1, 0], both: 1 },
    { at: 0.9, hips: [0.05, -0.05, -0.12, 0], chest: [-0.28, 0, 0], look: [-0.4, 0], right: [-0.42, 0.78, 0.5, 0.94], weapon: [0, 1, 0], both: 1 },
    { at: 1, ease: 2, hips: [-0.55, 0, 0.2, 0], chest: [0.3, 0, 0], look: [0.2, 0], right: [-0.42, -0.5, 0.78, 0.8], weapon: [0, 1, 0.03], both: 1 },
    { at: 1.65, hips: [-0.5, 0, 0.18, 0], chest: [0.26, 0, 0], right: [-0.42, -0.5, 0.78, 0.8], weapon: [0, 1, 0.03], both: 1 },
  ],
  'stone-slam': [
    { at: 0.3, hips: [-0.42, -0.1, 0.25, 0], chest: [0.5, 0, 0], right: [0.6, -0.75, -0.4, 0.95], left: [0.6, -0.75, -0.4, 0.95], look: [0.2, 0] },
    { at: 0.62, hips: [-0.02, -0.15, -0.12, 0], chest: [-0.15, 0, 0], look: [-0.1, 0], right: [0.45, 0.8, 0.35, 0.95], left: [0.45, 0.8, 0.35, 0.95] },
    { at: 0.86, hips: [0, -0.22, -0.22, 0], chest: [-0.28, 0, 0], look: [-0.15, 0], right: [-0.42, 0.88, -0.05, 0.98], left: [-0.42, 0.88, -0.05, 0.98] },
    { at: 1, ease: 2.4, hips: [-0.5, 0.3, 0.55, 0], chest: [0.62, 0, 0], look: [0.35, 0], right: [-0.42, -0.72, 0.62, 1], left: [-0.42, -0.72, 0.62, 1] },
    { at: 1.6, hips: [-0.46, 0.3, 0.52, 0], chest: [0.58, 0, 0], look: [0.3, 0], right: [-0.36, -0.74, 0.6, 1], left: [-0.36, -0.74, 0.6, 1] },
  ],
  'stone-stomp': [
    { at: 0.75, hips: [-0.02, 0, -0.05, 0.2], chest: [0.05, 0.2, -0.16], right: [0.8, -0.3, 0.3, 0.85], left: [0.9, -0.1, -0.2, 0.9], footR: [0.05, 0.75, 0.95] },
    { at: 1, ease: 2, hips: [-0.42, 0.1, 0.22, -0.05], chest: [0.45, -0.1, 0.05], look: [0.25, 0], right: [0.75, -0.65, -0.2, 0.95], left: [0.75, -0.65, 0.1, 0.95], footR: [0.12, 0.42, 0] },
    { at: 1.4, hips: [-0.38, 0.1, 0.2, 0], chest: [0.42, 0, 0], right: [0.7, -0.7, -0.1, 0.95], left: [0.7, -0.7, 0.1, 0.95], footR: [0.12, 0.42, 0] },
  ],
  'stone-rings': [
    { at: 0.4, hips: [-0.05, -0.1, -0.15, 0], chest: [-0.3, 0, 0], look: [-0.4, 0], right: [0.95, 0.25, -0.1, 0.9], left: [0.95, 0.25, -0.1, 0.9] },
    { at: 0.84, hips: [0.02, -0.1, -0.2, 0], chest: [-0.32, 0, 0], look: [-0.35, 0], right: [0.35, 0.94, -0.05, 1], left: [0.35, 0.94, -0.05, 1] },
    { at: 1, ease: 2.2, hips: [-0.62, 0.05, 0.6, 0], chest: [0.68, 0, 0], look: [0.4, 0], right: [0.05, -0.98, 0.2, 1], left: [0.05, -0.98, 0.2, 1] },
    { at: 1.7, hips: [-0.58, 0.05, 0.56, 0], chest: [0.66, 0, 0], look: [0.3, 0], right: [0.05, -0.98, 0.2, 1], left: [0.05, -0.98, 0.2, 1] },
  ],
  'flame-slam': [
    { at: 0.35, hips: [-0.34, -0.1, 0.05, -0.5], chest: [0.02, -0.4, 0], right: [0.1, -0.4, -0.2, 0.55], weapon: [-0.45, 0.5, -0.75] },
    { at: 0.72, ...OVERHEAD, right: [-0.35, 0.92, 0.05, 0.86], weapon: [0.1, 0.35, -0.93], both: 1, footL: [0, 0.2, 0.12] },
    { at: 0.87, ...OVERHEAD, right: [-0.35, 0.94, -0.05, 0.9], weapon: [0.05, 0.15, -0.98], both: 1, footL: [0, 0.3, 0.2] },
    { at: 1, ease: 2.4, ...DOWN, right: [-0.36, -0.45, 0.85, 0.9], weapon: [0, -0.3, 0.95], both: 1, footL: [0, 0.6, 0] },
    { at: 1.6, ...DOWN, right: [-0.36, -0.5, 0.82, 0.88], weapon: [0, -0.3, 0.95], both: 1, footL: [0, 0.6, 0] },
  ],
  'flame-sweep': [
    { at: 0.6, hips: [-0.42, -0.1, 0.12, -0.75], chest: [0.1, -0.7, 0], look: [0.05, 0.1], right: [0.55, -0.3, 0.2, 0.75], weapon: [-0.7, 0.2, -0.7], both: 1, flat: 1 },
    { at: 0.8, hips: [-0.46, -0.12, 0.12, -0.85], chest: [0.1, -0.78, 0], look: [0.05, 0.1], right: [0.6, -0.28, 0.1, 0.78], weapon: [-0.55, 0.15, -0.82], both: 1, flat: 1 },
    { at: 0.95, ease: 1.6, hips: [-0.5, 0.1, 0.18, 0], chest: [0.2, 0, 0], right: [-0.2, -0.35, 0.92, 0.95], weapon: [-0.25, 0.02, 0.97], both: 1, flat: 1, footR: [0, 0.4, 0] },
    { at: 1.04, hips: [-0.48, 0.15, 0.16, 0.7], chest: [0.15, 0.6, 0], right: [-0.7, -0.3, 0.65, 0.85], weapon: [0.92, 0.1, 0.38], both: 1, flat: 1, footR: [0, 0.6, 0] },
    { at: 1.5, hips: [-0.44, 0.15, 0.14, 0.8], chest: [0.12, 0.65, 0], right: [-0.75, -0.3, 0.58, 0.8], weapon: [0.9, 0.2, -0.3], both: 1, flat: 1, footR: [0, 0.6, 0] },
  ],
  'flame-crown': [
    { at: 0.45, hips: [-0.1, 0, -0.05, 0], chest: [-0.1, 0, 0], look: [-0.2, 0], right: [-0.45, 0.4, 0.8, 0.75], weapon: [0, 1, 0.1], both: 1 },
    { at: 0.62, hips: [0, 0, -0.08, 0], chest: [-0.2, 0, 0], look: [-0.3, 0], right: [-0.42, 0.72, 0.6, 0.92], weapon: [0.75, -0.1, 0.65], both: 1 },
    { at: 0.86, hips: [0.02, 0, -0.1, 0], chest: [-0.24, 0, 0], look: [-0.2, 0], right: [-0.42, 0.78, 0.55, 0.98], weapon: [0.02, -0.98, 0.15], both: 1 },
    { at: 1, ease: 2, hips: [-0.85, 0.1, 0.3, 0], chest: [0.36, 0, 0], look: [0.25, 0], right: [-0.42, -0.05, 0.9, 0.8], weapon: [0, -0.98, 0.18], both: 1, footR: [0, -0.4, 0], footL: [0, 0.3, 0] },
    { at: 1.7, hips: [-0.8, 0.1, 0.28, 0], chest: [0.34, 0, 0], look: [0.1, 0], right: [-0.42, -0.05, 0.9, 0.8], weapon: [0, -0.98, 0.18], both: 1, footR: [0, -0.4, 0], footL: [0, 0.3, 0] },
  ],
  // it crouches, is lifted by the wind, and comes down with the staff
  'gale-slam': [
    { at: 0.38, hips: [-0.85, 0, 0.35, 0], chest: [0.3, 0, 0], look: [-0.05, 0], right: [0.4, -0.5, -0.75, 0.9], left: [0.5, -0.5, -0.7, 0.85], weapon: [-0.2, 0.4, -0.9] },
    { at: 0.7, ease: 0.7, hips: [0.05, 0, -0.1, -0.1], chest: [-0.35, 0, 0], look: [0.25, 0], right: [-0.1, 0.95, -0.1, 0.92], weapon: [0, 0.4, -0.9], both: 1, footR: [0, -0.75, 0.75], footL: [0, -0.1, 1.0] },
    { at: 0.88, hips: [0.02, 0, 0.05, -0.1], chest: [-0.25, 0, 0], look: [0.4, 0], right: [-0.1, 0.96, -0.1, 0.95], weapon: [0, 0.3, -0.95], both: 1, footR: [0, -0.6, 0.7], footL: [0, 0.35, 0.6] },
    { at: 1, ease: 1.8, hips: [-0.95, 0.1, 0.42, 0], chest: [0.42, 0, 0], look: [0.25, 0], right: [-0.2, -0.5, 0.85, 0.92], weapon: [0, -0.3, 0.95], both: 1, footR: [0, -0.5, 0], footL: [0, 0.4, 0] },
    { at: 1.55, hips: [-0.85, 0.1, 0.36, 0], chest: [0.36, 0, 0], look: [0.05, 0], right: [-0.2, -0.5, 0.85, 0.9], weapon: [0, -0.3, 0.95], both: 1, footR: [0, -0.5, 0], footL: [0, 0.4, 0] },
  ],
  'gale-razor': [
    { at: 0.55, hips: [-0.42, -0.2, 0.05, -0.9], chest: [0.02, -0.55, 0], look: [0, 0.1], right: [0.75, -0.2, -0.5, 0.92], left: [-0.45, -0.25, 0.7, 0.55], weapon: [-0.55, 0.1, -0.83], flat: 1 },
    { at: 0.76, hips: [-0.46, -0.25, 0.05, -1], chest: [0.02, -0.6, 0], look: [0, 0.1], right: [0.75, -0.1, -0.55, 0.95], left: [-0.45, -0.25, 0.7, 0.5], weapon: [-0.4, 0.1, -0.9], flat: 1 },
    { at: 0.95, ease: 1.6, hips: [-0.45, 0.1, 0.12, 0], chest: [0.12, 0, 0], right: [0.2, -0.15, 0.95, 1], left: [0.6, -0.4, 0.4, 0.8], weapon: [-0.6, 0.02, 0.8], flat: 1, footR: [0, 0.3, 0] },
    { at: 1.04, hips: [-0.42, 0.15, 0.1, 0.75], chest: [0.08, 0.55, 0], right: [-0.55, -0.1, 0.83, 0.98], left: [0.8, -0.2, -0.5, 0.95], weapon: [0.85, 0.1, 0.5], flat: 1, footR: [0, 0.5, 0] },
    { at: 1.5, hips: [-0.38, 0.15, 0.08, 0.8], chest: [0.06, 0.55, 0], right: [-0.55, -0.1, 0.8, 0.95], left: [0.8, -0.2, -0.5, 0.92], weapon: [0.85, 0.3, 0.1], flat: 1, footR: [0, 0.5, 0] },
  ],
  'gale-eye': [
    { at: 0.4, hips: [-0.05, 0, -0.05, 0], chest: [-0.15, 0, 0], look: [-0.3, 0], right: [0.05, 0.92, 0.3, 0.95], left: [0.85, 0.4, 0.1, 0.9], weapon: [-0.9, 0.3, 0.2] },
    { at: 0.6, hips: [0, 0, -0.08, 0], chest: [-0.2, 0, 0], look: [-0.4, 0], right: [0, 0.96, 0.2, 0.98], left: [0.9, 0.35, 0.1, 0.92], weapon: [0.1, 0.35, 0.93] },
    { at: 0.8, hips: [0.02, 0, -0.1, 0], chest: [-0.24, 0, 0], look: [-0.35, 0], right: [0, 0.96, 0.2, 0.98], left: [0.9, 0.35, 0.1, 0.92], weapon: [0.6, 0.8, 0.1] },
    { at: 0.88, right: [0, 0.96, 0.2, 0.98], weapon: [0, 1, 0] },
    { at: 1, ease: 2, hips: [-0.65, 0, 0.18, 0], chest: [0.2, 0, 0], look: [0.05, 0], right: [0, -0.45, 0.88, 0.82], left: [0.9, -0.35, -0.2, 0.95], weapon: [0, 1, 0.02] },
    { at: 1.7, hips: [-0.55, 0, 0.14, 0], chest: [0.16, 0, 0], look: [0, 0], right: [0, -0.45, 0.88, 0.82], left: [0.9, -0.3, -0.2, 0.95], weapon: [0, 1, 0.02] },
  ],
}

/** Clips that every champion has, with its own guard under them. Here `at` runs from 0 to 1 over the whole state. */
const SHARED: Readonly<Record<'roar' | 'broken' | 'dying', readonly Key[]>> = {
  roar: [
    { at: 0.24, hips: [-0.42, 0, 0.3, 0], chest: [0.42, 0, 0], look: [0.5, 0], right: [0.25, -0.75, 0.6, 0.6], left: [0.25, -0.75, 0.6, 0.6], both: 0 },
    { at: 0.42, ease: 1.3, hips: [-0.06, 0.05, -0.14, 0], chest: [-0.34, 0, 0], look: [-0.42, 0], right: [0.88, 0.05, 0.15, 0.94], left: [0.88, 0.05, 0.15, 0.94], both: 0 },
    { at: 0.8, hips: [-0.1, 0.05, -0.12, 0], chest: [-0.38, 0, 0], look: [-0.46, 0], right: [0.9, 0.12, 0.05, 0.96], left: [0.9, 0.12, 0.05, 0.96], both: 0 },
  ],
  broken: [
    { at: 0.06, hips: [-0.2, -0.3, -0.25, 0.2], chest: [-0.3, 0.25, 0.12], look: [-0.4, 0.2], right: [0.8, 0, 0.1, 0.9], left: [0.8, 0.1, 0.2, 0.8], both: 0, footR: [0, -0.4, 0] },
    { at: 0.2, ease: 1.5, hips: [-1.05, -0.05, 0.3, 0.1], chest: [0.5, 0, 0.06], look: [0.75, 0.1], right: [0.2, -0.6, 0.78, 0.75], left: [0.3, -0.92, 0.25, 0.86], both: 0, footR: [0.05, -0.95, 0.12], footL: [0.05, 0.3, 0] },
    { at: 0.84, hips: [-1.0, -0.05, 0.26, 0.1], chest: [0.42, 0, 0.04], look: [0.62, 0.1], right: [0.2, -0.6, 0.78, 0.75], left: [0.3, -0.92, 0.25, 0.86], both: 0, footR: [0.05, -0.95, 0.12], footL: [0.05, 0.3, 0] },
  ],
  dying: [
    { at: 0.06, hips: [-0.15, -0.35, -0.2, 0.2], chest: [-0.4, 0.2, 0.1], look: [-0.6, 0.2], right: [0.85, 0.2, -0.1, 0.9], left: [0.85, 0.2, 0.1, 0.9], both: 0, footR: [0, -0.35, 0] },
    { at: 0.22, ease: 1.4, hips: [-1.12, -0.1, 0.15, 0.05], chest: [0.3, 0, 0.05], look: [0.6, 0], right: [0.4, -0.85, 0.3, 0.9], left: [0.4, -0.85, 0.2, 0.85], both: 0, footR: [0.05, -0.95, 0.1], footL: [0.05, -0.75, 0.1] },
    { at: 0.32, hips: [-1.14, -0.05, 0.25, 0.02], chest: [0.34, 0, 0.04], look: [0.65, 0], right: [0.4, -0.85, 0.3, 0.9], left: [0.4, -0.85, 0.2, 0.85], both: 0, footR: [0.05, -0.95, 0.1], footL: [0.05, -0.8, 0.1] },
    // (-9: lying on its front, as high as the body is thick)
    { at: 0.46, ease: 2.2, hips: [-9, 0.5, 1.5, 0], chest: [0.02, 0.05, 0], look: [1.35, 0.5], right: [0.62, 0.7, 0.18, 0.9], left: [0.75, 0.5, 0.15, 0.85], both: 0, weapon: [-0.3, 0, 0.95], footR: [0.1, -1.5, 0], footL: [0.12, -1.35, 0] },
    { at: 1, hips: [-9, 0.5, 1.5, 0], chest: [0.02, 0.05, 0], look: [1.35, 0.5], right: [0.62, 0.7, 0.18, 0.9], left: [0.75, 0.5, 0.15, 0.85], both: 0, weapon: [-0.3, 0, 0.95], footR: [0.1, -1.5, 0], footL: [0.12, -1.35, 0] },
  ],
}

/** Every attack has its own movement (checked by the test). */
export const hasClip = (id: string): boolean => id in CLIPS

export interface RigView {
  state: BossState
  /** 0..2 through an attack (1: the blow lands), 0..1 through any other state. */
  at: number
  attack: string | null
  walked: number
  pace: number
  speed: number
  enraged: boolean
  /** Metres off the ground. */
  y: number
  /** Seconds since it was last hurt. */
  sinceHurt: number
}

const TAU = Math.PI * 2
const smooth = (t: number): number => t * t * (3 - 2 * t)

export class BossRig {
  readonly frame: Frame
  readonly rest: Vector3[]
  private readonly stride: number
  /** Every bone's place and turn in the boss's own frame. */
  readonly pos: Vector3[]
  readonly rot: Quaternion[]
  time = 0
  private readonly faction: FactionId
  private readonly guard = new Float32Array(SIZE)
  private readonly pose = new Float32Array(SIZE)
  private readonly was = new Float32Array(SIZE)
  private readonly shown = new Float32Array(SIZE)
  private readonly clips = new Map<string, { at: number; ease: number; v: Float32Array }[]>()
  private clip = ''
  private blend = 1
  private gait = 0
  private readonly swing = Array.from({ length: 6 }, () => ({ a: 0, v: 0 }))
  private lastPitch = 0
  private readonly bend = [new Vector3(), new Vector3()]
  private dt = 0
  private started = false

  constructor(faction: FactionId) {
    this.faction = faction
    this.frame = FRAMES[faction]
    this.stride = SIEGE_BOSSES[faction].stride
    this.rest = restJoints(this.frame)
    this.pos = this.rest.map((p) => p.clone())
    this.rot = this.rest.map(() => new Quaternion())
    write(this.guard, GUARD[faction])
    const bake = (id: string, keys: readonly Key[]): void => {
      // what a key leaves out stays as the key before had it
      const v = this.guard.slice()
      this.clips.set(id, keys.map((k) => {
        write(v, k)
        if (v[AT.hips] < -5) v[AT.hips] = LYING[faction] - this.frame.hipY
        return { at: k.at, ease: k.ease ?? 1, v: v.slice() }
      }))
    }
    for (const id of Object.keys(CLIPS)) if (id.startsWith(faction)) bake(id, CLIPS[id])
    for (const id of ['roar', 'broken', 'dying'] as const) bake(id, SHARED[id])
  }

  /** The bones for this moment. */
  update(dt: number, v: RigView): void {
    this.time += dt
    this.dt = dt
    const id = (v.state === 'windup' || v.state === 'recover') && v.attack ? v.attack : v.state === 'enter' || v.state === 'roar' ? 'roar' : v.state === 'broken' || v.state === 'dying' || v.state === 'gone' ? (v.state === 'broken' ? 'broken' : 'dying') : 'guard'
    if (id !== this.clip) {
      this.was.set(this.shown)
      this.blend = this.started ? 0 : 1
      this.clip = id
      this.started = true
    }
    this.blend = Math.min(1, this.blend + dt / 0.24)
    const p = this.pose
    this.sample(id, v.state === 'gone' ? 1 : v.at, p)
    this.live(p, v, dt)
    const k = smooth(this.blend)
    if (k < 1) mix(this.was, p, k, p)
    this.shown.set(p)
    this.solve(p)
    this.hang(dt, v)
  }

  private sample(id: string, at: number, out: Float32Array): void {
    const keys = this.clips.get(id)
    if (!keys) return void out.set(this.guard)
    const end = id in SHARED ? 1 : 2
    let from: Float32Array = this.guard
    let t0 = 0
    for (const k of keys) {
      if (at <= k.at) return mix(from, k.v, smooth(clamp((at - t0) / (k.at - t0), 0, 1) ** k.ease), out)
      from = k.v
      t0 = k.at
    }
    mix(from, id === 'dying' ? from : this.guard, end > t0 ? smooth(clamp((at - t0) / (end - t0), 0, 1)) : 1, out)
  }

  /** Breath, steps, and a jolt when it is hit. */
  private live(p: Float32Array, v: RigView, dt: number): void {
    const f = this.frame
    const breath = Math.sin(this.time * (v.enraged ? 2.6 : 1.6))
    const calm = v.state === 'dying' || v.state === 'gone' ? 0 : 1
    p[AT.hips] += breath * 0.018 * calm
    p[AT.chest] += breath * 0.025 * calm
    p[AT.right + 1] += breath * 0.02 * calm
    p[AT.left + 1] += breath * 0.02 * calm
    if (v.sinceHurt < 0.4 && calm) {
      const j = Math.sin((v.sinceHurt / 0.4) * Math.PI) * (1 - v.sinceHurt / 0.4)
      p[AT.chest] -= j * 0.09
      p[AT.chest + 1] += j * 0.1
      p[AT.look] -= j * 0.16
    }
    const want = v.state === 'walk' ? clamp(v.pace / Math.max(0.1, v.speed), 0, 1.15) : 0
    this.gait += (want - this.gait) * Math.min(1, dt * 7)
    const g = this.gait
    if (g < 0.01) return
    const turn = v.walked / (2 * this.stride)
    const step = (foot: number, phase: number, lead: number): void => {
      const u = phase - Math.floor(phase)
      const reach = 0.6 * this.stride
      const z = u < 0.6 ? reach - (u / 0.6) * 2 * reach : -reach + smooth((u - 0.6) / 0.4) * 2 * reach
      p[foot + 1] += (z - lead) * g
      p[foot + 2] += u < 0.6 ? 0 : Math.sin(((u - 0.6) / 0.4) * Math.PI) * 0.34 * g
    }
    step(AT.footL, turn, f.lead / 2)
    step(AT.footR, turn + 0.5, -f.lead / 2)
    const c = Math.cos(turn * TAU)
    const heavy = this.faction === 'stone' ? 1.5 : this.faction === 'gale' ? 0.7 : 1
    // it sinks onto each foot, sways over it, and the shoulders go against the hips
    p[AT.hips] -= (0.07 + 0.06 * Math.cos(turn * TAU * 2 - 0.7)) * g * heavy
    p[AT.hips + 2] += 0.05 * g
    p[AT.hips + 3] += (-p[AT.hips + 3] * 0.7 - 0.12 * c) * g
    p[AT.chest + 1] += 0.2 * c * g
    p[AT.chest + 2] += 0.05 * Math.sin(turn * TAU) * g * heavy
    p[AT.right + 2] += 0.34 * c * g * (p[AT.both] > 0.5 ? 0.25 : 1)
    p[AT.left + 2] -= 0.34 * c * g * (this.faction === 'tide' ? 0.35 : 1)
  }

  private solve(p: Float32Array): void {
    const f = this.frame
    const { pos, rot } = this
    // hips
    const lying = clamp((p[AT.hips + 2] - 0.9) / 0.6, 0, 1)
    pos[BONE.pelvis].set(0, f.hipY + p[AT.hips], p[AT.hips + 1])
    turn(rot[BONE.pelvis], p[AT.hips + 2], p[AT.hips + 3], 0)
    turn(q1, p[AT.chest], p[AT.chest + 1], p[AT.chest + 2])
    rot[BONE.chest].copy(rot[BONE.pelvis]).multiply(q1)
    rot[BONE.belly].copy(rot[BONE.pelvis]).slerp(rot[BONE.chest], 0.5)
    this.hangOn('belly', 'pelvis')
    this.hangOn('chest', 'belly')
    this.hangOn('head', 'chest')
    turn(q1, p[AT.look], p[AT.look + 1], 0)
    rot[BONE.head].copy(rot[BONE.chest]).slerp(q1, 0.75)
    this.hangOn('halo', 'chest')
    rot[BONE.halo].copy(rot[BONE.chest])
    // legs
    for (const [side, thigh, shin, foot, at, tasset] of LEGS) {
      this.hangOn(BONES[thigh], 'pelvis')
      const ankle = this.rest[foot].y
      const lift = p[at + 2]
      goal.set(side * (f.stand + p[at]), ankle + lift, side * (f.lead / 2) + p[at + 1])
      if (lying > 0) goal.y += lying * 0.12
      pole.set(side * 0.4, 0, 1).applyQuaternion(rot[BONE.pelvis])
      if (lying > 0) pole.set(side * 0.2, -1, 0.2)
      this.limb(thigh, shin, foot, f.thigh, f.shin, pole, 1)
      turn(rot[foot], Math.min(0.9, lift * 0.9) + lying * 1.2, side * 0.24, 0)
      pos[tasset].copy(pos[thigh])
      rot[tasset].copy(rot[BONE.pelvis]).slerp(rot[thigh], 0.55)
    }
    // arms: the right one first, for the left may hold the same weapon
    const armed = f.tip > 0
    for (const [side, upper, fore, hand, at, pauldron] of ARMS) {
      this.hangOn(BONES[upper], 'chest')
      const l = f.upper + f.fore
      dir.set(side * p[at], p[at + 1], p[at + 2]).normalize().multiplyScalar(l * clamp(p[at + 3], 0.2, 0.995)).applyQuaternion(rot[BONE.chest])
      goal.copy(pos[upper]).add(dir)
      if (side > 0 && armed && p[AT.both] > 0) {
        other.set(0, f.second, 0).applyQuaternion(rot[BONE.weapon]).add(pos[BONE.weapon])
        // (the wrist is a palm short of the shaft)
        other.addScaledVector(dir.copy(other).sub(pos[upper]).normalize(), -PALM)
        goal.lerp(other, smooth(p[AT.both]))
      }
      goal.y = Math.max(goal.y, 0.34)
      pole.set(side * 0.75, -0.35, -0.7).applyQuaternion(rot[BONE.chest])
      this.limb(upper, fore, hand, f.upper, f.fore, pole, -1)
      rot[hand].copy(rot[fore])
      pos[pauldron].copy(pos[upper])
      rot[pauldron].copy(rot[BONE.chest]).slerp(rot[upper], 0.42)
      if (side < 0 && armed) this.wield(p)
      if (side > 0) {
        // a shield stays upright and faces the way the chest does, whatever the arm behind it does
        const b = BONE.shield
        pos[b].copy(pos[fore]).lerp(pos[hand], 0.55)
        yawOf(q1, rot[BONE.chest])
        rot[b].copy(rot[BONE.chest]).slerp(q1, lying > 0 ? 0 : 0.7).multiply(turn(q2, -0.1, 0.22, 0))
      }
      if (armed && (side < 0 || p[AT.both] > 0.5)) this.grip(hand, fore)
    }
  }

  private wield(p: Float32Array): void {
    const f = this.frame
    const at = pos0.set(0, -PALM, 0).applyQuaternion(this.rot[BONE.handR]).add(this.pos[BONE.handR])
    dir.set(p[AT.weapon], p[AT.weapon + 1], p[AT.weapon + 2]).normalize()
    // neither end goes into the ground
    const most = f.butt > 0 ? (at.y - 0.05) / f.butt : 1
    const least = -(at.y - 0.05) / f.tip
    const y = clamp(dir.y, least, Math.max(least, most))
    if (y !== dir.y) {
      const flat = Math.hypot(dir.x, dir.z)
      const k = Math.sqrt(Math.max(0, 1 - y * y)) / Math.max(1e-4, flat)
      if (flat < 1e-3) dir.set(0, y, Math.sqrt(Math.max(0, 1 - y * y)))
      else dir.set(dir.x * k, y, dir.z * k)
    }
    this.pos[BONE.weapon].copy(at)
    // the edge looks the way it swings
    ax.set(1 - p[AT.flat], p[AT.flat], 0).applyQuaternion(this.rot[BONE.pelvis])
    az.crossVectors(ax, dir)
    if (az.lengthSq() < 1e-4) az.set(0, 0, 1)
    frameOf(this.rot[BONE.weapon], dir, az)
  }

  /** Turns a fist round its wrist until it closes on the shaft. */
  private grip(hand: number, fore: number): void {
    ay.set(0, 1, 0).applyQuaternion(this.rot[fore])
    az.set(0, 1, 0).applyQuaternion(this.rot[BONE.weapon])
    const along = az.dot(ay)
    if (Math.abs(along) > 0.96) return
    // half of what is missing comes from the wrist
    q1.copy(this.rot[fore])
    frameOf(q2, ay, az)
    ay.addScaledVector(az, -along * 0.6).normalize()
    frameOf(q2, ay, az)
    this.rot[hand].copy(q2)
  }

  private hangOn(child: BoneId, parent: BoneId): void {
    const [c, b] = [BONE[child], BONE[parent]]
    this.pos[c].copy(this.rest[c]).sub(this.rest[b]).applyQuaternion(this.rot[b]).add(this.pos[b])
  }

  /** Two bones from `a`'s place toward `goal`; `hinge` 1: the middle joint goes toward the pole and faces it (a knee), -1: it faces away (an elbow). */
  private limb(a: number, b: number, end: number, la: number, lb: number, toward: Vector3, hinge: 1 | -1): void {
    const from = this.pos[a]
    dir.copy(goal).sub(from)
    const d = clamp(dir.length(), Math.abs(la - lb) + 0.02, la + lb - 1e-3)
    dir.normalize()
    side1.copy(toward).addScaledVector(dir, -toward.dot(dir))
    if (side1.lengthSq() < 1e-5) side1.set(0, 0, hinge)
    side1.normalize()
    if (hinge < 0) this.settle(this.bend[a === BONE.upperR ? 0 : 1])
    const along = (la * la - lb * lb + d * d) / (2 * d)
    const out = Math.sqrt(Math.max(0, la * la - along * along))
    this.pos[b].copy(from).addScaledVector(dir, along).addScaledVector(side1, out)
    this.pos[end].copy(from).addScaledVector(dir, d)
    side1.multiplyScalar(hinge)
    ay.copy(from).sub(this.pos[b]).normalize()
    frameOf(this.rot[a], ay, side1)
    ay.copy(this.pos[b]).sub(this.pos[end]).normalize()
    frameOf(this.rot[b], ay, side1)
  }

  /** An elbow comes round to its new side (`side1`, square to `dir`) instead of being there in the next frame. */
  private settle(was: Vector3): void {
    was.addScaledVector(dir, -was.dot(dir))
    if (was.lengthSq() > 1e-4) {
      was.normalize()
      const angle = Math.acos(clamp(was.dot(side1), -1, 1))
      const most = 16 * this.dt
      if (angle > most) {
        const way = Math.sign(ax.crossVectors(was, side1).dot(dir)) || 1
        side1.copy(was).applyAxisAngle(dir, way * most)
      }
    }
    was.copy(side1)
  }

  /** Cape and skirts swing after the body. */
  private hang(dt: number, v: RigView): void {
    const f = this.frame
    const down = v.state === 'dying' || v.state === 'gone'
    const gust = 0.06 * Math.sin(this.time * 1.7) + 0.04 * Math.sin(this.time * 3.1 + 1)
    const lift = clamp(v.pace * 0.13 + v.y * 0.16, 0, 0.9)
    const lean = pitchOf(this.rot[BONE.chest])
    const rate = dt > 0 ? clamp((lean - this.lastPitch) / dt, -6, 6) : 0
    this.lastPitch = lean
    const step = Math.min(dt, 0.05)
    if (f.cape > 0) {
      this.hangOn('cape0', 'chest')
      for (let i = 0; i < 4; i++) {
        const s = this.swing[i]
        // it lies on the back when the body bows, and trails behind when it walks
        const rest = i === 0 ? Math.max(0.1 + lift * 0.5, lean * 0.92) : Math.max(0.08 + lift + gust * i, lean * (down ? 1 : 0.8 - i * 0.16))
        s.v += ((rest - s.a) * (46 - i * 9) - s.v * (7 - i) + rate * 0.8 * (i + 1)) * step
        s.a = clamp(s.a + s.v * step, -0.05, 1.75)
        const bone = BONE.cape0 + i
        turn(this.rot[bone], s.a, 0, 0)
        yawOf(q1, this.rot[BONE.chest])
        this.rot[bone].premultiply(q1)
        if (i < 3) this.pos[bone + 1].set(0, -f.cape * 0.25, 0).applyQuaternion(this.rot[bone]).add(this.pos[bone])
      }
    }
    const legs = [pitchOf(this.rot[BONE.thighR]), pitchOf(this.rot[BONE.thighL])]
    const own = pitchOf(this.rot[BONE.pelvis])
    ;(['skirtF', 'skirtB'] as const).forEach((id, i) => {
      this.hangOn(id, 'pelvis')
      const s = this.swing[4 + i]
      // the thighs push the cloth before them (a thigh swings forward with a negative pitch)
      const rest = down ? own : i === 0 ? Math.min(-0.04, legs[0], legs[1]) * 0.8 : Math.max(0.06 + lift * 0.4, Math.max(legs[0], legs[1]) * 0.8)
      s.v += ((rest - s.a) * 70 - s.v * 9) * step
      s.a = clamp(s.a + s.v * step, -1.6, 1.6)
      turn(this.rot[BONE[id]], s.a, 0, 0)
      yawOf(q1, this.rot[BONE.pelvis])
      this.rot[BONE[id]].premultiply(q1)
    })
  }
}

/** From the wrist to the middle of the closed hand. */
const PALM = 0.2
/** How high the hips lie when it has fallen on its front. */
const LYING: Readonly<Record<FactionId, number>> = { tide: 0.62, stone: 0.95, flame: 0.66, gale: 0.5 }

const LEGS = [
  [-1, BONE.thighR, BONE.shinR, BONE.footR, AT.footR, BONE.tassetR],
  [1, BONE.thighL, BONE.shinL, BONE.footL, AT.footL, BONE.tassetL],
] as const
const ARMS = [
  [-1, BONE.upperR, BONE.foreR, BONE.handR, AT.right, BONE.pauldronR],
  [1, BONE.upperL, BONE.foreL, BONE.handL, AT.left, BONE.pauldronL],
] as const

const [goal, pole, dir, other, side1, pos0, ax, ay, az, mx, mz] = Array.from({ length: 11 }, () => new Vector3())
const [q1, q2] = [new Quaternion(), new Quaternion()]
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const [ta, tb] = [new Quaternion(), new Quaternion()]

function mix(a: Float32Array, b: Float32Array, k: number, out: Float32Array): void {
  // (`out` may be `b`: the directions are worked out first)
  DIRS.forEach((at, n) => between(a, b, at, k, SWUNG[n]))
  for (let i = 0; i < SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * k
  DIRS.forEach((at, n) => {
    for (let i = 0; i < 3; i++) out[at + i] = SWUNG[n][i]
  })
}

/** Arms and weapon are directions: straight from one to the other they would pass the shoulder in a single frame. */
const DIRS = [AT.right, AT.left, AT.weapon] as const
const SWUNG = DIRS.map(() => [0, 0, 0])
function between(a: Float32Array, b: Float32Array, at: number, k: number, out: number[]): void {
  const la = Math.hypot(a[at], a[at + 1], a[at + 2]) || 1
  const lb = Math.hypot(b[at], b[at + 1], b[at + 2]) || 1
  const dot = clamp((a[at] * b[at] + a[at + 1] * b[at + 1] + a[at + 2] * b[at + 2]) / (la * lb), -0.999, 1)
  const w = Math.acos(dot)
  const s = Math.sin(w)
  const [ka, kb] = s < 1e-4 ? [1 - k, k] : [Math.sin((1 - k) * w) / s, Math.sin(k * w) / s]
  for (let i = 0; i < 3; i++) out[i] = (a[at + i] / la) * ka + (b[at + i] / lb) * kb
}

/** Yaw, then pitch, then roll. */
function turn(out: Quaternion, pitch: number, yaw: number, roll: number): Quaternion {
  return out.setFromAxisAngle(Y, yaw).multiply(ta.setFromAxisAngle(X, pitch)).multiply(tb.setFromAxisAngle(Z, roll))
}

/** The turn whose own +y is `y` and whose +z is as near `z` as it can be. */
function frameOf(out: Quaternion, y: Vector3, z: Vector3): Quaternion {
  mx.crossVectors(y, z)
  if (mx.lengthSq() < 1e-8) mx.set(1, 0, 0)
  mx.normalize()
  mz.crossVectors(mx, y).normalize()
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = [mx.x, mx.y, mx.z, y.x, y.y, y.z, mz.x, mz.y, mz.z]
  const tr = m00 + m11 + m22
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1)
    return out.set((m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s)
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22)
    return out.set(0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s)
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22)
    return out.set((m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s)
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11)
  return out.set((m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s)
}

/** How far a bone's up leans forward. */
function pitchOf(q: Quaternion): number {
  side1.set(0, 1, 0).applyQuaternion(q)
  yawOf(ta, q)
  mz.set(0, 0, 1).applyQuaternion(ta)
  return Math.atan2(side1.dot(mz), side1.y)
}

function yawOf(out: Quaternion, q: Quaternion): Quaternion {
  const l = Math.hypot(q.y, q.w)
  return l < 1e-4 ? out.identity() : out.set(0, q.y / l, 0, q.w / l)
}
