// Living arms, on every body in every outfit: no elbow is ever locked out, and a raised arm takes its shoulder along.
//
// The exported clips were solved with arms that may reach to within 11 degrees of dead straight, and most moves stand at
// that stop for a good part of their time. Under a robe's wide sleeve it hardly shows; in battlegear and samurai armour
// the same arm reads as a long stiff pole. (The bones are not to blame: every outfit has the same ones, unscaled.)
// So the finished pose gets the give a real arm has, just before it goes onto the bones (motion-body.ts `write`):
//   the elbow     never opens past a soft limit; a bent arm stays as it is
//   the hand      stays on its line from the shoulder and goes on pointing where it did, so blows land where they landed
//   the shoulder  comes up and forward with an arm that is lifted over it, as a collar bone does
// Pure: tested in arm-bend.test.ts.

import { quatCopy, quatInvMul, quatMul, quatNormalize, quatTurn, ramp } from './motion-math.ts'
import { BONE, type RigRest } from './motion-rig.ts'

const RAD = Math.PI / 180
export const ARM_BEND = {
  /** the least an elbow is bent, and how gently that limit comes in (degrees) */
  least: 38,
  soft: 18,
  /** ... of an arm that only hangs and swings, walking or at ease: such an arm is all but straight */
  loose: 14,
  /** the collar bone's lift with the arm straight up (degrees), and the arm's height (degrees over hanging) it runs between */
  lift: 13,
  from: 70,
  full: 165,
}

/** How far an elbow bends (radians) where a pose asks for `f`: a soft floor without a corner, and nothing for a bent arm. */
export function softElbow(f: number, loose = 0): number {
  const least = (ARM_BEND.least + (ARM_BEND.loose - ARM_BEND.least) * loose) * RAD
  const soft = ARM_BEND.soft * RAD
  const more = 0.5 * (least - f + Math.sqrt((f - least) * (f - least) + soft * soft))
  return f + more * (1 - ramp(f, least, least * 3))
}

const W = new Float32Array(40)
const ARMS = [
  [BONE.clavL, BONE.armL, BONE.foreL, BONE.handL, 1],
  [BONE.clavR, BONE.armR, BONE.foreR, BONE.handR, -1],
] as const

/** Ease both arms in place, or just the one moved by a clearance pass.
 *  `loose`: 0..1, how much they only hang and swing. */
export function easeArms(rot: Float32Array, rest: RigRest, loose = 0, only?: number): void {
  for (let i = 0; i < ARMS.length; i++) {
    if (only !== undefined && only !== i) continue
    const bones = ARMS[i]
    elbow(rot, rest, bones[1], bones[2], bones[3], loose)
    shoulder(rot, rest, bones[0], bones[1], bones[2], bones[4])
  }
}

// Keep the three offset components inside the rotation call. The source
// vector already lives in the rest rig, including during clearance retries.
function turnOffset(at: number, rot: Float32Array, q: number, offset: Float32Array, bone: number): void {
  const i = bone * 3
  const x = offset[i]
  const y = offset[i + 1]
  const z = offset[i + 2]
  const qx = rot[q]
  const qy = rot[q + 1]
  const qz = rot[q + 2]
  const qw = rot[q + 3]
  const tx = 2 * (qy * z - qz * y)
  const ty = 2 * (qz * x - qx * z)
  const tz = 2 * (qx * y - qy * x)
  W[at] = x + qw * tx + qy * tz - qz * ty
  W[at + 1] = y + qw * ty + qz * tx - qx * tz
  W[at + 2] = z + qw * tz + qx * ty - qy * tx
}

