// The strands on a real body. `SecondaryRig.find` looks a skinned character over once: which of its bones carry loose
// things, which way is away from the body there, where the loose end is. `update` then turns those bones a little on top
// of whatever pose they were given. No geometry, no draw call, no shader: about ten bones a fighter.
//
// Bones that another system already swings (cloth-bones.ts's twins, captain.ts's hanging armour) are left alone.

import * as THREE from 'three'
import type { StyleId } from '../terms.ts'
import { BREEZE, STRANDS, breezeAt, type StrandKind } from './presets.ts'
import { Strand } from './strand.ts'

const DEG = Math.PI / 180
/** which bone is what, and where round the body it hangs (degrees from the front, + = to its left) */
const NAMES: readonly { is: RegExp; kind: StrandKind; place: number }[] = [
  { is: /^skirt_front_/, kind: 'robe', place: 30 },
  { is: /^skirt_back_/, kind: 'robe', place: 155 },
  { is: /^hem_front_/, kind: 'hem', place: 30 },
  { is: /^hem_back_/, kind: 'hem', place: 155 },
  { is: /^hood$/, kind: 'hood', place: 180 },
  { is: /cloak|cape/i, kind: 'cloak', place: 180 },
  { is: /sash|ribbon/i, kind: 'sash', place: 20 },
  { is: /hair|braid|ponytail|topknot/i, kind: 'hair', place: 180 },
]

/** What a bone of this name carries, or null. */
export function strandFor(name: string): { kind: StrandKind; place: number } | null {
  const n = NAMES.find((x) => x.is.test(name))
  if (!n) return null
  return { kind: n.kind, place: (/_r$/i.test(name) && n.place !== 180 ? -n.place : n.place) * DEG }
}

interface Hung {
  strand: Strand
  bone: THREE.Object3D
  parent: THREE.Object3D
  place: number
  /** in the parent bone's own space */
  end: THREE.Vector3
  out: THREE.Vector3
  side: THREE.Vector3
  down: THREE.Vector3
  /** the pose it was given, and what was made of it */
  base: THREE.Quaternion
  shown: THREE.Quaternion
}

const P = new THREE.Vector3()
const Q = new THREE.Quaternion()
const S = new THREE.Vector3()
const END = new THREE.Vector3()
const OUT = new THREE.Vector3()
const SIDE = new THREE.Vector3()
const DOWN = new THREE.Vector3()
const AXIS = new THREE.Vector3()
const TURN = new THREE.Quaternion()
const AIR = [0, 0, 0]
const V = { end: [0, 0, 0], out: [0, 0, 0], side: [0, 0, 0], down: [0, 0, 0] }

export class SecondaryRig {
  private t = Math.random() * 20

  private readonly hung: readonly Hung[]
  private readonly style: StyleId

  private constructor(hung: readonly Hung[], style: StyleId) {
    this.hung = hung
    this.style = style
  }

  /** How many bones it moves. */
  get count(): number {
    return this.hung.length
  }

  /** The swings now, for tests and the lab. */
  get swings(): { name: string; kind: StrandKind; out: number; side: number }[] {
    return this.hung.map((h) => ({ name: h.bone.name, kind: h.strand.kind, out: h.strand.out.x, side: h.strand.side.x }))
  }

