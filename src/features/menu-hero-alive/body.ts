// The menu's standing pose, made anew for each picture: over on the other leg, a breath in the shoulders, the head turned. The
// boots stay where they are to the millimetre. It writes the pose `Standing` goes back to, so the cloth, the menu's own breath and
// the way in and out of a tapped move are still its own work.
import type * as THREE from 'three'
import type { Captain } from '../../game/captain.ts'
import { SHAPES } from '../../game/hand-pose.ts'
import { measureBody } from '../../game/motion-body.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, makePose, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex, type RigRest } from '../../game/motion-rig.ts'
import type { Standing } from '../../hub/standing.ts'
import { HEAD_REST, type Waiting } from './rules.ts'

/** What of `Standing` is its own business, and used here; tests/menu-hero-alive.vitest.ts fails if it changes. */
export interface Inside {
  cap: Captain
  /** 0 standing .. 1 a tapped move is shown */
  weight: number
  bones: { bone: THREE.Bone; q: THREE.Quaternion; p: THREE.Vector3 }[]
}
export const inside = (s: Standing): Inside => s as unknown as Inside

/** From the left leg to the right one: the hips' way (leg lengths), their roll, and the back's against it (`stand`, mirrored). */
const OVER = { side: -0.0325, roll: -0.026, back: 0.04, dip: 0.006 }
/** The right arm as its hand is looked at: forward and in at the shoulder, the elbow bent, the forearm rolled to show the palm. */
const LOOK = { upper: -0.3, inward: 0.1, elbow: -1.45, across: 0.3, roll: -0.55 }
const BREATH = { back: -0.016, chest: -0.018, neck: 0.024, shoulder: 0.042 }

const index = (name: string): number => boneIndex(name)
const ARMS = (['l', 'r'] as const).map((s) => ({ s: s === 'l' ? 1 : -1, clavicle: index('clavicle_' + s), upper: index('upperarm_' + s), lower: index('lowerarm_' + s) }))
/** Every bone that is turned here. */
export const TURNED = [BONE.pelvis, BONE.spine1, BONE.spine2, BONE.spine3, BONE.neck, BONE.head,
  ...LEG_BONES.flatMap((b) => [b.thigh, b.calf, b.foot]), ...ARMS.flatMap((a) => [a.clavicle, a.upper, a.lower])]

export class MenuBody {
  private readonly own: Float32Array
  private readonly pose: Pose = makePose()
  private readonly joints = makeJoints()
  private readonly to: { i: number; q: THREE.Quaternion }[] = []
  private readonly feet: { side: 0 | 1; ankle: number[]; hint: number[]; flat: number[] }[]
  /** the right hand's fingers, hanging and shut */
  private readonly fingers: { q: THREE.Quaternion; open: THREE.Quaternion; shut: THREE.Quaternion }[] = []
  private readonly hips: THREE.Vector3
  private readonly hipsX: number
  private readonly hipsZ: number

  private constructor(standing: Standing, private readonly rest: RigRest, private readonly scale: number) {
    const bones = inside(standing).bones
    for (const { bone, q } of bones) {
      const i = boneIndex(bone.name)
      if (i > 0) q.toArray(this.pose.rot, i * 4)
      if (TURNED.includes(i)) this.to.push({ i, q })
    }
    this.own = this.pose.rot.slice()
    const hand = inside(standing).cap.animator.hands.find((h) => h.side === 'r')
    if (hand) {
      hand.apply(hand.fist)
      for (const { bone, q } of bones) if (/^(thumb|index|middle|ring|pinky)_0\d_r$/.test(bone.name)) this.fingers.push({ q, open: q.clone(), shut: bone.quaternion.clone() })
      hand.apply(SHAPES.relaxed)
    }
    this.hips = bones.find((b) => b.bone.name === 'pelvis')!.p
    this.hipsX = this.hips.x
    this.hipsZ = this.hips.z
    this.feet = standing.feet.map(({ side, yaw, ankle, flat }) => ({ side, ankle: ankle.toArray(), hint: [Math.sin(yaw), 0, Math.cos(yaw)], flat: flat.toArray() }))
  }

