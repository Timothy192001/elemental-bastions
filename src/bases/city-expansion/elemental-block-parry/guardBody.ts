// Puts the guard on a fighter's bones (three.js), over whatever clip moved them this frame, and takes it off again before the
// next: on every body and outfit of the game, for they share one skeleton. Back, hips and feet are the hit reactions' own
// layer (feet stay where they stand, knees within their range); the arms are braced here, elbows down and never locked.
import * as THREE from 'three'
import { ReactionBody } from '../../../combat/hit-reactions/body.ts'
import { LIMIT } from '../../../combat/hit-reactions/config.ts'
import { SHAPES } from '../../../game/hand-pose.ts'
import { limitReach, middle } from '../../../combat/hit-reactions/limits.ts'
import { clearPose, makePose } from '../../../combat/hit-reactions/pose.ts'
import type { GuardPose, Vec3 } from './guardStance.ts'

interface Arm {
  upper: THREE.Object3D
  lower: THREE.Object3D
  hand: THREE.Object3D
  /** 1 left, -1 right */
  side: number
  /** a straight wrist (the hand's own turn at rest), and the way the palm looks, in the hand's space */
  straight: THREE.Quaternion
  palm: THREE.Vector3
  fingers: Joint[]
  /** the forearm's turn last time (radians; null: the guard was down): it goes on from there, never the other way round */
  roll: number | null
}
/** A joint of a finger: its turn with the hand flat, the axis it folds about (its own space), and how far, open and in a fist. */
interface Joint {
  bone: THREE.Object3D
  flat: THREE.Quaternion
  axis: THREE.Vector3
  open: number
  fist: number
  was: THREE.Quaternion
}

const [A, B, C, line, pole, want, joint, u, v, left, ahead, mid, axis] = Array.from({ length: 13 }, () => new THREE.Vector3())
const [q1, q2, q3, root] = Array.from({ length: 4 }, () => new THREE.Quaternion())

/** Turn a bone by `q`, given in the world. */
function turn(bone: THREE.Object3D, q: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(q2)
  bone.quaternion.premultiply(q3.copy(q2).invert().multiply(q).multiply(q2))
  bone.updateWorldMatrix(false, true)
}

export class GuardBody {
  private readonly base: ReactionBody
  private readonly root: THREE.Object3D
  private readonly arms: Arm[]
  private readonly pose = makePose()
  private on = false

  private constructor(root: THREE.Object3D, base: ReactionBody, arms: Arm[]) {
    this.root = root
    this.base = base
    this.arms = arms
  }

