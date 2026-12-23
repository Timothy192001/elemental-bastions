// The Seismic Slam's body, posed by numbers on the body's own fighting stance: the feet step out wide, both fists go up
// over the head and the whole back arches onto the toes, then hips, back and both arms come down together and the fists
// meet the ground side by side; the crouch over them is held, and the body gathers itself back into its stance.
// The frames are the move's own (`SLAM_FRAME`). An exported clip named `Seismic_Slam` plays in its place. Pure; tested in
// seismic-slam.test.ts, seen with tools/motion-lab/strip.ts (Seismic_Slam).
//
// Space: x = the figure's left, y = up, z = the way it faces (m; hips and hands scale with the legs).

import { align, blankClip, FPS, putPose, type PoseClip } from './motion-clip.ts'
import { curve, footing, setFoot, solveArm, type Footing } from './motion-fallback.ts'
import { clamp01, mix, quatNormalize, ramp, smooth } from './motion-math.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, turnBone, type Pose } from './motion-pose.ts'
import { BONE, FINGER_START, MASK, type RigRest } from './motion-rig.ts'
import { SLAM_CLIP, SLAM_FRAME } from './seismic-slam-move.ts'

const at = (frame: number): number => (frame - 1) / FPS
const RAD = Math.PI / 180
const { gather, top, land, hold, cancel, end } = SLAM_FRAME

/** The hands (m, for a leg of `LEG`): out to the side, up, forward. */
const LEG = 0.86
const HANDS = curve(
  [0, 0.24, 1.08, 0.3],
  [at(gather), 0.36, 1.0, 0.2],
  [at(gather + 5), 0.36, 1.62, 0.2],
  [at(top), 0.17, 1.98, -0.02],
  [at(top + 3), 0.16, 1.94, 0.06],
  [at(top + 5), 0.17, 1.3, 0.6],
  [at(land), 0.19, 0.13, 0.66],
  [at(land + 2), 0.2, 0.17, 0.66],
  [at(land + 4), 0.2, 0.13, 0.66],
  [at(hold), 0.2, 0.14, 0.65],
  [at(cancel), 0.27, 0.72, 0.5],
  [at(end), 0.24, 1.08, 0.3],
)
/** How low the hips are and how far forward (m), the back's bend and the head's against it (degrees), the heels' lift. */
const BODY = curve(
  [0, 0, 0, 0, 0, 0],
  [at(gather), -0.13, -0.03, 14, -4, 0],
  [at(gather + 5), 0.05, 0, -12, 4, 10],
  [at(top), 0.14, 0.03, -36, 12, 30],
  [at(top + 3), 0.15, 0.08, -26, 12, 32],
  [at(top + 5), -0.14, 0.06, 26, -8, 12],
  [at(land), -0.4, -0.04, 74, -34, 0],
  [at(land + 2), -0.37, -0.04, 70, -40, 0],
  [at(land + 4), -0.41, -0.05, 73, -46, 0],
  [at(hold), -0.39, -0.05, 71, -50, 0],
  [at(cancel), -0.17, -0.02, 30, -20, 0],
  [at(end), 0, 0, 0, 0, 0],
)
/** Where the feet stand for it: to the side, ahead (m), pointing out (degrees). */
const WIDE: readonly (readonly [number, number, number])[] = [[0.31, 0.1, 22], [-0.31, -0.02, -22]]

const J = makeJoints()