  /** Null when nothing hangs loose on this body. */
  static find(root: THREE.Object3D, style: StyleId): SecondaryRig | null {
    let skeleton: THREE.Skeleton | null = null
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isSkinnedMesh && m.skeleton.bones.length > (skeleton?.bones.length ?? 0)) skeleton = m.skeleton
    })
    const skin = skeleton as THREE.Skeleton | null
    if (!skin) return null
    // everything is measured where the body was bound, not as it happens to stand
    const bind = new Map<THREE.Object3D, THREE.Matrix4>()
    skin.bones.forEach((b, i) => bind.set(b, new THREE.Matrix4().copy(skin.boneInverses[i]).invert()))
    const joint = (n: string): THREE.Vector3 | null => {
      const b = skin.bones.find((x) => x.name === n)
      return b ? new THREE.Vector3().setFromMatrixPosition(bind.get(b)!) : null
    }
    const [hips, head, l, r, knee] = ['pelvis', 'Head', 'thigh_l', 'thigh_r', 'calf_l'].map(joint)
    if (!hips || !head || !l || !r || !knee) return null
    const up = head.sub(hips).normalize()
    const left = l.clone().sub(r)
    left.addScaledVector(up, -left.dot(up)).normalize()
    const front = new THREE.Vector3().crossVectors(left, up)
    // (the units a file is bound in are its own: a thigh is 0.42 m)
    const metre = l.distanceTo(knee) / 0.42

    const hung: Hung[] = []
    for (const bone of skin.bones) {
      const what = strandFor(bone.name)
      const parent = bone.parent
      const at = bind.get(bone)
      const from = parent && bind.get(parent)
      if (!what || !parent || !at || !from || bone.userData.cloth || bone.userData.hang) continue
      const back = from.clone().invert()
      const local = (v: THREE.Vector3): THREE.Vector3 => v.clone().transformDirection(back)
      const out = left.clone().multiplyScalar(Math.sin(what.place)).addScaledVector(front, Math.cos(what.place))
      const side = left.clone().multiplyScalar(Math.cos(what.place)).addScaledVector(front, -Math.sin(what.place))
      const [wide, low] = STRANDS[what.kind].end
      const end = new THREE.Vector3().setFromMatrixPosition(at).addScaledVector(out, wide * metre).addScaledVector(up, -low * metre).applyMatrix4(back)
      hung.push({
        strand: new Strand(what.kind, BREEZE[style].weight, what.place + hung.length * 0.37), bone, parent, place: what.place,
        end, out: local(out), side: local(side), down: local(up).negate(), base: bone.quaternion.clone(), shown: new THREE.Quaternion(NaN),
      })
    }
    return hung.length ? new SecondaryRig(hung, style) : null
  }

  /** At rest: a new round, another fighter in this body. (Far leaps are noticed without it.) */
  reset(): void {
    for (const h of this.hung) {
      h.strand.reset()
      this.undo(h)
    }
  }

  private undo(h: Hung): void {
    // (a pose that was written since is a new one; the same numbers as we left are ours)
    if (h.bone.quaternion.equals(h.shown)) h.bone.quaternion.copy(h.base)
    else h.base.copy(h.bone.quaternion)
  }

  /** Once a frame, after the body is posed and with its world matrices current. `wind`: the world's there (m/s). */
  update(dt: number, wind: { x: number; z: number }): void {
    if (!(dt > 0)) return
    this.t += Math.min(dt, 0.1)
    for (const h of this.hung) {
      this.undo(h)
      h.parent.matrixWorld.decompose(P, Q, S)
      END.copy(h.end).applyMatrix4(h.parent.matrixWorld).toArray(V.end)
      OUT.copy(h.out).applyQuaternion(Q).toArray(V.out)
      SIDE.copy(h.side).applyQuaternion(Q).toArray(V.side)
      DOWN.copy(h.down).applyQuaternion(Q).toArray(V.down)
      breezeAt(this.style, this.t, h.place, AIR)
      AIR[0] += wind.x
      AIR[2] += wind.z
      h.strand.step(dt, V.end, V.out, V.side, V.down, AIR)
      const a = h.strand.out.x
      const b = h.strand.side.x
      const swing = Math.hypot(a, b)
      if (swing > 1e-5) {
        // hanging along `down`, it goes toward out * a + side * b: all in the parent's own space
        AXIS.copy(h.out).multiplyScalar(a).addScaledVector(h.side, b)
        AXIS.crossVectors(h.down, AXIS).normalize()
        h.bone.quaternion.premultiply(TURN.setFromAxisAngle(AXIS, swing))
      }
      h.shown.copy(h.bone.quaternion)
    }
  }
}
