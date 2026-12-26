// Shape the sampled stride before guards, casts, reactions and foot locks. The same clip may have
// quite different carriage on different skeletons, so measure it in figure space.
import { quatAxis, quatCopy, quatInvMul, quatMix, quatMul, ramp } from './motion-math.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from './motion-pose.ts'
import { BONE, boneIndex, FINGER_START, PARENT, type RigRest } from './motion-rig.ts'
import { gaitWeight } from './run-feel.ts'

const joints = makeJoints()
const q = new Float32Array(12)
const legs = [
  { calf: BONE.calfL, foot: BONE.footL, ball: BONE.ballL, hem: boneIndex('hem_back_l') },
  { calf: BONE.calfR, foot: BONE.footR, ball: BONE.ballR, hem: boneIndex('hem_back_r') },
]

/** Belt correction in radians. Retain a little of the clip's rise and fall. */
export function strideLift(pitch: number): number {
  return (pitch - 0.045) * 0.94
}

export function carryStride(p: Pose, rest: RigRest, speed: number, forward: number, calm = false, sprint = 0): void {
  const P = placeJoints(joints, p, rest, BONE.ballR + 1).pos
  const neck = BONE.neck * 3
  const hip = BONE.pelvis * 3
  const pitch = Math.atan2(P[neck + 2] - P[hip + 2], P[neck + 1] - P[hip + 1])
  // Set pitch at the belt before the graph adds acceleration and slope lean.
  // Counter it at the thighs so the stride keeps its ground targets.
  const drive = gaitWeight(speed)
  const lift = strideLift(pitch) - forward * drive * (0.063 + 0.205 * sprint)
  turnBone(p, BONE.pelvis, 1, 0, 0, -lift)
  turnBone(p, BONE.thighL, 1, 0, 0, lift)
  turnBone(p, BONE.thighR, 1, 0, 0, lift)
  turnBone(p, BONE.neck, 1, 0, 0, lift * 0.8)

  // Roll onto the heel at the front of a short step. The clip supplies
  // toe-off and the sole solver places the lowest point on the slope.
  const walk = (1 - drive) * forward * ramp(speed, 0.05, 0.45)
  if (walk > 0) {
    p.hips[0] *= 0.75 + 0.25 * ramp(speed, 0, 1.5)
    for (const { foot } of legs) {
      const reach = (P[foot * 3 + 2] - P[hip + 2]) / rest.leg
      turnBone(p, foot, 1, 0, 0, -0.09 * walk * ramp(reach, 0.07, 0.33))
    }
  }

  // Shorten the heel recovery under the robe before foot locking. Only spend
  // clearance the swinging foot has above the ground, preserving its pitch.
  if (calm) {
    for (const { calf, foot, ball, hem } of legs) {
      const angle = Math.atan2(P[calf * 3 + 2] - P[foot * 3 + 2], P[calf * 3 + 1] - P[foot * 3 + 1])
      const room = Math.min(P[foot * 3 + 1] - rest.ankle, P[ball * 3 + 1] - rest.ball)
      const lower = Math.min(Math.max(0, angle - 0.45) * (0.76 - 0.22 * drive - 0.09 * sprint), Math.max(0, room - 0.02) / (rest.leg * 0.55))
      // Keep each knee on its own side of the rear seam, with soles level.
      const spread = calf === BONE.calfL ? 0.055 : -0.055
      turnBone(p, PARENT[calf], 0, 0, 1, spread)
      turnBone(p, foot, 0, 0, 1, -spread)
      turnBone(p, calf, 1, 0, 0, -lower)
      turnBone(p, foot, 1, 0, 0, lower)
      // The rear hem inherits the calf turn. Counter a little of that lift
      // before the cloth simulation adds its own swing.
      quatAxis(q, 0, 1, 0, 0, -0.08 * ramp(angle, 0.3, 1.05))
      quatMix(p.rot, hem * 4, p.rot, hem * 4, q, 0, 0.85)
    }
  }
  // Follow the opposite knee on Trial 2's actual blended stride, including phase changes
  // on push-off. Preserve the sideways guard.
  const run = ramp(speed, 0.025, 0.22) * ramp(forward, 0.25, 0.9)
  if (run < 0.001) return
  const lead = (P[BONE.calfR * 3 + 2] - P[BONE.calfL * 3 + 2]) / rest.leg
  // Swing from the opposite knee, with a shorter arc for short steps.
  const reach = 0.65 + 0.35 * ramp(speed, 0, 0.9) + 0.15 * sprint
  strideArms(arms, lead, 0, drive, reach)
  placeJoints(joints, p, rest, FINGER_START)
  aim(p, BONE.armL, BONE.foreL, 0, run)
  aim(p, BONE.foreL, BONE.handL, 3, run)
  aim(p, BONE.armR, BONE.foreR, 6, run)
  aim(p, BONE.foreR, BONE.handR, 9, run)
}

const arms = new Float64Array(12)

/** Unit directions for the upper and lower arms, left then right. Both animation
 * paths measure the right knee's lead over the left in leg lengths. */
