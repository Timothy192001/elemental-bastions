// Puts a pose of poses.ts on a real body's bones: back and head by angles, hands and feet by place, with two-bone limbs
// that bend at the elbow and the knee and are never quite straight.
import * as THREE from 'three'
import type { BodyPose, HandAt } from './poses.ts'

interface Limb { side: 1 | -1; upper: THREE.Object3D; fore: THREE.Object3D; end: THREE.Object3D }
interface Arm extends Limb { middle: THREE.Object3D; index: THREE.Object3D; little: THREE.Object3D }

/** The straightest a limb gets, as a share of its length: about 35 degrees of bend in an elbow, 14 in a knee. */
export const REACH = { arm: 0.953, leg: 0.9925 } as const
/** Shoulder height of the body the poses were written on; everybody else's hands go by their own. */
const SHOULDER = 1.42

const V = Array.from({ length: 10 }, () => new THREE.Vector3())
const Q = Array.from({ length: 4 }, () => new THREE.Quaternion())
const M = [new THREE.Matrix4(), new THREE.Matrix4()]
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)

export class Poser {
  private readonly bones = new Map<string, THREE.Object3D>()
  private readonly rest: { bone: THREE.Object3D; turn: THREE.Quaternion; at: THREE.Vector3 }[] = []
  private readonly arms: Arm[] = []
  private size = 1
  private readonly legs: (Limb & { at: THREE.Vector3; turn: THREE.Quaternion })[] = []

  /** The body has to stand in its bind pose now, feet at the world's origin, facing +z. */
  constructor(bones: readonly THREE.Object3D[]) {
    for (const b of bones) {
      this.bones.set(b.name, b)
      this.rest.push({ bone: b, turn: b.quaternion.clone(), at: b.position.clone() })
    }
    const get = (n: string): THREE.Object3D => {
      const b = this.bones.get(n)
      if (!b) throw new Error(`no bone ${n}`)
      return b
    }
    for (const [s, side] of [['l', 1], ['r', -1]] as const) {
      this.arms.push({ side, upper: get(`upperarm_${s}`), fore: get(`lowerarm_${s}`), end: get(`hand_${s}`), middle: get(`middle_01_${s}`), index: get(`index_01_${s}`), little: get(`pinky_01_${s}`) })
      this.size = get(`upperarm_${s}`).getWorldPosition(new THREE.Vector3()).y / SHOULDER
      const foot = get(`foot_${s}`)
      // feet a hand apart, a little turned out, one a little ahead
      const out = new THREE.Quaternion().setFromAxisAngle(Y, side * 0.16)
      const at = foot.getWorldPosition(new THREE.Vector3())
      at.x = side * Math.max(0.1, Math.min(0.13, Math.abs(at.x)))
      at.z += side * 0.035
      this.legs.push({ side, upper: get(`thigh_${s}`), fore: get(`calf_${s}`), end: foot, at, turn: out.multiply(foot.getWorldQuaternion(new THREE.Quaternion())) })
    }
  }

  /** Everything but the fingers. */
  apply(p: BodyPose): void {
    for (const r of this.rest) {
      if (/^(index|middle|ring|pinky|thumb)_/.test(r.bone.name)) continue
      r.bone.quaternion.copy(r.turn)
      r.bone.position.copy(r.at)
    }
    const pelvis = this.bones.get('pelvis')!
    pelvis.parent!.updateWorldMatrix(true, true)
    const at = V[0].setFromMatrixPosition(pelvis.matrixWorld)
    at.x += p.hips[0]
    at.y += p.hips[1]
    at.z += p.hips[2]
    pelvis.position.copy(pelvis.parent!.worldToLocal(at))
    pelvis.updateWorldMatrix(false, true)
    for (const l of this.legs) {
      this.reach(l, V[8].copy(l.at), [0.12 * l.side, 0, 1], REACH.leg)
      this.face(l.end, l.turn)
    }
    this.turn('spine_01', p.waist, 0.55)
    this.turn('spine_02', p.waist, 0.45)
    this.turn('spine_03', p.chest, 1)
    this.turn('neck_01', p.neck, 1)
    this.turn('Head', p.head, 1)
    this.hand(this.arms[0], p.l)
    this.hand(this.arms[1], p.r)
  }

  /** Over the walk's clip: shoulders back and head up, as somebody walks who is not about to fight. */
  upright(back: number, head: number): void {
    this.turn('spine_02', [-back, 0, 0], 1)
    this.turn('Head', [head, 0, 0], 1)
  }

