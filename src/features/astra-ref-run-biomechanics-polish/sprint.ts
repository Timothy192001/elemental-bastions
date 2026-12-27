import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp, quatInvMul, quatMul, quatNormalize, ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT } from '../../game/motion-rig.ts'

type Stride = FullGraph & { readonly phase: number; readonly duty: number }
const before = makeJoints()
const after = makeJoints()
const target = new Float32Array(3)
const pitch = new Float64Array(FINGER_START)
const delta = new Float32Array(8)
const rad = Math.PI / 180

/** Phase zero is left strike. Work in figure space so bank and steering
 * don't change which way the arms pump or the toes point. */
export function refineSprint(body: MotionBody, weight: number, low: boolean): void {
  const { rest } = body
  const { pose, legs, phase, duty } = body.graph as Stride
  if (!legs || !(phase >= 0 && phase < 1 && duty > 0 && duty < 0.5)) return
  const slope = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy))
  weight *= ramp(slope / rest.leg, 0.12, 0.025)
  if (weight <= 0) return

  const p = placeJoints(before, pose, rest, FINGER_START).pos
  const step = phase < 0.5 ? phase : phase - 0.5
  const late = 0.035 * ramp(duty, 0.27, 0.2)
  const middle = (late + duty) * 0.5
  const load = ramp(step, late, middle) * ramp(step, duty, middle)
  // Compress into support, then extend into the existing flight parabola.
  const flight = ramp(step, duty, (duty + 0.5) * 0.5) * ramp(step, 0.5, (duty + 0.5) * 0.5)
  pose.hips[1] += weight * (0.004 * flight - 0.016 * load)

  // The supporting hip rises relative to its partner. Follow the actual
  // knee separation through changes in stride, with the chest opposing it.
  const lead = clamp((p[BONE.calfR * 3 + 2] - p[BONE.calfL * 3 + 2]) / (0.69 * rest.leg), -1, 1)
  const yaw = 2 * rad * weight * lead
  const roll = (phase < 0.5 ? 1 : -1) * 3 * rad * weight * load
  for (let i = 0; i < 2; i++) {
    const leg = LEG_BONES[i]
    const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
    const push = ramp(u, duty - 0.115, duty - 0.035) * ramp(u, duty + 0.06, duty - 0.015)
    const strike = legs.stands(i as 0 | 1) ? 0 : ramp(u, 0.80, 0.93) * ramp(u, 1, 0.95)
    pitch[leg.foot] = (8 * push - 12 * strike) * weight * rad
    pitch[leg.ball] = -8 * push * weight * rad

    // Add reach at the front and let the arm open on the return.
    const arm = i === 0 ? BONE.armL : BONE.armR
    const stroke = (i === 0 ? 1 : -1) * lead
    pitch[arm] = -3 * stroke * weight * rad
    pitch[arm + 1] = low ? 0 : -(3 + stroke) * weight * rad
  }

  // Apply each figure-space delta between the original parent and child.
  // Undo the pelvic turn at both thighs and the lower spine, and cancel
  // the shoulder turn at the neck. Keep quaternion products in fixed arrays.
  const sy = Math.sin(yaw * 0.5), cy = Math.cos(yaw * 0.5)
  const sz = Math.sin(roll * 0.5), cz = Math.cos(roll * 0.5)
  const world = before.turn
  for (let b = BONE.pelvis; b < FINGER_START; b++) {
    if (b === BONE.pelvis || PARENT[b] === BONE.pelvis) {
      const sign = b === BONE.pelvis ? 1 : -1
      delta[0] = -sign * sz * sy
      delta[1] = sign * cz * sy
      delta[2] = sign * sz * cy
      delta[3] = cz * cy
    } else if (b === BONE.spine3 || b === BONE.neck) {
      delta[0] = delta[2] = 0
      delta[1] = b === BONE.neck ? sy : -sy
      delta[3] = cy
    } else {
      if (!pitch[b]) continue
      delta[0] = Math.sin(pitch[b] * 0.5)
      delta[1] = delta[2] = 0
      delta[3] = Math.cos(pitch[b] * 0.5)
    }
    quatMul(delta, 4, delta, 0, world, b * 4)
    quatInvMul(pose.rot, b * 4, world, PARENT[b] * 4, delta, 4)
  }

  // Roll about the ball of the loaded foot. Translate the ankle by exactly
  // the change in its offset from that point and solve back to it.
  if (!legs.stands(0) && !legs.stands(1)) return
  const q = placeJoints(after, pose, rest, BONE.ballR + 1).pos
  for (let i = 0; i < 2; i++) {
    if (!legs.stands(i as 0 | 1)) continue
    const leg = LEG_BONES[i]
    const a = leg.foot * 3, b = leg.ball * 3
    for (let k = 0; k < 3; k++) target[k] = p[b + k] + (q[a + k] - q[b + k])
    pin(body, i as 0 | 1)
  }
}

// Small adjustments on a loaded leg. Project the old knee onto the circle
// of positions reachable from both hip and ankle. The full terrain solver
// handles straight legs, where this circle has no reliable direction.
// Keeping the two shortest turns inline avoids boxing the vector components
// on the second solve of the same leg on Node 22.
function pin(body: MotionBody, side: 0 | 1): void {
  const { pose } = body.graph
  const leg = LEG_BONES[side]
  const p = after.pos, r = after.turn
  const h = leg.thigh * 3, k = leg.calf * 3, a = leg.foot * 3
  const tx = p[k] - p[h], ty = p[k + 1] - p[h + 1], tz = p[k + 2] - p[h + 2]
  const sx = p[a] - p[k], sy = p[a + 1] - p[k + 1], sz = p[a + 2] - p[k + 2]
  const x = target[0] - p[h], y = target[1] - p[h + 1], z = target[2] - p[h + 2]
  const d2 = x * x + y * y + z * z
  const thigh2 = tx * tx + ty * ty + tz * tz
  const shin2 = sx * sx + sy * sy + sz * sz
  const along = (thigh2 + d2 - shin2) / (2 * d2)
  const radius2 = thigh2 - along * along * d2
  const projection = (x * tx + y * ty + z * tz) / d2
  const dx = tx - projection * x, dy = ty - projection * y, dz = tz - projection * z
  const length2 = dx * dx + dy * dy + dz * dz
  if (!(radius2 > 0.0001 && length2 > 0.0001)) {
    solveLeg(pose, after, body.rest, side, target)
    return
  }
  const scale = Math.sqrt(radius2 / length2)
  const kx = along * x + dx * scale, ky = along * y + dy * scale, kz = along * z + dz * scale
  for (let b = leg.thigh; b <= leg.calf; b++) {
    const first = b === leg.thigh
    const ax = first ? tx : sx, ay = first ? ty : sy, az = first ? tz : sz
    const bx = first ? kx : x - kx, by = first ? ky : y - ky, bz = first ? kz : z - kz
    delta[0] = ay * bz - az * by
    delta[1] = az * bx - ax * bz
    delta[2] = ax * by - ay * bx
    delta[3] = (first ? thigh2 : shin2) + ax * bx + ay * by + az * bz
    quatNormalize(delta, 0)
    quatMul(r, b * 4, delta, 0, r, b * 4)
  }
  for (let b = leg.thigh; b <= leg.foot; b++) quatInvMul(pose.rot, b * 4, r, PARENT[b] * 4, r, b * 4)
}