/** The clip on this body. `stance` is the pose it starts from and comes back to, `fist` one whose hands are closed. */
export function makeSlamClip(rest: RigRest, stance: Pose, fist: Pose): PoseClip {
  const c = blankClip(SLAM_CLIP, end, false)
  const k = rest.leg / LEG
  const p = makePose()
  placeJoints(J, stance, rest, FINGER_START)
  const home: readonly Footing[] = [footing(J, rest, 0), footing(J, rest, 1)]
  const own = [[...J.pos.slice(BONE.handL * 3, BONE.handL * 3 + 3)], [...J.pos.slice(BONE.handR * 3, BONE.handR * 3 + 3)]]
  for (let f = 0; f < end; f++) {
    const t = f / FPS
    copyPose(p, stance)
    // hands closed from the first beat to the last
    const shut = ramp(t, 0, at(gather)) * ramp(t, at(end), at(cancel))
    mixPose(p, p, fist, shut, MASK.fingers)
    const [low, fwd, back, neck, heel] = BODY(t)
    // the stance's own turn to the side goes: both arms do the same thing
    const square = ramp(t, 0, at(gather + 4)) * ramp(t, at(end), at(hold + 2))
    p.hips[1] += low / LEG
    p.hips[2] += fwd / LEG
    p.hips[0] *= 1 - square
    const side = twistOf(p, rest)
    turnBone(p, BONE.pelvis, 0, 1, 0, -side.hips * square)
    turnBone(p, BONE.spine2, 0, 1, 0, -(side.chest - side.hips) * square)
    // the hips fold first, the back over them
    turnBone(p, BONE.pelvis, 1, 0, 0, back * 0.34 * RAD)
    for (const b of [BONE.spine1, BONE.spine2, BONE.spine3]) turnBone(p, b, 1, 0, 0, back * 0.22 * RAD)
    turnBone(p, BONE.neck, 1, 0, 0, neck * 0.45 * RAD)
    turnBone(p, BONE.head, 1, 0, 0, neck * 0.55 * RAD)
    placeJoints(J, p, rest, FINGER_START)
    // the feet: out wide one after the other as the body gathers, home again at the end
    for (const s of [0, 1] as const) {
      const go = clamp01((t - at(2 + s * 3)) / 0.17)
      const come = clamp01((t - at(cancel - 1 + s * 4)) / 0.18)
      const u = smooth(go) * (1 - smooth(come))
      const step = Math.max(Math.sin(Math.PI * go), Math.sin(Math.PI * come)) * 0.06 * k
      const h = home[s]
      const [x, z, turn] = WIDE[s]
      const yaw = mix(h.yaw, turn * RAD, u)
      const tip = Math.max(heel * RAD, h.tip * (1 - u))
      setFoot(p, J, rest, s, { x: mix(h.x, x * k, u), z: mix(h.z, z * k, u), yaw, up: h.up * (1 - u) + step + Math.max(0, tip) * 0.16 * u, tip }, yaw * 1.1)
    }
    // both arms: the same way at the same time, the left a hair ahead so it is a body and not a machine
    const arms = ramp(t, 0, at(gather)) * ramp(t, at(end), at(cancel - 1))
    for (const s of [0, 1] as const) {
      const m = s ? -1 : 1
      const [hx, hy, hz] = HANDS(Math.max(0, t < at(land) - 0.12 ? t - s * 0.022 : t))
      const to = [mix(own[s][0], hx * m * k, arms), mix(own[s][1], hy * k, arms), mix(own[s][2], hz * k, arms)] as const
      // elbows out to the sides: overhead they frame the face, over the ground they stand wide like an ape's
      if (arms > 0) solveArm(p, J, s, to, [m * 1, mix(-0.4, 0.35, ramp(t, at(top + 3), at(land))), mix(0.5, -0.5, ramp(t, at(top + 3), at(land)))])
    }
    for (let i = 4; i < p.rot.length; i += 4) quatNormalize(p.rot, i)
    putPose(c, f, p)
  }
  return align(c)
}

/** Which way the hips and the chest point (radians, + = to its left), read off the hip and shoulder joints. */
function twistOf(p: Pose, rest: RigRest): { hips: number; chest: number } {
  placeJoints(J, p, rest, FINGER_START)
  const way = (l: number, r: number): number => Math.atan2(-(J.pos[l * 3 + 2] - J.pos[r * 3 + 2]), J.pos[l * 3] - J.pos[r * 3])
  return { hips: way(BONE.thighL, BONE.thighR), chest: way(BONE.armL, BONE.armR) }
}