export function strideArms(out: Float64Array, lead: number, relax = 0, drive = 1, reach = 1): void {
  // Centre the stroke far enough back for the wrist to pass the ribs even
  // with the forearm folded. The knee crosses zero twice per stride.
  const swing = reach * (0.21 + 0.94 * drive) * lead / Math.sqrt(lead * lead + 0.55 * 0.55)
  for (let i = 0; i < 12; i += 6) {
    const side = i === 0 ? 1 : -1
    // Drive the elbow back past the ribs, closing it as the hand comes forward.
    const a = swing * side - 0.075 - 0.40 * drive
    direction(out, i, 0.16 * side, a)
    direction(out, i + 3, (0.08 - 0.11 * drive) * side, a + 0.28 + 1.24 * drive - relax + swing * side * 0.09)
  }
}

function direction(out: Float64Array, i: number, x: number, pitch: number): void {
  const k = 1 / Math.sqrt(1 + x * x)
  out[i] = x * k
  out[i + 1] = -Math.cos(pitch) * k
  out[i + 2] = Math.sin(pitch) * k
}

// Align a segment in figure space, preserving the clip's twist. The forearm's local
// target uses the new upper-arm orientation, so the two turns do not add up.
function aim(p: Pose, bone: number, end: number, i: number, w: number): void {
  const { pos, turn } = joints
  const a = bone * 3
  const b = end * 3
  // The same turn as `quatBetween(q, 0, ...)`, written out: on Node 22 the call from here left about
  // 100 bytes of garbage each time, and the slow walk now aims the arms on every tick.
  {
    const ax = pos[b] - pos[a]
    const ay = pos[b + 1] - pos[a + 1]
    const az = pos[b + 2] - pos[a + 2]
    const bx = arms[i]
    const by = arms[i + 1]
    const bz = arms[i + 2]
    const l = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1e-9
    const d = (ax * bx + ay * by + az * bz) / l
    if (d < -0.99999) {
      // opposite: any axis square to a
      const m = Math.abs(ax) > Math.abs(az)
      const nx = m ? -ay : 0
      const ny = m ? ax : -az
      const nz = m ? 0 : ay
      const k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
      q[0] = nx * k
      q[1] = ny * k
      q[2] = nz * k
      q[3] = 0
    } else {
      q[0] = (ay * bz - az * by) / l
      q[1] = (az * bx - ax * bz) / l
      q[2] = (ax * by - ay * bx) / l
      q[3] = 1 + d
      const n = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3])
      if (n < 1e-8) {
        q[0] = q[1] = q[2] = 0
        q[3] = 1
      } else {
        const k = 1 / n
        q[0] *= k
        q[1] *= k
        q[2] *= k
        q[3] *= k
      }
    }
  }
  quatMul(q, 4, q, 0, turn, bone * 4)
  quatInvMul(q, 8, turn, PARENT[bone] * 4, q, 4)
  quatMix(p.rot, bone * 4, p.rot, bone * 4, q, 8, w)
  quatMul(turn, bone * 4, turn, PARENT[bone] * 4, p.rot, bone * 4)
}

// The Trial stride drives the wrist inward, and the exported walk brings
// the shoulder along as the chest turns. After blending and follow-through,
// constrain both segments against the ribcage and the wider hip of the robe.
// Keep the sagittal swing, axial twist and segment lengths of the actual rig.
export function clearSleeves(p: Pose, rest: RigRest, moving = 0): void {
  const P = placeJoints(joints, p, rest, FINGER_START).pos
  for (let i = 0; i < 12; i += 6) {
    const side = i === 0 ? 1 : -1
    const arm = side === 1 ? BONE.armL : BONE.armR
    const chest = P[BONE.spine3 * 3] * side
    const hip = P[BONE.pelvis * 3] * side
    // Give the hanging hand a little more room as it passes the sash.
    const reach = Math.abs(P[(arm + 2) * 3 + 2] - P[BONE.pelvis * 3 + 2]) / rest.leg
    const wrist = Math.max(chest, hip) + rest.leg * (0.333 + 0.047 * moving - 0.033 * ramp(reach, 0.13, 0.32))
    let lateral = P[arm * 3] * side
    for (let k = 0; k < 2; k++) {
      const b = (arm + k) * 3
      const x = (P[b + 3] - P[b]) * side
      const y = P[b + 4] - P[b + 1]
      const z = P[b + 5] - P[b + 2]
      const length = Math.sqrt(x * x + y * y + z * z)
      const edge = k ? wrist : chest + rest.leg * 0.296 + moving * (Math.max(0, hip - chest) + rest.leg * 0.039)
      const dx = Math.min(length * 0.55, Math.max(x, edge - lateral))
      const scale = Math.sqrt(Math.max(0, length * length - dx * dx)) / (Math.sqrt(y * y + z * z) || 1)
      const at = i + k * 3
      arms[at] = dx * side
      arms[at + 1] = y * scale
      arms[at + 2] = z * scale
      aim(p, arm + k, arm + k + 1, at, 1)
      lateral += dx
    }
    // The clip's wrist counter-rotation assumes the old inward forearm.
    // Let the palm follow its new line, keeping the animated fingers.
    const hand = (arm + 2) * 4
    quatCopy(p.rot, hand, rest.turn, hand)
  }
}
