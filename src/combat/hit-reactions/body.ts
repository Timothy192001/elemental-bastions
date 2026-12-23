// Puts a reaction on a captain's bones (three.js), over whatever clip moved them this frame, and takes it off again before
// the next: the same on every body and in every outfit, for they all share one skeleton.
import * as THREE from 'three'
import { LIMIT } from './config.ts'
import { flexOf, limitReach, middle, type Range } from './limits.ts'
import type { ReactionPose } from './pose.ts'

interface Limb {
  upper: THREE.Object3D
  lower: THREE.Object3D
  end: THREE.Object3D
  range: Range
  /** the way the middle joint points out when the limb bends (elbows back, knees ahead), in the upper bone's space */
  out: THREE.Vector3
}
type V3 = THREE.Vector3

const UP = new THREE.Vector3(0, 1, 0)
const q1 = new THREE.Quaternion()
const q2 = new THREE.Quaternion()
const q3 = new THREE.Quaternion()
const [left, ahead, A, B, C, line, pole, want, tmp] = Array.from({ length: 9 }, () => new THREE.Vector3())

/** Turn a bone by `q`, given in the world. */
function turn(bone: THREE.Object3D, q: THREE.Quaternion): void {
  // (in the parent's own turn: parent^-1 · q · parent)
  const on = bone.parent!.getWorldQuaternion(q2)
  bone.quaternion.premultiply(q3.copy(on).invert().multiply(q).multiply(on))
  bone.updateWorldMatrix(false, true)
}
function turnAbout(bone: THREE.Object3D | undefined, axis: V3, angle: number): void {
  if (bone?.parent && Math.abs(angle) > 1e-5) turn(bone, q1.setFromAxisAngle(axis, angle))
}

export class ReactionBody {
  private readonly bone = new Map<string, THREE.Object3D>()
  private readonly arms: Limb[] = []
  private readonly legs: Limb[] = []
  private readonly moved: THREE.Object3D[] = []
  private readonly was: THREE.Quaternion[] = []
  private readonly hips = new THREE.Vector3()
  private on = false

  private constructor(private readonly root: THREE.Object3D) {}

