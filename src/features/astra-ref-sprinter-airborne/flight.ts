import type { MotionBody } from '../../game/motion-body.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { LEG_BONES } from '../../game/motion-legs.ts'
import { ramp } from '../../game/motion-math.ts'
import { makeJoints, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, PARENT } from '../../game/motion-rig.ts'

// The same clock as phaseTime, before the clip stretches its stance. Reading
// it keeps both legs in sync across clip changes, without a second cadence.
type Stride = FullGraph & { readonly phase: number; readonly duty: number }
const joints = makeJoints()
const pitches = new Float64Array(FINGER_START)
const rad = Math.PI / 180

/** Shape the graph's finished pose. Return how much of the downward boot
 * correction to release this frame. Never lift the root or a held foot. */
export function flight(body: MotionBody, weight: number, walking: boolean): number {
  const { phase, duty, legs, pose } = body.graph as Stride
  if (!legs || !(phase >= 0 && phase < 1 && duty > 0 && duty < 0.5)) return 0
  const rest = body.rest
  // Give steps and steep slopes back to the terrain solver.
  const ground = Math.max(Math.abs(legs.feet[0].gy), Math.abs(legs.feet[1].gy))
  weight *= 1 - ramp(ground / rest.leg, 0.025, 0.12)
  if (weight <= 0) return 0

  const { pos, turn } = placeJoints(joints, pose, rest, FINGER_START)
  for (let i = 0; i < 2; i++) {
    const leg = LEG_BONES[i]
    const arm = i === 0 ? BONE.armL : BONE.armR
    const u = i === 0 ? phase : phase < 0.5 ? phase + 0.5 : phase - 0.5
    if (walking) {
      // At heel strike the opposite hand leads. The forearm follows the
      // shoulder a little later, opening on the way back past the hip.
      const cycle = (u - 0.04) * 2 * Math.PI
      pitches[arm] = weight * rad * (3 + 13 * Math.cos(cycle))
      pitches[arm + 1] = weight * rad * (1 + 17 * Math.cos(cycle - 0.18))
      pitches[leg.thigh] = pitches[leg.calf] = 0
      continue
    }

    const swing = legs.stands(i as 0 | 1) ? 0 : weight * ramp(legs.feet[i].since, 0, 0.045)
    // Stay extended through push-off, then tuck the heel. Keep the knee
    // high into flight before reaching for the next contact.
    const push = ramp(u, duty, 0.36) * ramp(u, 0.46, 0.36)
    const fold = ramp(u, 0.39, 0.53) * ramp(u, 0.67, 0.53)
    const drive = ramp(u, 0.63, 0.79) * ramp(u, 0.99, 0.835)
    const t = leg.thigh * 3, k = leg.calf * 3
    const thigh = Math.atan2(pos[k + 2] - pos[t + 2], pos[t + 1] - pos[k + 1])
    pitches[leg.thigh] = (8 * push * rad + (thigh - 91 * rad) * drive) * swing
    pitches[leg.calf] = (10 * push + 13 * fold + 12 * drive) * swing * rad

    // Drive the opposite hand to chest height as the knee comes up.
    // Keep the elbow close to a right angle through the return stroke.
    const stroke = Math.cos((u - 0.31) * 2 * Math.PI)
    const a = arm * 3, e = a + 3, h = e + 3
    const upper = Math.atan2(pos[e + 2] - pos[a + 2], pos[a + 1] - pos[e + 1])
    const lower = Math.atan2(pos[h + 2] - pos[e + 2], pos[e + 1] - pos[h + 1])
    const pump = (-28 + 73 * stroke) * rad
    pitches[arm] = (upper - pump) * weight
    pitches[arm + 1] = (lower - pump - (91 + 3 * stroke) * rad) * weight
  }

  // A pitch about figure X minus the parent's pitch, expressed in that
  // parent's original frame. The deltas commute, so one joint pass suffices.
  const r = pose.rot
  for (let b = BONE.thighL; b < FINGER_START; b++) {
    const parent = PARENT[b]
    const half = (pitches[b] - pitches[parent]) * 0.5
    if (!half || b === BONE.handL || b === BONE.handR) continue
    // Rotate X into the parent frame inline. Calling the shared product
    // for each joint boxes numbers in this loop on Node 22.
    const j = parent * 4, k = b * 4
    const x = turn[j], y = turn[j + 1], z = turn[j + 2], w = turn[j + 3]
    const sn = Math.sin(half), c = Math.cos(half)
    const dx = sn * (1 - 2 * (y * y + z * z))
    const dy = 2 * sn * (x * y - w * z)
    const dz = 2 * sn * (x * z + w * y)
    const rx = r[k], ry = r[k + 1], rz = r[k + 2], rw = r[k + 3]
    r[k] = c * rx + dx * rw + dy * rz - dz * ry
    r[k + 1] = c * ry + dy * rw + dz * rx - dx * rz
    r[k + 2] = c * rz + dz * rw + dx * ry - dy * rx
    r[k + 3] = c * rw - dx * rx - dy * ry - dz * rz
  }
  if (walking) return 0
  const step = phase < 0.5 ? phase : phase - 0.5
  // The fastest combat strides plant just after the phase wraps. Let
  // the sole descend into that contact instead of snapping it down early.
  const late = 0.035 * ramp(duty, 0.27, 0.2)
  const since = step < late ? step + 0.5 : step
  const t = (since - duty) / (0.5 + late - duty)
  let free = 0
  if (t > 0 && !legs.stands(0) && !legs.stands(1)) {
    // A parabola from toe-off to opposite contact, in leg lengths.
    // Ease the ends into the actual takeoff and landing heights of this rig.
    const arc = 4 * t * (1 - t)
    const edge = ramp(arc, 0, 0.36)
    free = weight * edge
    const rise = -0.063 + 0.097 * arc - late * (1 - arc)
    pose.hips[1] += (rise - pose.hips[1]) * weight * edge
  }
  return free
}
