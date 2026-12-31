// Both palms on a wall, laid over the pose the hero has: two arms bent from the shoulder, the back a little toward the wall. The pose
// that was there is kept and put back before the hero is posed again, so nothing underneath ever sees the hands on the wall.
import * as THREE from 'three'
import { CATCH, type Catch } from './rules.ts'
import { drawnWall } from './surface.ts'

export const ARMS = {
  /** the wrists beside the middle, below the shoulders, and off the stone (m) */
  apart: 0.23,
  below: 0.05,
  off: 0.055,
  /** never straighter than this share of the arm */
  long: 0.97,
  /** the fingers lean out this far from upright (radians) */
  splay: 0.22,
  /** the back leans in as the elbows give, and as far as the arms are too short for the stone, up to `most` (radians) */
  lean: 0.12,
  most: 0.62,
  /** an arm that is leant on is this straight; the shoulders are this high over the small of the back (m) */
  bent: 0.95,
  back: 0.4,
} as const

const UP = new THREE.Vector3(0, 1, 0)
const [a, b, c, to, pole, v, w] = Array.from({ length: 7 }, () => new THREE.Vector3())
const [turn, own, parent] = Array.from({ length: 3 }, () => new THREE.Quaternion())
const [basis, goal] = [new THREE.Matrix4(), new THREE.Matrix4()]

interface Arm { side: 1 | -1; upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D; index: THREE.Object3D; middle: THREE.Object3D; pinky: THREE.Object3D }

