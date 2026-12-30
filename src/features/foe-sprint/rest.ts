// What a sprint had laid on the limbs, and how it runs out when a guard, a dodge, a jump or a blow takes the body over. The
// motion graph blends from its own pose and knows nothing of it, so without this it would be gone from one picture to the next.
// (A cast or a blow struck has `HandOver` for this.)
import type { Quaternion } from 'three'
import type { MotionBody } from '../../game/motion-body.ts'
import type { Pose } from '../../game/motion-pose.ts'
import { BONE, BONES } from '../../game/motion-rig.ts'

const LIMBS = [
  BONE.thighL, BONE.calfL, BONE.footL, BONE.thighR, BONE.calfR, BONE.footR,
  BONE.armL, BONE.foreL, BONE.armR, BONE.foreR,
] as const

export class Rest {
  private readonly bones: (Quaternion | undefined)[]
  /** each limb as the graph had it, and the turn (in its parent's space) from there to how it was shown */
  private readonly from = new Float64Array(LIMBS.length * 4)
  private readonly turn = new Float64Array(LIMBS.length * 4)
  private known = false

  constructor(body: MotionBody) {
    this.bones = LIMBS.map((b) => body.root.getObjectByName(BONES[b])?.quaternion)
  }

  reset(): void {
    this.known = false
  }

  /** The graph's own pose, before anything is laid on it. */
  raw(pose: Pose): void {
    for (let i = 0; i < LIMBS.length; i++) for (let k = 0; k < 4; k++) this.from[i * 4 + k] = pose.rot[LIMBS[i] * 4 + k]
  }

  /** The body as it stands now, all laid on. */
  shown(): void {
    const { from, turn } = this
    for (let i = 0; i < LIMBS.length; i++) {
      const q = this.bones[i]
      if (!q) continue
      const j = i * 4
      const a = from[j], b = from[j + 1], c = from[j + 2], d = from[j + 3]
      const x = q.x, y = q.y, z = q.z, w = q.w
      // q * conj(from), the short way round
      const s = w * d + x * a + y * b + z * c < 0 ? -1 : 1
      turn[j] = s * (-w * a + x * d - y * c + z * b)
      turn[j + 1] = s * (-w * b + x * c + y * d - z * a)
      turn[j + 2] = s * (-w * c - x * b + y * a + z * d)
      turn[j + 3] = s * (w * d + x * a + y * b + z * c)
    }
    this.known = true
  }

  /** `k` (0..1) of it over the pose on the bones now. */
  lay(k: number): void {
    if (!this.known) return
    if (k <= 0) {
      this.known = false
      return
    }
    const { turn } = this
    for (let i = 0; i < LIMBS.length; i++) {
      const q = this.bones[i]
      if (!q) continue
      const j = i * 4
      let x = turn[j] * k, y = turn[j + 1] * k, z = turn[j + 2] * k, w = turn[j + 3] * k + 1 - k
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
      x *= l
      y *= l
      z *= l
      w *= l
      const a = q.x, b = q.y, c = q.z, d = q.w
      q.set(w * a + x * d + y * c - z * b, w * b - x * c + y * d + z * a, w * c + x * b - y * a + z * d, w * d - x * a - y * b - z * c)
    }
  }
}
