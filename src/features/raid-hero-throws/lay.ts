// A throw on a body: over whatever stands on the bones once the library and every layer have posed them, before the boots'
// last touch of the ground. What was on the bones is what the figure comes out of and goes back into, so nothing jumps.
import * as THREE from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { quatCopy } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, BONES, FINGER_START, canonBone, type RigRest } from '../../game/motion-rig.ts'
import { reachFor } from './arm.ts'
import { AT, THROW, type ThrowClock } from './rules.ts'

const RAD = Math.PI / 180
const LEG = 0.86
/** 1 for the hips and the legs */
const LOWER = new Uint8Array(FINGER_START)
LOWER[BONE.pelvis] = 1
for (const l of LEG_BONES) LOWER[l.thigh] = LOWER[l.calf] = LOWER[l.foot] = LOWER[l.ball] = 1

const FIG = makePose()
const J = makeJoints()
const FEET = new Float32Array(6)
const TURN = [new Float32Array(4), new Float32Array(4)] as const
const FOOT = new Float32Array(3)
/** a wrist's place and the way its elbow points */
const ARM = new Float64Array(6)
const Q = new THREE.Quaternion()

/** `o` = the throw as the clock has it, over `base`. The right boot stays where it stands, the left one steps out. */
export function poseThrow(o: Pose, clock: ThrowClock, base: Pose, rest: RigRest): Pose {
  const { row } = clock
  const w = clock.weight
  const k = rest.leg / LEG
  copyPose(o, base)
  placeJoints(J, o, rest, FINGER_START)
  for (let s = 0; s < 2; s++) {
    const b = LEG_BONES[s].foot
    for (let i = 0; i < 3; i++) FEET[s * 3 + i] = J.pos[b * 3 + i]
    quatCopy(TURN[s], 0, J.turn, b * 4)
  }
  const out = clock.stride
  FEET[1] += clock.lift * k
  FEET[2] += out * THROW.far * k
  const lean = row[AT.lean] * RAD
  const twist = row[AT.twist] * RAD
  // (the hips come and go with the figure's weight; between two boots they stand half a step ahead)
  o.hips[1] -= (row[AT.down] * w * k) / rest.leg
  o.hips[2] += ((row[AT.fwd] * w + out * THROW.far * 0.4) * k) / rest.leg
  turnBone(o, BONE.pelvis, 0, 1, 0, twist * 0.3 * w)
  turnBone(o, BONE.pelvis, 1, 0, 0, lean * 0.3 * w)
  turnBone(o, BONE.spine1, 0, 1, 0, twist * 0.2)
  turnBone(o, BONE.spine2, 0, 1, 0, twist * 0.25)
  turnBone(o, BONE.spine3, 0, 1, 0, twist * 0.25)
  turnBone(o, BONE.spine1, 1, 0, 0, lean * 0.25)
  turnBone(o, BONE.spine2, 1, 0, 0, lean * 0.25)
  turnBone(o, BONE.spine3, 1, 0, 0, lean * 0.2)
  // the eyes stay on the road
  turnBone(o, BONE.neck, 0, 1, 0, -twist * 0.5)
  turnBone(o, BONE.head, 0, 1, 0, -twist * 0.4)
  turnBone(o, BONE.neck, 1, 0, 0, -lean * 0.35)
  turnBone(o, BONE.head, 1, 0, 0, -lean * 0.35)

  placeJoints(J, o, rest, FINGER_START)
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < 3; i++) FOOT[i] = FEET[s * 3 + i]
    solveLeg(o, J, rest, s as 0 | 1, FOOT, null, TURN[s])
  }
  // (the wrists are written down for a hero who stands over their boots: they go along with the hips' step)
  const ahead = out * THROW.far * 0.4
  for (let s = 0; s < 2; s++) {
    const to = s ? AT.right : AT.left
    const elbow = s ? AT.elbowR : AT.elbowL
    ARM[0] = row[to] * k
    ARM[1] = row[to + 1] * k
    ARM[2] = (row[to + 2] + ahead) * k
    ARM[3] = row[elbow]
    ARM[4] = row[elbow + 1]
    ARM[5] = row[elbow + 2]
    reachFor(o, J, s as 0 | 1, ARM)
    turnBone(o, s ? BONE.handR : BONE.handL, 1, 0, 0, -row[AT.palm] * 55 * RAD)
  }
  return o
}

/** The bones of one body, and what stood on them. */
export class Layer {
  private readonly bones: (THREE.Object3D | null)[]
  private readonly was = new Float32Array(FINGER_START * 4)
  private readonly hips = new THREE.Vector3()

  constructor(root: THREE.Object3D) {
    const at = new Map<string, THREE.Object3D>()
    root.traverse((o) => {
      const n = canonBone(o.name)
      if (n && !at.has(n)) at.set(n, o)
    })
    this.bones = BONES.slice(0, FINGER_START).map((n, i) => (i ? at.get(n) ?? null : null))
  }

  lay(body: MotionBody, clock: ThrowClock): void {
    const { bones, was } = this
    const upper = clock.weight
    const lower = clock.legs
    if (upper <= 0 && lower <= 0) return
    for (let i = 1; i < FINGER_START; i++) {
      const q = bones[i]?.quaternion
      if (!q) continue
      was[i * 4] = q.x
      was[i * 4 + 1] = q.y
      was[i * 4 + 2] = q.z
      was[i * 4 + 3] = q.w
    }
    const pelvis = bones[BONE.pelvis]
    if (pelvis) this.hips.copy(pelvis.position)
    body.write(poseThrow(FIG, clock, body.graph.pose, body.rest))
    for (let i = 1; i < FINGER_START; i++) {
      const k = LOWER[i] ? lower : upper
      if (k >= 1) continue
      const q = bones[i]?.quaternion
      if (q) q.copy(Q.set(was[i * 4], was[i * 4 + 1], was[i * 4 + 2], was[i * 4 + 3]).slerp(q, k))
    }
    if (pelvis && lower < 1) pelvis.position.lerp(this.hips, 1 - lower)
  }
}