  /** Null when the body lacks a bone this needs. */
  static of(root: THREE.Object3D): GuardBody | null {
    const base = ReactionBody.of(root)
    if (!base) return null
    let skeleton: THREE.Skeleton | null = null
    root.traverse((o) => {
      const s = (o as THREE.SkinnedMesh).skeleton
      if (s && s.bones.length > (skeleton?.bones.length ?? 0)) skeleton = s
    })
    const sk = skeleton as THREE.Skeleton | null
    if (!sk) return null
    const bound = (name: string): THREE.Matrix4 | null => {
      const i = sk.bones.findIndex((b) => b.name === name)
      return i < 0 ? null : new THREE.Matrix4().copy(sk.boneInverses[i]).invert()
    }
    const at = (name: string): THREE.Vector3 | null => {
      const m = bound(name)
      return m && new THREE.Vector3().setFromMatrixPosition(m)
    }
    const turnOf = (m: THREE.Matrix4): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m))
    const arms: Arm[] = []
    for (const s of ['l', 'r'] as const) {
      const [fore, hand] = [bound(`lowerarm_${s}`), bound(`hand_${s}`)]
      const [wrist, index, pinky] = [at(`hand_${s}`), at(`index_01_${s}`), at(`pinky_01_${s}`)]
      if (!fore || !hand || !wrist || !index || !pinky) return null
      const handTurn = turnOf(hand)
      // the palm: square to the line of the knuckles and the way the fingers go
      const fingers = index.clone().add(pinky).multiplyScalar(0.5).sub(wrist)
      const palm = fingers.clone().cross(index.sub(pinky)).normalize().multiplyScalar(s === 'l' ? -1 : 1)
      const toPalm = fingers.clone().normalize()
      const fold = index.clone().addScaledVector(toPalm, -index.dot(toPalm)).normalize()
      // (folding about it brings the fingers to the palm, not to the back of the hand)
      if (fold.clone().cross(toPalm).dot(palm) < 0) fold.negate()
      const joints: Joint[] = []
      for (const f of ['index', 'middle', 'ring', 'pinky', 'thumb'] as const) for (const n of [1, 2, 3] as const) {
        const name = `${f}_0${n}_${s}`
        const bone = root.getObjectByName(name)
        const [own, over] = [bound(name), bone?.parent && bound(bone.parent.name)]
        if (!bone || !own || !over) continue
        const ownTurn = turnOf(own)
        const curl = (shape: 'palm' | 'fist'): number => (f === 'thumb' ? (n > 1 && shape === 'fist' ? 0.9 : 0) : SHAPES[shape].fingers[f][`c${n}`])
        joints.push({
          bone, flat: turnOf(over).invert().multiply(ownTurn), axis: fold.clone().applyQuaternion(ownTurn.clone().invert()),
          open: curl('palm'), fist: curl('fist'), was: bone.quaternion.clone(),
        })
      }
      arms.push({
        upper: root.getObjectByName(`upperarm_${s}`)!,
        lower: root.getObjectByName(`lowerarm_${s}`)!,
        hand: root.getObjectByName(`hand_${s}`)!,
        side: s === 'l' ? 1 : -1,
        straight: turnOf(fore).invert().multiply(handTurn),
        palm: palm.applyQuaternion(handTurn.clone().invert()),
        fingers: joints,
        roll: null,
      })
    }
    return new GuardBody(root, base, arms)
  }

  /** The body as its clip left it. Call before the clip moves it on. */
  undo(): void {
    if (this.on) for (const a of this.arms) for (const f of a.fingers) f.bone.quaternion.copy(f.was)
    this.on = false
    this.base.undo()
  }

  /** After the clip. `planted`: on its feet, so they stay where they are while the hips sink. */
  apply(p: GuardPose, planted = true): void {
    const w = p.weight
    if (w <= 0.001) {
      for (const a of this.arms) a.roll = null
      return
    }
    this.on = true
    const r = clearPose(this.pose)
    r.twist = -p.twist * w
    r.pitch = p.pitch * w
    r.drop = planted ? p.drop * w : 0
    // the eyes stay on the opponent
    r.headTwist = p.twist * 0.85 * w
    r.headPitch = -p.pitch * 0.6 * w
    this.base.apply(r, planted)

    this.root.getWorldQuaternion(root)
    left.set(1, 0, 0).applyQuaternion(root)
    ahead.set(0, 0, 1).applyQuaternion(root)
    this.arms[0].upper.getWorldPosition(mid).add(this.arms[1].upper.getWorldPosition(v)).multiplyScalar(0.5)
    const from = mid.clone()
    this.brace(this.arms[0], from, p.lead, p.leadPalm, p.leadFist, w)
    this.brace(this.arms[1], from, p.rear, p.rearPalm, p.rearFist, w)
  }

  /** Both elbows' and both knees' flex now (radians; below 0: bent the wrong way). */
  flex(): { elbows: number[]; knees: number[] } {
    return this.base.flex()
  }

  private world(out: THREE.Vector3, d: Readonly<Vec3>): THREE.Vector3 {
    return out.set(0, d[1], 0).addScaledVector(left, d[0]).addScaledVector(ahead, d[2])
  }

  private brace(arm: Arm, from: THREE.Vector3, to: Readonly<Vec3>, palm: Readonly<Vec3>, fist: number, w: number): void {
    arm.upper.getWorldPosition(A)
    arm.lower.getWorldPosition(B)
    arm.hand.getWorldPosition(C)
    const a = A.distanceTo(B)
    const b = B.distanceTo(C)
    // where the hand goes: its place in the guard, as far as the guard is up
    this.world(want, to).multiplyScalar(a + b).add(from)
    want.lerpVectors(C, want, w)
    // the elbow hangs under the forearm, a little out from the ribs
    pole.copy(B).sub(A)
    line.copy(C).sub(A).normalize()
    pole.addScaledVector(line, -pole.dot(line)).normalize()
    pole.multiplyScalar(1 - w).addScaledVector(this.world(u, [arm.side * 0.4, -1, -0.25]).normalize(), w)

    line.copy(want).sub(A)
    const d = limitReach(a, b, line.length(), LIMIT.elbow)
    line.normalize()
    pole.addScaledVector(line, -pole.dot(line)).normalize()
    const [along, out] = middle(a, b, d)
    joint.copy(A).addScaledVector(line, along).addScaledVector(pole, out)
    want.copy(A).addScaledVector(line, d)
    turn(arm.upper, q1.setFromUnitVectors(u.copy(B).sub(A).normalize(), v.copy(joint).sub(A).normalize()))
    arm.lower.getWorldPosition(B)
    arm.hand.getWorldPosition(C)
    turn(arm.lower, q1.setFromUnitVectors(u.copy(C).sub(B).normalize(), v.copy(want).sub(B).normalize()))

    for (const f of arm.fingers) {
      f.was.copy(f.bone.quaternion)
      f.bone.quaternion.slerp(q1.copy(f.flat).multiply(q3.setFromAxisAngle(f.axis, f.open + (f.fist - f.open) * fist)), w)
    }

    // a straight wrist, and the palm turned the way it guards: the forearm takes most of the turn, the wrist the rest
    arm.hand.quaternion.slerp(arm.straight, w)
    arm.hand.updateWorldMatrix(false, true)
    axis.copy(want).sub(arm.lower.getWorldPosition(B)).normalize()
    this.world(joint, palm)
    joint.addScaledVector(axis, -joint.dot(axis))
    if (joint.lengthSq() < 1e-4) return
    joint.normalize()
    u.copy(arm.palm).applyQuaternion(arm.hand.getWorldQuaternion(q1))
    u.addScaledVector(axis, -u.dot(axis)).normalize()
    let angle = Math.atan2(axis.dot(v.crossVectors(u, joint)), u.dot(joint))
    if (arm.roll !== null) angle += Math.PI * 2 * Math.round((arm.roll - angle) / (Math.PI * 2))
    arm.roll = angle
    angle *= w
    turn(arm.lower, q1.setFromAxisAngle(axis, angle * 0.65))
    turn(arm.hand, q1.setFromAxisAngle(axis, angle * 0.35))
  }
}
