// The loose cloth of a dropped-in character, on its bones: `addClothBones` (once a file, as the body is made) gives every
// bone a robe hangs on a twin that starts at the hips and lies exactly where the bone lies, and lends it a share of the
// cloth, more of it the lower it hangs. `ClothRig` turns the twins by cloth-swing.ts each frame. While nothing swings the
// body looks just as it was made.

import * as THREE from 'three'
import { CLOTH, ClothSwing, hemRipple, splitWeights, swingShare } from './cloth-swing.ts'

/** the parts that swing, by the name of their mesh, and how much of the hem does */
const LOOSE: readonly { words: RegExp; kind: 'skirt' | 'sash'; most: number }[] = [
  { words: /sash.?(ends?|tails?)|ribbon|tassel/i, kind: 'sash', most: 0.75 },
  { words: /coat|robe|skirt|cloak|cape|tabard|haori/i, kind: 'skirt', most: 0.62 },
]
/** a fighter that has cloth bones of its own (character-forge's 13, moved by its clips: motion-rig.ts CLOTH_START) */
const OWN = /^(skirt|hem)_(front|back)_[lr]$/
const CARRIES = /^(thigh|calf)_[lr]$|^pelvis$|^spine_01$/
/** ... already swings with each movement: this much is left for what only the game knows (where it runs, stops, turns) */
const BESIDE_OWN = 0.5
const MARK = 'cloth'

/** Adds the twins to `skeleton` and hands them their share of the cloth. How many there are now (0: nothing hangs loose). */
export function addClothBones(skeleton: THREE.Skeleton, meshes: readonly THREE.SkinnedMesh[]): number {
  const bone = new Map(skeleton.bones.map((b) => [b.name, b]))
  const hips = bone.get('pelvis')
  if (!hips || skeleton.bones.some((b) => b.userData[MARK])) return 0
  const waist = hips.getWorldPosition(new THREE.Vector3())
  const named = (m: THREE.Object3D): string => `${m.name} ${m.parent && !(m.parent as THREE.Bone).isBone ? m.parent.name : ''}`
  const loose = meshes.flatMap((m) => {
    const kind = LOOSE.find((l) => l.words.test(named(m)))
    return kind && m.skeleton.bones.length === skeleton.bones.length && m.skeleton.bones.every((b, i) => b === skeleton.bones[i]) ? [{ m, kind }] : []
  })
  const count = skeleton.bones.length
  const share = skeleton.bones.some((b) => OWN.test(b.name)) ? BESIDE_OWN : 1
  const twins = new Map<string, number>()
  const added: THREE.Bone[] = []
  const twin = (kind: 'skirt' | 'sash', joint: number): number => {
    const from = skeleton.bones[joint]
    if (!from || !(CARRIES.test(from.name) || OWN.test(from.name))) return -1
    const key = `${kind}_${from.name}`
    const had = twins.get(key)
    if (had !== undefined) return had
    const b = new THREE.Bone()
    b.name = key
    from.add(b)
    b.position.copy(from.worldToLocal(waist.clone()))
    b.userData[MARK] = { kind, side: from.name.endsWith('_l') ? 1 : from.name.endsWith('_r') ? -1 : 0 }
    b.updateMatrixWorld(true)
    added.push(b)
    twins.set(key, count + added.length - 1)
    return count + added.length - 1
  }
  const p = new THREE.Vector3()
  for (const { m, kind } of loose) {
    const g = m.geometry
    const pos = g.getAttribute('position')
    const si = g.getAttribute('skinIndex')
    const sw = g.getAttribute('skinWeight')
    if (!pos || !si || !sw || g.userData[MARK]) continue
    g.userData[MARK] = true
    const to = skeleton.bones[0].matrixWorld.clone().multiply(skeleton.boneInverses[0]).multiply(m.bindMatrix)
    const below = Array.from({ length: pos.count }, (_, i) => waist.y - p.fromBufferAttribute(pos, i).applyMatrix4(to).y)
    const long = below.reduce((a, b) => Math.max(a, b), 0)
    if (long < 0.12) continue
    // (a file may keep its weights in bytes: the new shares get numbers of their own)
    const joints = new Uint16Array(pos.count * 4)
    const weights = new Float32Array(pos.count * 4)
    const j = [0, 0, 0, 0]
    const w = [0, 0, 0, 0]
    for (let i = 0; i < pos.count; i++) {
      for (let k = 0; k < 4; k++) {
        j[k] = si.getComponent(i, k)
        w[k] = sw.getComponent(i, k)
      }
      if (below[i] > 0) splitWeights(j, w, swingShare(below[i], long, kind.most * share), (b) => twin(kind.kind, b))
      joints.set(j, i * 4)
      weights.set(w, i * 4)
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
  }
  if (!added.length) return 0
  const inverses = [...skeleton.boneInverses]
  // (a twin lies where its bone lies as the meshes were bound, whatever the skeleton is scaled by)
  const first = skeleton.bones[0].matrixWorld.clone().multiply(skeleton.boneInverses[0])
  for (const b of added) inverses.push(b.matrixWorld.clone().invert().multiply(first))
  const all = new THREE.Skeleton([...skeleton.bones, ...added], inverses)
  for (const m of meshes) if (m.skeleton === skeleton || (m.skeleton.bones.length === count && m.skeleton.bones.every((b, i) => b === skeleton.bones[i]))) m.bind(all, m.bindMatrix)
  return added.length
}

interface Twin {
  bone: THREE.Bone
  kind: 'skirt' | 'sash'
  side: number
  /** where round the hem it hangs (radians), for the wind's ripples */
  place: number
}

const TURN = new THREE.Quaternion()
const SWING = new THREE.Quaternion()
const ABOUT = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)
const AXIS = new THREE.Vector3()
const P = new THREE.Vector3()
const S = new THREE.Vector3()

