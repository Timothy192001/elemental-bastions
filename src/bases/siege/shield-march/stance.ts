// How a soldier stands while they channel the shield: hands on the element, hips low, and a shuffle whose planted foot
// never slides, because the feet go by the ground the march has covered. Built from the same pieces as the ready stances
// (src/character/stances): the body's own fighting stance underneath, arms and legs solved, elbows bent and hanging.
//
// Space: x = the figure's left, y = up, z = the way it faces (m, for a leg of 0.86 m; all of it scales with the legs).
import { styleOf } from '../../../character/terms.ts'
import type { ElementId } from '../../../game/elements.ts'
import type { MotionBody } from '../../../game/motion-body.ts'
import { samplePose } from '../../../game/motion-clip.ts'
import { setFoot, solveArm, type Footing } from '../../../game/motion-fallback.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, turnBone, type Pose } from '../../../game/motion-pose.ts'
import { BONE, FINGER_START, MASK, type RigRest } from '../../../game/motion-rig.ts'
import { idleRole } from '../../../game/motion-roles.ts'
import type { FactionId } from '../../core/index.ts'
import { MARCHES } from './march.ts'

type V3 = readonly [number, number, number]

export interface ChannelStance {
  name: string
  /** the wrists of the front rank, and of those behind them */
  front: readonly [V3, V3]
  rear: readonly [V3, V3]
  /** how the hands move on it: left-right, up-down, to and fro (m), turns a second; the right hand this far behind the left (turns) */
  sway: readonly [number, number, number, number, number]
  /** hips down, hips ahead (m), back bent forward, trunk turned to the left, head up (-) or down (degrees) */
  body: readonly [number, number, number, number, number]
  /** where the feet stand: to the left, ahead (m), pointing out (degrees); the left one first */
  feet: readonly [V3, V3]
  /** where the elbows go: out to their side, up, ahead */
  elbow: V3
  /** how far the hands are laid back in the wrist, palms to the element (degrees) */
  palm: number
}

export const CHANNEL: Readonly<Record<FactionId, Readonly<ChannelStance>>> = {
  /** both palms shove the fire ahead */
  flame: {
    name: 'Furnace Shove',
    front: [[0.18, 1.08, 0.53], [-0.18, 1.04, 0.47]],
    rear: [[0.22, 1.2, 0.47], [-0.22, 1.15, 0.47]],
    sway: [0.01, 0.015, 0.035, 1.5, 0.12],
    body: [-0.135, 0.02, 12, -8, -6],
    feet: [[0.17, 0.25, 8], [-0.19, -0.24, -36]],
    elbow: [0.5, -0.82, -0.2],
    palm: 58,
  },
  /** hands go round each other and keep the wave rolling */
  tide: {
    name: 'Rolling Hands',
    front: [[0.17, 1.12, 0.37], [-0.17, 1.07, 0.3]],
    rear: [[0.2, 1.22, 0.35], [-0.2, 1.15, 0.33]],
    sway: [0.03, 0.09, 0.06, 0.55, 0.5],
    body: [-0.08, 0.0, 5, -10, -2],
    feet: [[0.14, 0.27, 8], [-0.18, -0.27, -42]],
    elbow: [0.5, -0.85, -0.1],
    palm: 38,
  },
  /** a deep lunge with the weight behind both hands: the wall leans on them as much as they on it */
  stone: {
    name: 'Shoulder the Mountain',
    front: [[0.24, 0.9, 0.62], [-0.24, 0.9, 0.6]],
    rear: [[0.26, 1.02, 0.56], [-0.26, 1.02, 0.54]],
    sway: [0, 0.008, 0.012, 0.8, 0.05],
    body: [-0.14, 0.08, 20, 0, -12],
    feet: [[0.21, 0.37, 10], [-0.22, -0.36, -30]],
    elbow: [0.62, -0.72, -0.2],
    palm: 64,
  },
  /** one palm holds up the sky, the other turns the wind */
  gale: {
    name: 'Holding the Sky',
    front: [[0.17, 1.4, 0.3], [-0.22, 1.1, 0.28]],
    rear: [[0.17, 1.44, 0.26], [-0.24, 1.13, 0.31]],
    sway: [0.05, 0.03, 0.05, 0.6, 0.25],
    body: [-0.17, 0.0, 1, -14, -6],
    feet: [[0.13, 0.17, 8], [-0.15, -0.17, -42]],
    elbow: [0.6, -0.78, 0.05],
    palm: 50,
  },
}

/** The shuffle, by share of its way: the front foot goes over the first part, the rear one over the second; `lift` (m).
 *  A squad that holds between two of them is at `held`: front foot just down, at its widest. */
export const SHUFFLE = { front: [0.01, 0.49], rear: [0.51, 0.99], lift: 0.055, held: 0.5 } as const

const smooth = (u: number): number => {
  const k = u < 0 ? 0 : u > 1 ? 1 : u
  return k * k * (3 - 2 * k)
}

/** Which share of a shuffle (0..1) the feet are at after `dist` (m). */
export function shuffleAt(dist: number, stride: number): number {
  const gone = dist / stride + SHUFFLE.held
  return gone - Math.floor(gone)
}

/** How far a foot is from where it stands at rest, ahead (m), at share `p` (0..1) of a shuffle `stride` long. */
export function footAhead(rear: boolean, p: number, stride: number): number {
  const [a, b] = rear ? SHUFFLE.rear : SHUFFLE.front
  // planted, it stays behind as the body goes; the last term keeps it about its place on the whole
  return stride * (smooth((p - a) / (b - a)) - p + (a + b) / 2 - 0.5)
}

