// Shape the sampled stride before guards, casts, reactions and foot locks. The same clip may have
// quite different carriage on different skeletons, so measure it in figure space.
import { quatBetween, quatCopy, quatInvMul, quatMix, quatMul, ramp } from './motion-math.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from './motion-pose.ts'
import { BONE, FINGER_START, PARENT, type RigRest } from './motion-rig.ts'
import { gaitWeight } from './run-feel.ts'

const joints = makeJoints()
const q = new Float32Array(12)

/** Belt correction in radians. Retain a little of the clip's rise and fall. */
export function strideLift(pitch: number): number {
  return (pitch - 0.045) * 0.94
}

export function carryStride(p: Pose, rest: RigRest, speed: number, forward: number): void {
  const P = placeJoints(joints, p, rest, BONE.calfR + 1).pos
  const neck = BONE.neck * 3
  const hip = BONE.pelvis * 3
  const pitch = Math.atan2(P[neck + 2] - P[hip + 2], P[neck + 1] - P[hip + 1])
  // Straighten at the belt without pitching the legs or sending the eyes up.
  const lift = strideLift(pitch)
  turnBone(p, BONE.pelvis, 1, 0, 0, -lift)
  turnBone(p, BONE.thighL, 1, 0, 0, lift)
  turnBone(p, BONE.thighR, 1, 0, 0, lift)
  turnBone(p, BONE.neck, 1, 0, 0, lift * 0.8)

  // Follow the opposite knee on Trial 2's actual blended stride, including phase changes
  // on push-off. Leave the walking swing and sideways guard to their clips.
  const run = gaitWeight(speed) * ramp(forward, 0.25, 0.9)
  if (run < 0.001) return
  strideArms(arms, (P[BONE.calfR * 3 + 2] - P[BONE.calfL * 3 + 2]) / rest.leg)
  placeJoints(joints, p, rest, FINGER_START)
  aim(p, BONE.armL, BONE.foreL, 0, run)
  aim(p, BONE.foreL, BONE.handL, 3, run)
  aim(p, BONE.armR, BONE.foreR, 6, run)
  aim(p, BONE.foreR, BONE.handR, 9, run)
}

const arms = new Float64Array(12)

/** Unit directions for the upper and lower arms, left then right. Both animation
 * paths measure the right knee's lead over the left in leg lengths. */
export function strideArms(out: Float64Array, lead: number): void {
  const swing = 0.72 * Math.tanh(lead / 0.68)
  for (let i = 0; i < 12; i += 6) {
    const side = i === 0 ? 1 : -1
    // Drive the elbow back past the ribs, closing it as the hand comes forward.
    const a = swing * side - 0.33
    direction(out, i, 0.16 * side, a)
    direction(out, i + 3, -0.19 * side, a + Math.PI / 2 + swing * side * 0.21)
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
  quatBetween(q, 0, pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], arms[i], arms[i + 1], arms[i + 2])
  quatMul(q, 4, q, 0, turn, bone * 4)
  quatInvMul(q, 8, turn, PARENT[bone] * 4, q, 4)
  quatMix(p.rot, bone * 4, p.rot, bone * 4, q, 8, w)
  quatMul(turn, bone * 4, turn, PARENT[bone] * 4, p.rot, bone * 4)
}

// The Trial stride drives the wrist inward, and the exported walk brings
// the shoulder along as the chest turns. After blending and follow-through,
// constrain both segments against the ribcage and the wider hip of the robe.
// Keep the sagittal swing, axial twist and segment lengths of the actual rig.
export function clearSleeves(p: Pose, rest: RigRest): void {
  const P = placeJoints(joints, p, rest, FINGER_START).pos
  for (let i = 0; i < 12; i += 6) {
    const side = i === 0 ? 1 : -1
    const arm = side === 1 ? BONE.armL : BONE.armR
    const chest = P[BONE.spine3 * 3] * side
    const hip = P[BONE.pelvis * 3] * side
    // Give the hanging hand a little more room as it passes the sash.
    const reach = Math.abs(P[(arm + 2) * 3 + 2] - P[BONE.pelvis * 3 + 2]) / rest.leg
    const wrist = Math.max(chest, hip) + rest.leg * (0.333 - 0.033 * ramp(reach, 0.13, 0.32))
    let lateral = P[arm * 3] * side
    for (let k = 0; k < 2; k++) {
      const b = (arm + k) * 3
      const x = (P[b + 3] - P[b]) * side
      const y = P[b + 4] - P[b + 1]
      const z = P[b + 5] - P[b + 2]
      const length = Math.hypot(x, y, z)
      const edge = k ? wrist : chest + rest.leg * 0.296
      const dx = Math.min(length * 0.55, Math.max(x, edge - lateral))
      const scale = Math.sqrt(Math.max(0, length * length - dx * dx)) / (Math.hypot(y, z) || 1)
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