  /** Null when the body lacks a bone this needs. */
  static of(root: THREE.Object3D): ReactionBody | null {
    const it = new ReactionBody(root)
    const names = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head']
    for (const s of ['l', 'r']) names.push(`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, `thigh_${s}`, `calf_${s}`, `foot_${s}`)
    for (const n of names) {
      const b = root.getObjectByName(n)
      if (!b?.parent) return null
      it.bone.set(n, b)
    }
    it.moved.push(...it.bone.values())
    it.was.push(...it.moved.map((b) => b.quaternion.clone()))
    return it.measure() ? it : null
  }

  /** Which way elbows and knees fold, from the skeleton as its meshes were bound to it: standing, arms out, palms down. */
  private measure(): boolean {
    let skin: THREE.Skeleton | null = null
    this.root.traverse((o) => {
      const s = (o as THREE.SkinnedMesh).skeleton
      if (s && s.bones.includes(this.bone.get('pelvis') as THREE.Bone) && s.bones.length > (skin?.bones.length ?? 0)) skin = s
    })
    const sk = skin as THREE.Skeleton | null
    if (!sk) return false
    const bound = (n: string): THREE.Matrix4 | null => {
      const i = sk.bones.indexOf(this.bone.get(n) as THREE.Bone)
      return i < 0 ? null : new THREE.Matrix4().copy(sk.boneInverses[i]).invert()
    }
    const at = (n: string): V3 | null => {
      const m = bound(n)
      return m && new THREE.Vector3().setFromMatrixPosition(m)
    }
    const [hip, neck, armL, armR] = ['pelvis', 'neck_01', 'upperarm_l', 'upperarm_r'].map(at)
    if (!hip || !neck || !armL || !armR) return false
    // (the file's own axes may lie anyhow: the body says which way it faces)
    const face = armL.sub(armR).cross(neck.sub(hip)).normalize()
    for (const s of ['l', 'r']) {
      for (const [list, u, l, e, range, way] of [
        [this.arms, 'upperarm', 'lowerarm', 'hand', LIMIT.elbow, -1],
        [this.legs, 'thigh', 'calf', 'foot', LIMIT.knee, 1],
      ] as const) {
        const m = bound(`${u}_${s}`)
        if (!m) return false
        const own = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m)).invert()
        const get = (n: string) => this.bone.get(`${n}_${s}`)!
        list.push({ upper: get(u), lower: get(l), end: get(e), range, out: face.clone().multiplyScalar(way).applyQuaternion(own) })
      }
    }
    return true
  }

  /** The body as its clip left it. Call before the clip moves it on. */
  undo(): void {
    if (!this.on) return
    this.moved.forEach((b, i) => b.quaternion.copy(this.was[i]))
    this.bone.get('pelvis')!.position.copy(this.hips)
    this.on = false
  }

  /** `planted`: on its feet, so they stay where they stand (or slide where the reaction has them) while the hips move. */
  apply(p: ReactionPose, planted: boolean): void {
    const pelvis = this.bone.get('pelvis')!
    this.moved.forEach((b, i) => this.was[i].copy(b.quaternion))
    this.hips.copy(pelvis.position)
    this.on = true
    this.root.updateWorldMatrix(true, true)
    const size = this.root.getWorldScale(tmp).y
    this.axes()
    // where the feet stand, and how
    const feet = this.legs.map((l) => ({ at: l.end.getWorldPosition(new THREE.Vector3()), turn: l.end.getWorldQuaternion(new THREE.Quaternion()) }))

    if (Math.abs(p.spin) > 1e-4) {
      turnAbout(pelvis, UP, p.spin)
      left.applyAxisAngle(UP, p.spin)
      ahead.applyAxisAngle(UP, p.spin)
    }
    pelvis.getWorldPosition(A)
    A.addScaledVector(left, p.hipX * size).addScaledVector(ahead, p.hipZ * size)
    A.y += (p.lift - (planted ? p.drop : 0)) * size
    pelvis.position.copy(pelvis.parent!.worldToLocal(A))
    pelvis.updateWorldMatrix(false, true)

    // the back takes the blow from the middle up, the head comes on top
    ;[0.22, 0.33, 0.45].forEach((k, i) => this.lean(`spine_0${i + 1}`, p.pitch * k, p.roll * k, p.twist * k))
    this.lean('neck_01', p.headPitch * 0.4, p.headRoll * 0.5, p.headTwist * 0.3)
    this.lean('Head', p.headPitch * 0.6, p.headRoll * 0.5, p.headTwist * 0.7)

    this.arms.forEach((l, i) => {
      turnAbout(l.upper, ahead, i === 0 ? p.armOutL : -p.armOutR)
      turnAbout(l.upper, left, -(i === 0 ? p.armFwdL : p.armFwdR))
      this.bendTo(l, p.elbow)
    })
    this.legs.forEach((l, i) => {
      if (!planted) return this.bendTo(l, p.tuck)
      const f = feet[i]
      // the foot on the side the body is pushed to slides (the right one for a push straight back, the left for one ahead)
      const slides = p.footX !== 0 ? (p.footX > 0) === (i === 0) : (p.footZ > 0) === (i === 0)
      if (slides) f.at.addScaledVector(left, p.footX * size).addScaledVector(ahead, p.footZ * size)
      this.reach(l, f.at)
      // (the sole stays as it stood)
      l.end.parent!.getWorldQuaternion(q1).invert()
      l.end.quaternion.copy(q1.multiply(f.turn))
      l.end.updateWorldMatrix(false, true)
    })
  }

  /** The flex of both elbows and both knees now (radians, in the order left, right), below 0: bent the wrong way. */
  flex(): { elbows: number[]; knees: number[] } {
    this.root.updateWorldMatrix(true, true)
    const of = (l: Limb): number => {
      const [a, b, d] = this.span(l)
      return flexOf(a, b, d) * (this.folded(l) < 0 ? -1 : 1)
    }
    return { elbows: this.arms.map(of), knees: this.legs.map(of) }
  }

  private axes(): void {
    this.root.getWorldQuaternion(q1)
    left.set(1, 0, 0).applyQuaternion(q1)
    ahead.set(0, 0, 1).applyQuaternion(q1)
  }

  private lean(name: string, pitch: number, roll: number, twist: number): void {
    const b = this.bone.get(name)
    turnAbout(b, left, pitch)
    turnAbout(b, ahead, roll)
    turnAbout(b, UP, twist)
  }

  /** Both bones' lengths and how far apart the ends are; A, B, C: where the limb begins, bends and ends. */
  private span(l: Limb): [number, number, number] {
    l.upper.getWorldPosition(A)
    l.lower.getWorldPosition(B)
    l.end.getWorldPosition(C)
    return [A.distanceTo(B), B.distanceTo(C), A.distanceTo(C)]
  }

  /** How much the middle joint is out on its own side of the line (-1..1), after `span`; 0 when it is all but straight.
   *  Leaves the line and that side in `line` and `pole`. */
  private folded(l: Limb): number {
    line.copy(C).sub(A).normalize()
    pole.copy(l.out).applyQuaternion(l.upper.getWorldQuaternion(q1))
    pole.addScaledVector(line, -pole.dot(line)).normalize()
    tmp.copy(B).sub(A)
    tmp.addScaledVector(line, -tmp.dot(line))
    const far = tmp.length()
    return far < 0.01 ? 0 : tmp.dot(pole) / far
  }

  /** Bend a limb `more`, within what its joint allows. */
  private bendTo(l: Limb, more: number): void {
    const [a, b, d] = this.span(l)
    const flex = flexOf(a, b, d) + more
    const to = limitReach(a, b, Math.sqrt(Math.max(0, a * a + b * b + 2 * a * b * Math.cos(Math.min(Math.PI, flex)))), l.range)
    if (Math.abs(to - d) < 1e-5 && this.folded(l) > -0.3) return
    want.copy(C).sub(A).setLength(to).add(A)
    this.reach(l, want)
  }

  /** Put the end of a limb at `to`, as near as its joint allows, the joint on its own side. */
  private reach(l: Limb, to: V3): void {
    const [a, b] = this.span(l)
    const side = this.folded(l)
    // where the joint is out to already, unless that is the wrong way
    if (side > -0.3 && tmp.length() > 0.01) pole.copy(tmp)
    line.copy(to).sub(A)
    const d = limitReach(a, b, line.length(), l.range)
    line.normalize()
    pole.addScaledVector(line, -pole.dot(line)).normalize()
    const [along, out] = middle(a, b, d)
    const joint = new THREE.Vector3().copy(A).addScaledVector(line, along).addScaledVector(pole, out)
    const end = new THREE.Vector3().copy(A).addScaledVector(line, d)
    this.aim(l.upper, B.sub(A), tmp.copy(joint).sub(A))
    l.end.getWorldPosition(C)
    l.lower.getWorldPosition(B)
    this.aim(l.lower, C.sub(B), end.sub(B))
  }

  private aim(bone: THREE.Object3D, from: V3, to: V3): void {
    turn(bone, q1.setFromUnitVectors(from.normalize(), to.normalize()))
  }
}