  private turn(name: string, a: readonly [number, number, number], k: number): void {
    const bone = this.bones.get(name)
    if (!bone) return
    const d = Q[0].setFromAxisAngle(Z, -a[2] * k)
    d.premultiply(Q[1].setFromAxisAngle(X, a[0] * k)).premultiply(Q[1].setFromAxisAngle(Y, a[1] * k))
    this.swing(bone, d)
  }

  /** Turn a bone by `d` in the world. */
  private swing(bone: THREE.Object3D, d: THREE.Quaternion): void {
    const p = bone.parent!.getWorldQuaternion(Q[3])
    bone.quaternion.premultiply(p).premultiply(d).premultiply(p.invert()).normalize()
    bone.updateWorldMatrix(false, true)
  }

  private face(bone: THREE.Object3D, world: THREE.Quaternion): void {
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(Q[3]).invert()).multiply(world)
    bone.updateWorldMatrix(false, true)
  }

  private point(bone: THREE.Object3D, dir: THREE.Vector3, tip: THREE.Object3D): void {
    const from = V[6].setFromMatrixPosition(bone.matrixWorld)
    this.swing(bone, Q[0].setFromUnitVectors(V[7].setFromMatrixPosition(tip.matrixWorld).sub(from).normalize(), dir))
  }

  private reach(l: Limb, target: THREE.Vector3, pole: readonly [number, number, number], most: number): void {
    const s = V[1].setFromMatrixPosition(l.upper.matrixWorld)
    const e = V[2].setFromMatrixPosition(l.fore.matrixWorld)
    const l1 = e.distanceTo(s)
    const l2 = V[3].setFromMatrixPosition(l.end.matrixWorld).distanceTo(e)
    const dir = V[3].copy(target).sub(s)
    const d = Math.max(Math.abs(l1 - l2) + 0.02, Math.min(dir.length(), (l1 + l2) * most))
    dir.normalize()
    target.copy(s).addScaledVector(dir, d)
    const to = V[4].set(pole[0], pole[1], pole[2])
    to.addScaledVector(dir, -to.dot(dir)).normalize()
    const c = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))
    e.copy(s).addScaledVector(dir, l1 * c).addScaledVector(to, l1 * Math.sqrt(1 - c * c))
    this.point(l.upper, V[5].copy(e).sub(s).normalize(), l.fore)
    s.setFromMatrixPosition(l.fore.matrixWorld)
    this.point(l.fore, V[5].copy(target).sub(s).normalize(), l.end)
  }

  private hand(a: Arm, h: HandAt): void {
    const side = a.side
    this.reach(a, V[8].set(h.at[0] * side, h.at[1], h.at[2]).multiplyScalar(this.size), [h.elbow[0] * side, h.elbow[1], h.elbow[2]], REACH.arm)
    const want = basis(M[0], V[1].set(h.fingers[0] * side, h.fingers[1], h.fingers[2]).normalize(), V[2].set(h.palm[0] * side, h.palm[1], h.palm[2]))
    const at = V[3].setFromMatrixPosition(a.end.matrixWorld)
    const along = V[4].setFromMatrixPosition(a.middle.matrixWorld).sub(at).normalize()
    const across = V[5].setFromMatrixPosition(a.index.matrixWorld).sub(at.setFromMatrixPosition(a.little.matrixWorld))
    const now = basis(M[1], along, across.cross(along).multiplyScalar(-side))
    // half of the hand's twist is the forearm's: a wrist does not turn on its own
    const d = Q[0].setFromRotationMatrix(want.multiply(now.transpose()))
    const axis = V[9].setFromMatrixPosition(a.end.matrixWorld).sub(V[3].setFromMatrixPosition(a.fore.matrixWorld)).normalize()
    const goal = d.clone().multiply(a.end.getWorldQuaternion(Q[2]))
    let twist = 2 * Math.atan2(d.x * axis.x + d.y * axis.y + d.z * axis.z, d.w)
    if (twist > Math.PI) twist -= Math.PI * 2
    if (twist < -Math.PI) twist += Math.PI * 2
    this.swing(a.fore, Q[1].setFromAxisAngle(axis, Math.max(-1.3, Math.min(1.3, twist)) * 0.5))
    this.face(a.end, goal)
  }
}

function basis(m: THREE.Matrix4, along: THREE.Vector3, face: THREE.Vector3): THREE.Matrix4 {
  const z = V[6].copy(face).addScaledVector(along, -face.dot(along)).normalize()
  return m.makeBasis(along, V[7].crossVectors(z, along), z)
}
