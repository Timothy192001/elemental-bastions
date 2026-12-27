// Lays a cut (rules.ts) over a finished pose, from the lower back up: hips, legs and planted feet stay the library's own.
import { quatInvMul, quatMul, quatNormalize } from '../../game/motion-math.ts'
import { ROOT_TURN, type Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import type { Cut } from './rules.ts'

/** Each joint's share, spine_01 to the head: the back gives, neck and head take most of it back, so the eyes stay level;
 *  the turn goes through to the head, which looks where it is going. */
const TILT = new Float64Array([0.45, 0.35, 0.2, -0.5, -0.32])
const TURN = new Float64Array([0.25, 0.4, 0.35, 0, 0])
/** the parent's turn in the figure's space, this joint's share, room to work */
const Q = new Float32Array(12)

export function layCut(pose: Pose, cut: Cut, yaw: number): void {
  if (cut.still) return
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  // the turn as one vector in the figure's space (left, up, ahead)
  const left = cut.x * cos - cut.z * sin
  const ahead = cut.x * sin + cut.z * cos
  const r = pose.rot
  quatMul(Q, 0, ROOT_TURN, 0, r, BONE.pelvis * 4)
  for (let b = BONE.spine1; b <= BONE.head; b++) {
    const j = b * 4
    const i = b - BONE.spine1
    const x = ahead * TILT[i] * 0.5
    const y = cut.twist * TURN[i] * 0.5
    const z = -left * TILT[i] * 0.5
    // (small: half a turn's sine is as good as the half turn, and the length is set right below)
    Q[4] = x
    Q[5] = y
    Q[6] = z
    Q[7] = Math.sqrt(1 - x * x - y * y - z * z)
    quatMul(Q, 8, Q, 4, Q, 0)
    quatInvMul(Q, 8, Q, 0, Q, 8)
    quatMul(r, j, Q, 8, r, j)
    quatNormalize(r, j)
    quatMul(Q, 0, Q, 0, r, j)
  }
}