function elbow(rot: Float32Array, rest: RigRest, arm: number, fore: number, hand: number, loose: number): void {
  const o = rest.offset
  // the upper arm and the forearm, both in the upper arm's own space
  const ax = o[fore * 3]
  const ay = o[fore * 3 + 1]
  const az = o[fore * 3 + 2]
  turnOffset(0, rot, fore * 4, o, hand)
  const l1 = Math.sqrt(ax * ax + ay * ay + az * az)
  const l2 = Math.sqrt(W[0] * W[0] + W[1] * W[1] + W[2] * W[2])
  if (l1 < 1e-4 || l2 < 1e-4) return
  let nx = (ay * W[2] - az * W[1]) / (l1 * l2)
  let ny = (az * W[0] - ax * W[2]) / (l1 * l2)
  let nz = (ax * W[1] - ay * W[0]) / (l1 * l2)
  const sin = Math.sqrt(nx * nx + ny * ny + nz * nz)
  const f = Math.atan2(sin, (ax * W[0] + ay * W[1] + az * W[2]) / (l1 * l2))
  const more = softElbow(f, loose) - f
  if (more < 1e-4) return
  // the hinge: the bend that is there; the skeleton's own (the upper arm's x) as the arm comes to be straight
  const own = ramp(sin, 0.12, 0.03)
  nx = (sin > 1e-6 ? nx / sin : 0) * (1 - own) + own
  ny = (sin > 1e-6 ? ny / sin : 0) * (1 - own)
  nz = (sin > 1e-6 ? nz / sin : 0) * (1 - own)
  const n = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
  nx /= n
  ny /= n
  nz /= n
  // the hand's line from the shoulder lies this far round from the upper arm: that much the upper arm goes back
  const back = Math.atan2(l2 * Math.sin(f + more), l1 + l2 * Math.cos(f + more))
    - Math.atan2(l2 * Math.sin(f), l1 + l2 * Math.cos(f))
  // The three turns share an axis. Write it directly into the work array so
  // repeated clearance passes don't box four numbers per rotation.
  for (let i = 0; i < 3; i++) {
    const half = (i === 0 ? back - more : i === 1 ? more : -back) / 2
    const s = Math.sin(half)
    W[4] = nx * s
    W[5] = ny * s
    W[6] = nz * s
    W[7] = Math.cos(half)
    if (i === 0) {
      // the hand undoes what the forearm turned
      quatMul(W, 8, W, 4, rot, fore * 4)
      quatInvMul(W, 8, rot, fore * 4, W, 8)
      quatMul(rot, hand * 4, W, 8, rot, hand * 4)
    } else if (i === 1) quatMul(rot, fore * 4, W, 4, rot, fore * 4)
    else quatMul(rot, arm * 4, rot, arm * 4, W, 4)
  }
  quatNormalize(rot, arm * 4)
  quatNormalize(rot, fore * 4)
  quatNormalize(rot, hand * 4)
}

/** From the root to the chest. */
const CHEST = [BONE.pelvis, BONE.spine1, BONE.spine2, BONE.spine3] as const

function shoulder(rot: Float32Array, rest: RigRest, clav: number, arm: number, fore: number, side: number): void {
  const o = rest.offset
  // the chest's own up, ahead: the figure's, seen through how the chest rests (W[12..15] = chest at rest in the root)
  quatCopy(W, 12, rest.turn, CHEST[0] * 4)
  for (let i = 1; i < CHEST.length; i++) quatMul(W, 12, W, 12, rest.turn, CHEST[i] * 4)
  // the root stands z-up: up = +z, ahead = -y in it; both carried into the chest's space
  W[16] = -W[12]
  W[17] = -W[13]
  W[18] = -W[14]
  W[19] = W[15]
  quatTurn(W, 20, W, 16, 0, 0, 1)
  quatTurn(W, 24, W, 16, 0, -1, 0)
  // the upper arm in the chest's space
  quatMul(W, 0, rot, clav * 4, rot, arm * 4)
  turnOffset(4, W, 0, o, fore)
  const l = Math.sqrt(W[4] * W[4] + W[5] * W[5] + W[6] * W[6]) || 1
  const up = Math.acos(Math.max(-1, Math.min(1, -(W[4] * W[20] + W[5] * W[21] + W[6] * W[22]) / l))) / RAD
  const lift = ARM_BEND.lift * RAD * ramp(up, ARM_BEND.from, ARM_BEND.full)
  if (lift < 1e-3) return
  // the collar bone turns about the way the chest faces; the arm keeps its direction
  const half = (lift * side) / 2
  const sin = Math.sin(half)
  W[28] = W[24] * sin
  W[29] = W[25] * sin
  W[30] = W[26] * sin
  W[31] = Math.cos(half)
  quatMul(W, 32, W, 28, rot, clav * 4)
  quatInvMul(rot, arm * 4, W, 32, W, 0)
  quatCopy(rot, clav * 4, W, 32)
  quatNormalize(rot, clav * 4)
  quatNormalize(rot, arm * 4)
}