export function footLift(rear: boolean, p: number): number {
  const [a, b] = rear ? SHUFFLE.rear : SHUFFLE.front
  return p > a && p < b ? Math.sin((Math.PI * (p - a)) / (b - a)) ** 2 * SHUFFLE.lift : 0
}

const RAD = Math.PI / 180
const LEG = 0.86
const TAU = Math.PI * 2
const J = makeJoints()
const ARMS = makePose()
const FOOT: Footing = { x: 0, z: 0, yaw: 0, up: 0, tip: 0 }
const HAND: [number, number, number] = [0, 0, 0]
const ELBOW: [number, number, number] = [0, 0, 0]

/** Which way the hips or the chest of the placed body point (radians, + = to its left). */
const facing = (l: number, r: number): number => Math.atan2(-(J.pos[l * 3 + 2] - J.pos[r * 3 + 2]), J.pos[l * 3] - J.pos[r * 3])

/**
 * `o` = a channeling soldier over the body's own stance `base`. `t`: seconds (each soldier's own, so no two are in step);
 * `dist`: ground the march has covered (m); `rear`: they stand behind the front rank.
 */
export function poseChannel(o: Pose, faction: FactionId, t: number, dist: number, rear: boolean, base: Pose, rest: RigRest): Pose {
  const C = CHANNEL[faction]
  const { stride } = MARCHES[faction]
  const k = rest.leg / LEG
  const p = shuffleAt(dist, stride)
  const [low, fwd, back, turn, nod] = C.body
  const breath = Math.sin(t * 2.2)
  copyPose(o, base)
  placeJoints(J, o, rest, FINGER_START)
  const hips = facing(BONE.thighL, BONE.thighR)
  const chest = facing(BONE.armL, BONE.armR)
  o.hips[0] = 0
  o.hips[1] += low / LEG + breath * 0.003
  o.hips[2] = fwd / LEG
  // square to the shield, whatever way the stance underneath stood; then its own turn, hips before shoulders
  turnBone(o, BONE.pelvis, 0, 1, 0, -hips + turn * 0.45 * RAD)
  turnBone(o, BONE.spine2, 0, 1, 0, -(chest - hips) + turn * 0.55 * RAD)
  turnBone(o, BONE.neck, 0, 1, 0, -turn * 0.85 * RAD)
  turnBone(o, BONE.pelvis, 1, 0, 0, back * 0.25 * RAD)
  const curl = (back * 0.25 - breath * 0.35) * RAD
  turnBone(o, BONE.spine1, 1, 0, 0, curl)
  turnBone(o, BONE.spine2, 1, 0, 0, curl)
  turnBone(o, BONE.spine3, 1, 0, 0, curl)
  turnBone(o, BONE.neck, 1, 0, 0, (nod - back * 0.6) * 0.45 * RAD)
  turnBone(o, BONE.head, 1, 0, 0, (nod - back * 0.6) * 0.55 * RAD)
  placeJoints(J, o, rest, FINGER_START)
  for (let s = 0; s < 2; s++) {
    const [x, z, out] = C.feet[s]
    FOOT.x = x * k
    // (metres of real ground, not of this body's size: that is what keeps it from sliding)
    FOOT.z = z * k + footAhead(s === 1, p, stride)
    FOOT.yaw = out * RAD
    FOOT.up = footLift(s === 1, p)
    setFoot(o, J, rest, s as 0 | 1, FOOT, out * RAD * 1.1)
  }
  copyPose(ARMS, o)
  const [side, tall, deep, rate, lag] = C.sway
  const hands = rear ? C.rear : C.front
  for (let s = 0; s < 2; s++) {
    const a = (t * rate - s * lag) * TAU
    const h = hands[s]
    HAND[0] = (h[0] + Math.cos(a) * side) * k
    HAND[1] = (h[1] + Math.sin(a) * tall) * k
    HAND[2] = (h[2] + Math.cos(a) * deep) * k
    ELBOW[0] = (s ? -1 : 1) * C.elbow[0]
    ELBOW[1] = C.elbow[1]
    ELBOW[2] = C.elbow[2]
    solveArm(ARMS, J, s as 0 | 1, HAND, ELBOW)
    turnBone(ARMS, s ? BONE.handR : BONE.handL, 1, 0, 0, -C.palm * RAD)
  }
  mixPose(o, o, ARMS, 1, MASK.arms)
  return o
}

/** Seconds into the stance and out of it. */
export const CHANNEL_EASE = { in: 0.4, out: 0.3 } as const

const BASE = makePose()
const POSED = makePose()

/** The stance on one soldier's body (any captain the motion library moves). Call after the body was posed this frame. */
export class ChannelPlayer {
  private readonly faction: FactionId
  private readonly element: ElementId
  private w = 0
  private t: number

  /** `seed`: any number of the soldier's own */
  constructor(element: ElementId, seed = 0) {
    this.element = element
    this.faction = styleOf(element)
    this.t = (seed * 0.618034) % 1
  }

  /** How much of the stance is on the body, 0..1. */
  get weight(): number {
    return smooth(this.w)
  }

  /** `on`: they channel now (in their place, not struck down). True when this changed the pose. */
  update(dt: number, body: MotionBody, on: boolean, dist: number, rear: boolean): boolean {
    this.w = on ? Math.min(1, this.w + dt / CHANNEL_EASE.in) : Math.max(0, this.w - dt / CHANNEL_EASE.out)
    if (this.w <= 0) return false
    this.t += dt
    samplePose(BASE, body.lib.get(idleRole(this.element)).clip, 0)
    poseChannel(POSED, this.faction, this.t, dist, rear, BASE, body.rest)
    body.write(mixPose(POSED, body.graph.pose, POSED, this.weight))
    return true
  }
}