  /** Null for a body that is not on the shared skeleton. */
  static of(standing: Standing): MenuBody | null {
    const { cap, bones } = inside(standing)
    const m = measureBody(cap.root)
    if (!m || TURNED.some((i) => !bones.some((b) => boneIndex(b.bone.name) === i))) return null
    return new MenuBody(standing, m.rest, m.scale)
  }

  /** `air`: `breath` of rules.ts. Allocates nothing that lasts. */
  lay(w: Waiting, air: number): void {
    const { pose, rest, joints, own } = this
    pose.rot.set(own)
    const over = (1 - w.weight.x) / 2
    // (half-way across both knees give a little)
    const dip = OVER.dip * 4 * over * (1 - over)
    const side = 2 * OVER.side * over
    // (as `stand` in src/hub/standing.ts has them, and from there)
    pose.hips[0] = 0.035 + side
    pose.hips[1] = -0.016 - dip
    pose.hips[2] = 0
    this.hips.x = this.hipsX + (side * rest.leg) / this.scale
    this.hips.z = this.hipsZ - (dip * rest.leg) / this.scale

    const roll = 2 * OVER.roll * over
    const back = 2 * OVER.back * over
    turnBone(pose, BONE.pelvis, 0, 0, 1, roll)
    turnBone(pose, BONE.spine1, 0, 0, 1, back)
    turnBone(pose, BONE.spine2, 1, 0, 0, BREATH.back * air)
    turnBone(pose, BONE.spine3, 1, 0, 0, BREATH.chest * air)
    // the head keeps level over all that, and turns: the chest a little, the neck, and most of it the head itself
    const turn = w.head.x - HEAD_REST
    turnBone(pose, BONE.spine3, 0, 1, 0, 0.1 * turn)
    turnBone(pose, BONE.neck, 0, 1, 0, 0.35 * turn)
    turnBone(pose, BONE.neck, 1, 0, 0, BREATH.neck * air - 0.4 * w.nod.x)
    turnBone(pose, BONE.head, 0, 1, 0, 0.55 * turn)
    turnBone(pose, BONE.head, 1, 0, 0, -0.6 * w.nod.x)
    turnBone(pose, BONE.head, 0, 0, 1, -0.75 * (roll + back) + 0.05 * turn)
    for (const a of ARMS) {
      // shoulders up with the breath, the arms go on hanging; they trail behind the hips as those go across
      const lift = a.s * BREATH.shoulder * air
      turnBone(pose, a.clavicle, 0, 0, 1, lift)
      turnBone(pose, a.upper, 0, 0, 1, -0.8 * lift - 0.6 * (roll + back) + 0.05 * (w.trail.x - w.weight.x))
      turnBone(pose, a.upper, 1, 0, 0, -0.012 * air - 0.03 * a.s * (over - 0.5))
      turnBone(pose, a.lower, 1, 0, 0, -0.035 * air)
    }
    const up = w.raise.x
    if (up > 1e-3) {
      const { upper, lower } = ARMS[1]
      turnBone(pose, upper, 1, 0, 0, LOOK.upper * up)
      turnBone(pose, upper, 0, 0, 1, LOOK.inward * up)
      turnBone(pose, lower, 1, 0, 0, LOOK.elbow * up)
      turnBone(pose, lower, 0, 1, 0, LOOK.across * up)
      turnBone(pose, lower, 0, 0, 1, LOOK.roll * up)
    }
    for (const f of this.fingers) f.q.slerpQuaternions(f.open, f.shut, 0.92 * w.fist.x + 0.08 * up)
    placeJoints(joints, pose, rest, FINGER_START)
    for (const f of this.feet) solveLeg(pose, joints, rest, f.side, f.ankle, f.hint, f.flat)
    for (const { i, q } of this.to) q.fromArray(pose.rot, i * 4)
  }

  /** The menu's own pose again. */
  reset(): void {
    for (const { i, q } of this.to) q.fromArray(this.own, i * 4)
    for (const f of this.fingers) f.q.copy(f.open)
    this.hips.x = this.hipsX
    this.hips.z = this.hipsZ
  }
}