/** The swinging twins of one body. */
/** A body going over in a flip: the axis (world), how fast (rad/s; 0 = it does not), how upright it is (1 .. -1 = on its head). */
export interface ClothFlip {
  axis: THREE.Vector3
  rate: number
  up: number
}

export class ClothRig {
  private yaw = 0
  private readonly swing = new ClothSwing(Math.random() * 20)
  private readonly twins: Twin[]
  private readonly hips: THREE.Object3D
  private readonly thighs: readonly [THREE.Object3D, THREE.Object3D]

  private constructor(twins: Twin[], hips: THREE.Object3D, thighs: readonly [THREE.Object3D, THREE.Object3D]) {
    this.twins = twins
    this.hips = hips
    this.thighs = thighs
  }

  static find(root: THREE.Object3D): ClothRig | null {
    const twins: Twin[] = []
    root.traverse((o) => {
      const c = o.userData[MARK] as { kind: Twin['kind']; side: number } | undefined
      if (c && (o as THREE.Bone).isBone) twins.push({ bone: o as THREE.Bone, ...c, place: (c.side + (/back/.test(o.name) ? 2 : 0) + (/hem|calf/.test(o.name) ? 0.5 : 0)) * CLOTH.apart })
    })
    const hips = root.getObjectByName('pelvis')
    const l = root.getObjectByName('thigh_l')
    const r = root.getObjectByName('thigh_r')
    return twins.length && hips && l && r ? new ClothRig(twins, hips, [l, r]) : null
  }

  /** After the body is posed; its world matrices must be current. `air`: past the body in the world (m/s). */
  update(dt: number, air: THREE.Vector3, flip?: ClothFlip): void {
    const e = this.hips.matrixWorld.elements
    const l = this.thighs[0].matrixWorld.elements
    const r = this.thighs[1].matrixWorld.elements
    // left is +x of the figure: the way it faces is a quarter turn on from there
    // (not while it goes over: on its head left is right, and the way it faces has not changed)
    const over = !!flip && flip.rate !== 0
    if (!over) this.yaw = Math.atan2(-(l[14] - r[14]), l[12] - r[12])
    const yaw = this.yaw
    const s = this.swing
    s.update(dt, e[12], e[13], e[14], yaw, air.x, air.z, over ? flip.rate : 0)
    const up = over ? flip.up : 1
    // the wind runs along the hem in ripples, each part a little after the last
    const wind = over ? 0 : Math.hypot(air.x, air.z)
    const wx = wind > 0.3 ? air.x / wind : 0
    const wz = wind > 0.3 ? air.z / wind : 0
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    for (const t of this.twins) {
      const own = t.kind === 'sash' ? s.sash : s.skirt
      const open = s.open.x * t.side
      // hanging down, it swings toward (x, z): a turn about the level line across that
      const r = wind > 0.3 ? hemRipple(s.t, t.place, wind) * (t.kind === 'sash' ? 1.8 : 1) : 0
      const x = (own.x.x + cos * open + wx * r) * up
      const z = (own.z.x - sin * open + wz * r) * up
      const a = Math.hypot(x, z)
      t.bone.parent!.matrixWorld.decompose(P, TURN, S)
      SWING.setFromAxisAngle(UP, s.late.x * (t.kind === 'sash' ? 1.3 : 1))
      if (a > 1e-5) SWING.premultiply(ABOUT.setFromAxisAngle(AXIS.set(-z / a, 0, x / a), a))
      if (flip && Math.abs(s.whip.x) > 1e-4) SWING.premultiply(ABOUT.setFromAxisAngle(flip.axis, s.whip.x * (t.kind === 'sash' ? 1.4 : 1)))
      // the same turn, seen from the bone it hangs on
      t.bone.quaternion.copy(TURN).invert().multiply(SWING).multiply(TURN)
      t.bone.updateMatrix()
      t.bone.matrixWorld.multiplyMatrices(t.bone.parent!.matrixWorld, t.bone.matrix)
    }
  }
}