const place = (o: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 => {
  o.updateWorldMatrix(true, false)
  return out.setFromMatrixPosition(o.matrixWorld)
}
/** Turns a bone by `q` as the world sees it. */
const turnBy = (o: THREE.Object3D, q: THREE.Quaternion): void => {
  o.parent!.getWorldQuaternion(parent)
  own.copy(parent).multiply(o.quaternion).premultiply(q)
  o.quaternion.copy(parent.invert()).multiply(own)
}
/** Turns `o` so that `end`, which hangs on it, points from it to `at`. */
const aim = (o: THREE.Object3D, end: THREE.Object3D, at: THREE.Vector3): void => {
  place(o, a)
  place(end, v).sub(a).normalize()
  turnBy(o, turn.setFromUnitVectors(v, w.copy(at).sub(a).normalize()))
}
/** Columns: along the fingers, toward the thumb, out of them both. */
const frame = (m: THREE.Matrix4, fingers: THREE.Vector3, thumb: THREE.Vector3): THREE.Matrix4 => {
  fingers.normalize()
  c.crossVectors(fingers, thumb).normalize()
  thumb.crossVectors(c, fingers)
  return m.makeBasis(fingers, thumb, c)
}

export class WallArms {
  private readonly arms: Arm[]
  private readonly spine: THREE.Object3D[]
  /** every bone this turns, with the turn it had and the turn it gets */
  private readonly bones: { bone: THREE.Object3D; was: THREE.Quaternion; now: THREE.Quaternion }[]
  private laid = false
  /** the height of the hands: the shoulders' as they start to go up */
  private high = 1.3

  private constructor(arms: Arm[], spine: THREE.Object3D[]) {
    this.arms = arms
    this.spine = spine
    this.bones = [...spine, ...arms.flatMap((l) => [l.upper, l.lower, l.hand])].map((bone) => ({ bone, was: new THREE.Quaternion(), now: new THREE.Quaternion() }))
  }

  /** null for a body without such arms */
  static of(root: THREE.Object3D): WallArms | null {
    const get = (n: string): THREE.Object3D | undefined => root.getObjectByName(n)
    const arms: Arm[] = []
    for (const [s, side] of [['l', 1], ['r', -1]] as const) {
      const [upper, lower, hand, index, middle, pinky] = ['upperarm', 'lowerarm', 'hand', 'index_01', 'middle_01', 'pinky_01'].map((n) => get(`${n}_${s}`))
      if (!upper || !lower || !hand || !index || !middle || !pinky) return null
      arms.push({ side, upper, lower, hand, index, middle, pinky })
    }
    const spine = ['spine_01', 'spine_02'].map(get)
    return spine[0] && spine[1] ? new WallArms(arms, spine as THREE.Object3D[]) : null
  }

  /** The pose as it was: call before the hero is posed anew. */
  lift(): void {
    if (!this.laid) return
    this.laid = false
    for (const l of this.bones) l.bone.quaternion.copy(l.was)
  }

  /** Looks for the stone where each hand will come to it. */
  private find(root: THREE.Object3D, k: Catch): void {
    k.seen = true
    this.high = (place(this.arms[0].upper, a).y + place(this.arms[1].upper, b).y) / 2 - ARMS.below - root.position.y
    let scene = root
    while (scene.parent) scene = scene.parent
    const off = (k.sx - k.px) * k.nx + (k.sz - k.pz) * k.nz
    for (const { side } of this.arms) {
      const far = drawnWall(scene, root, k.sx - k.nz * side * ARMS.apart, root.position.y + this.high, k.sz + k.nx * side * ARMS.apart, -k.nx, -k.nz, 2) - off
      k.back[side > 0 ? 0 : 1] = far >= CATCH.reach[0] && far <= CATCH.reach[1] ? far : NaN
    }
  }

  /** The back leans `more` toward the wall, `most` in all; gives how far it does now. */
  private lean(nx: number, nz: number, more: number, was: number): number {
    const by = Math.min(ARMS.most - was, Math.max(0, more))
    if (by < 1e-4) return was
    turn.setFromAxisAngle(v.set(-nz, 0, nx), by / this.spine.length)
    for (const s of this.spine) {
      s.updateWorldMatrix(true, false)
      turnBy(s, turn)
    }
    return was + by
  }

  /** How far the stone is out of the reach of the hands that want it (m). */
  private short(root: THREE.Object3D, k: Catch): number {
    const { nx, nz } = k
    let most = 0
    for (const arm of this.arms) {
      const far = k.back[arm.side > 0 ? 0 : 1]
      if (Number.isNaN(far)) continue
      place(arm.upper, a)
      const long = ARMS.bent * (place(arm.lower, b).distanceTo(a) + place(arm.hand, c).distanceTo(b))
      const side = (a.x - root.position.x) * -nz * arm.side + (a.z - root.position.z) * nx * arm.side - ARMS.apart
      const up = a.y - root.position.y - this.high
      const reach = Math.sqrt(Math.max(0.01, long * long - side * side - up * up))
      most = Math.max(most, (a.x - k.px) * nx + (a.z - k.pz) * nz + far - ARMS.off - reach)
    }
    return most
  }

  /** `root`: the hero, already posed and in their place. */
  lay(root: THREE.Object3D, k: Catch): void {
    const share = k.eased
    if (share <= 0) return
    const { nx, nz } = k
    if (!k.seen) this.find(root, k)
    // (a post, or nothing at that height: it is no more than a stop)
    if (Number.isNaN(k.back[0]) && Number.isNaN(k.back[1])) return
    for (const l of this.bones) l.was.copy(l.bone.quaternion)
    this.laid = true
    const off = (root.position.x - k.px) * nx + (root.position.z - k.pz) * nz
    // (the shoulders sink as the back leans: a second and a third look at what is still missing)
    let lean = this.lean(nx, nz, ARMS.lean * k.give, 0)
    for (let i = 0; i < 3; i++) lean = this.lean(nx, nz, this.short(root, k) / ARMS.back, lean)
    // the hero's middle on the wall's face; facing the wall their left is (-nz, nx) turned by a quarter
    const mx = root.position.x - off * nx
    const mz = root.position.z - off * nz
    for (const arm of this.arms) {
      const deep = k.back[arm.side > 0 ? 0 : 1]
      if (Number.isNaN(deep)) continue
      const lx = -nz * arm.side
      const lz = nx * arm.side
      place(arm.upper, a)
      const upper = place(arm.lower, b).distanceTo(a)
      const lower = place(arm.hand, c).distanceTo(b)
      const out = ARMS.off - deep
      to.set(mx + lx * ARMS.apart + nx * out, root.position.y + this.high, mz + lz * ARMS.apart + nz * out)
      // no further than the arm is long
      v.copy(to).sub(a)
      const far = Math.min(v.length(), (upper + lower) * ARMS.long)
      v.normalize()
      to.copy(a).addScaledVector(v, far)
      // the elbow: down and out, square to the line from the shoulder to the wrist
      pole.set(lx * 0.75 + nx * 0.25, -0.8, lz * 0.75 + nz * 0.25)
      pole.addScaledVector(v, -pole.dot(v)).normalize()
      const along = (upper * upper - lower * lower + far * far) / (2 * far)
      const high = Math.sqrt(Math.max(0, upper * upper - along * along))
      b.copy(a).addScaledVector(v, along).addScaledVector(pole, high)
      aim(arm.upper, arm.lower, b)
      aim(arm.lower, arm.hand, to)
      // the palm: fingers up and a little out, flat on the stone
      place(arm.hand, a)
      frame(basis, place(arm.middle, v).sub(a), place(arm.index, w).sub(place(arm.pinky, b)))
      v.copy(UP).multiplyScalar(Math.cos(ARMS.splay))
      v.x += lx * Math.sin(ARMS.splay)
      v.z += lz * Math.sin(ARMS.splay)
      frame(goal, v, w.set(-lx, 0, -lz))
      turnBy(arm.hand, turn.setFromRotationMatrix(goal.multiply(basis.transpose())))
    }
    if (share < 1) for (const l of this.bones) l.bone.quaternion.copy(l.now.copy(l.was).slerp(l.bone.quaternion, share))
  }
}
