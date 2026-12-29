// How a beaten fighter comes to rest (pure). The fall itself is the motion library's clip; this takes over as the back is on the
// ground, and lets go of what the clip holds up: both hands, a boot, and a body that rises by a hand's breadth again.
import { FIRE } from '../../game/fire-fx.ts'
import { ramp } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex, type RigRest } from '../../game/motion-rig.ts'

export const REST = {
  /** the share of the fall after which the back is on the ground: from here on the body only sinks */
  back: 0.44,
  /** the shares of the fall in which each limb goes slack: left arm, right arm, legs, head */
  armL: [0.47, 0.64],
  armR: [0.5, 0.7],
  legs: [0.53, 0.74],
  head: [0.56, 0.82],
  /** how high the joints of a slack limb lie, in leg lengths: as thick as the limb and its sleeve */
  elbow: 0.09,
  wrist: 0.06,
  knuckle: 0.05,
  /** the leg that hung in the air lies nearly straight; the other keeps its knee up, on its heel */
  knee: 0.17,
  ankle: 0.1,
  /** how far neck and head each roll to one side (radians) */
  roll: 0.33,
}

const joints = makeJoints()
const [KNUCKLE_L, KNUCKLE_R] = [boneIndex('middle_01_l'), boneIndex('middle_01_r')]

/** Turn `bone` up or down, `k` (0..1) of the way to where the joint `end` that hangs on it is `high` metres over the ground. */
function lay(pose: Pose, rest: RigRest, bone: number, end: number, high: number, k: number): void {
  if (k <= 0) return
  const { pos } = placeJoints(joints, pose, rest, KNUCKLE_R + 1)
  const x = pos[end * 3] - pos[bone * 3]
  const y = pos[end * 3 + 1] - pos[bone * 3 + 1]
  const z = pos[end * 3 + 2] - pos[bone * 3 + 2]
  const flat = Math.sqrt(x * x + z * z)
  const long = Math.sqrt(flat * flat + y * y)
  // (a limb that stands straight up has no side to fall to)
  if (flat < long * 0.05) return
  const to = Math.max(-0.95, Math.min(0.95, (high - pos[bone * 3 + 1]) / long))
  turnBone(pose, bone, -z / flat, 0, x / flat, (Math.asin(to) - Math.atan2(y, flat)) * k)
}

/** One fighter's way to rest. */
export class Slack {
  /** the lowest the hips have been since the back was on the ground (leg lengths) */
  private low = Infinity
  /** the side the head rolls to */
  private readonly side: number
  /** how they lie once the fall is over: from then on nothing of it changes */
  private readonly still = makePose()
  private done = false

  constructor(side: number) {
    this.side = side < 0 ? -1 : 1
  }

  /** `u`: the share of the fall that is over (0..1); it stays at 1 for as long as they lie there. */
  apply(pose: Pose, rest: RigRest, u: number): void {
    if (u < REST.back) {
      // (a body lent on to somebody else who falls begins anew)
      this.low = Infinity
      this.done = false
      return
    }
    if (this.done) {
      copyPose(pose, this.still)
      return
    }
    this.settle(pose, rest, u)
    if (u < 1) return
    copyPose(this.still, pose)
    this.done = true
  }

  private settle(pose: Pose, rest: RigRest, u: number): void {
    if (pose.hips[1] < this.low) this.low = pose.hips[1]
    pose.hips[1] = this.low
    const { leg } = rest
    let k = ramp(u, REST.armL[0], REST.armL[1])
    lay(pose, rest, BONE.armL, BONE.foreL, REST.elbow * leg, k)
    lay(pose, rest, BONE.foreL, BONE.handL, REST.wrist * leg, k)
    lay(pose, rest, BONE.handL, KNUCKLE_L, REST.knuckle * leg, k)
    k = ramp(u, REST.armR[0], REST.armR[1])
    lay(pose, rest, BONE.armR, BONE.foreR, REST.elbow * leg, k)
    lay(pose, rest, BONE.foreR, BONE.handR, REST.wrist * leg, k)
    lay(pose, rest, BONE.handR, KNUCKLE_R, REST.knuckle * leg, k)
    k = ramp(u, REST.legs[0], REST.legs[1])
    lay(pose, rest, BONE.thighR, BONE.calfR, REST.knee * leg, k)
    lay(pose, rest, BONE.calfR, BONE.footR, REST.ankle * leg, k)
    lay(pose, rest, BONE.calfL, BONE.footL, REST.ankle * leg, k)
    k = ramp(u, REST.head[0], REST.head[1])
    if (k <= 0) return
    const { pos } = placeJoints(joints, pose, rest, FINGER_START)
    const x = pos[BONE.head * 3] - pos[BONE.neck * 3]
    const y = pos[BONE.head * 3 + 1] - pos[BONE.neck * 3 + 1]
    const z = pos[BONE.head * 3 + 2] - pos[BONE.neck * 3 + 2]
    const long = Math.sqrt(x * x + y * y + z * z) || 1
    const a = REST.roll * this.side * k
    turnBone(pose, BONE.neck, x / long, y / long, z / long, a)
    turnBone(pose, BONE.head, x / long, y / long, z / long, a)
  }
}

/** The clocks of what a blow does to a fighter's looks (`interface Fighter` in game.ts). */
export interface Glare {
  /** seconds since the last blow: the white light on the edges goes by it */
  hitT: number
  /** seconds left of the pale tint of a blow, of burning, of frost */
  hurt: number
  burnT: number
  frostT: number
  /** seconds since fire heated the armour, -1 when it is cold again */
  heatT: number
}

/** Let them run on by `dt`, as `Game.updateFighters` does for the living. */
export function wearOff(f: Glare, dt: number): void {
  f.hitT += dt
  f.hurt = Math.max(0, f.hurt - dt)
  f.burnT = Math.max(0, f.burnT - dt)
  f.frostT = Math.max(0, f.frostT - dt)
  if (f.heatT >= 0) f.heatT = f.heatT + dt > FIRE.heat.time ? -1 : f.heatT + dt
}
