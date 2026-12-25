// What the robe's own solver (`RobeMotion`: coat, hem, sash, hood, hair) does not move: wide sleeves and their cuffs, and
// the bones of a cloak where a fighter has some. Each hangs on the springs and hard limits of `src/character`'s strands.
import * as THREE from 'three'
import { Strand, strandFor, type StrandKind } from '../../character/secondary-motion/index.ts'

/** From the bone's joint to the loose end: along the arm, down from it (m, on a fighter as bound: thighs of 0.42 m). */
const SLEEVE = { along: 0.19, down: 0.09, share: 1 }
const CUFF = { along: 0.35, down: 0.08, share: 0.55 }
const CLOAK = { out: 0.1, down: 0.8 }

interface Hung {
  strand: Strand
  bone: THREE.Object3D
  parent: THREE.Object3D
  share: number
  /** in the parent bone's space */
  end: THREE.Vector3
  out: THREE.Vector3
  side: THREE.Vector3
  down: THREE.Vector3
  /** the pose it was given, and what was made of it */
  base: THREE.Quaternion
  shown: THREE.Quaternion
}

const V = new THREE.Vector3()
const P = new THREE.Vector3()
const Q = new THREE.Quaternion()
const S = new THREE.Vector3()
const TURN = new THREE.Quaternion()
const AT = { end: [0, 0, 0], out: [0, 0, 0], side: [0, 0, 0], down: [0, 0, 0], air: [0, 0, 0] }

export class Sleeves {
  private readonly hung: Hung[] = []

  /** Null when this body has nothing of the kind. `weight`: how heavy its cloth is (1 = as usual). */
  static find(skeleton: THREE.Skeleton, weight = 1): Sleeves | null {
    const s = new Sleeves(skeleton, weight)
    return s.hung.length ? s : null
  }

  private constructor(skeleton: THREE.Skeleton, weight: number) {
    // measured where the body was bound, not as it happens to stand
    const bind = new Map<THREE.Object3D, THREE.Matrix4>(skeleton.bones.map((b, i) => [b, skeleton.boneInverses[i].clone().invert()]))
    const joint = (n: string): THREE.Vector3 | null => {
      const b = skeleton.bones.find((x) => x.name === n)
      return b ? new THREE.Vector3().setFromMatrixPosition(bind.get(b)!) : null
    }
    const [hips, head, l, r, knee] = ['pelvis', 'Head', 'thigh_l', 'thigh_r', 'calf_l'].map(joint)
    if (!hips || !head || !l || !r || !knee) return
    const up = head.sub(hips).normalize()
    const left = l.clone().sub(r)
    left.addScaledVector(up, -left.dot(up)).normalize()
    const front = new THREE.Vector3().crossVectors(left, up)
    const metre = l.distanceTo(knee) / 0.42

    const hang = (bone: THREE.Object3D, kind: StrandKind, share: number, end: THREE.Vector3, out: THREE.Vector3, side: THREE.Vector3, down: THREE.Vector3): void => {
      const parent = bone.parent
      const back = parent && bind.get(parent)?.clone().invert()
      if (!parent || !back) return
      const way = (v: THREE.Vector3): THREE.Vector3 => v.clone().transformDirection(back)
      this.hung.push({
        strand: new Strand(kind, weight, this.hung.length * 1.7), bone, parent, share,
        end: end.applyMatrix4(back), out: way(out), side: way(side), down: way(down), base: bone.quaternion.clone(), shown: new THREE.Quaternion(NaN),
      })
    }
    for (const bone of skeleton.bones) {
      if (bone.userData.cloth || bone.userData.hang) continue // (another layer's)
      const at = new THREE.Vector3().setFromMatrixPosition(bind.get(bone)!)
      const arm = /^(sleeve|cuff)_([lr])$/.exec(bone.name)
      if (arm) {
        const hand = joint(`hand_${arm[2]}`)
        const shoulder = joint(`upperarm_${arm[2]}`)
        if (!hand || !shoulder) continue
        const along = hand.sub(shoulder).normalize()
        const below = up.clone().negate()
        below.addScaledVector(along, -below.dot(along)).normalize()
        const n = arm[1] === 'sleeve' ? SLEEVE : CUFF
        const end = at.clone().addScaledVector(along, n.along * metre).addScaledVector(below, n.down * metre)
        hang(bone, 'robe', n.share, end, below, new THREE.Vector3().crossVectors(along, below), along)
      } else if (strandFor(bone.name)?.kind === 'cloak') {
        const out = front.clone().negate()
        hang(bone, 'cloak', 1, at.clone().addScaledVector(out, CLOAK.out * metre).addScaledVector(up, -CLOAK.down * metre), out, left, up.clone().negate())
      }
    }
  }

  get count(): number {
    return this.hung.length
  }

  /** How far each swings now (radians), for checks. */
  get swings(): { name: string; out: number; side: number }[] {
    return this.hung.map((h) => ({ name: h.bone.name, out: h.strand.out.x * h.share, side: h.strand.side.x * h.share }))
  }

  /** At rest in the pose it was given. */
  reset(): void {
    for (const h of this.hung) {
      h.strand.reset()
      this.undo(h)
    }
  }

  private undo(h: Hung): void {
    // (a pose written since is a new one; the same numbers as we left are ours)
    if (h.bone.quaternion.equals(h.shown)) h.bone.quaternion.copy(h.base)
    else h.base.copy(h.bone.quaternion)
  }

  /** Once a frame, after the body is posed and with its world matrices current. `wind`: m/s in the world. */
  update(dt: number, wind: { readonly x: number; readonly z: number }): void {
    if (!(dt > 0)) return
    AT.air[0] = wind.x
    AT.air[2] = wind.z
    for (let i = 0; i < this.hung.length; i++) {
      const h = this.hung[i]
      this.undo(h)
      h.parent.matrixWorld.decompose(P, Q, S)
      V.copy(h.end).applyMatrix4(h.parent.matrixWorld).toArray(AT.end)
      V.copy(h.out).applyQuaternion(Q).toArray(AT.out)
      V.copy(h.side).applyQuaternion(Q).toArray(AT.side)
      V.copy(h.down).applyQuaternion(Q).toArray(AT.down)
      h.strand.step(dt, AT.end, AT.out, AT.side, AT.down, AT.air)
      const a = h.strand.out.x * h.share
      const b = h.strand.side.x * h.share
      const swing = Math.hypot(a, b)
      if (swing > 1e-5) {
        V.copy(h.out).multiplyScalar(a).addScaledVector(h.side, b)
        V.crossVectors(h.down, V).normalize()
        h.bone.quaternion.premultiply(TURN.setFromAxisAngle(V, swing))
      }
      h.shown.copy(h.bone.quaternion)
    }
  }
}
