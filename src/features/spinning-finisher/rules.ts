// Whose legs a blow has that turns its fighter right round (pure). README.md has the why.
import { FPS, framePose, type PoseClip } from '../../game/motion-clip.ts'
import { ramp, wrap } from '../../game/motion-math.ts'
import { makeJoints, makePose, placeJoints } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'

export const SPIN = {
  /** a clip whose hips come further round than this has a side on which "the short way back" is the wrong one (radians) */
  round: Math.PI,
  /** they ran at least this fast (m/s) for so long before the blow (s): slower, or thrown at a foe, there is no stride */
  run: 1.6,
  since: 0.15,
  /** slower than the first there is no stride to run on, wholly from the second (m/s) */
  going: [1.6, 2.8],
  /** the stride gives the legs away while the hips turn from the first to the second (radians): before they are half round */
  gives: [0.3, 2.2],
} as const

/** How far the hips have come round at each frame of a clip, counted on past half a turn (radians). */
export function hipTurn(clip: PoseClip, rest: RigRest): Float32Array {
  const joints = makeJoints()
  const pose = makePose()
  const out = new Float32Array(clip.frames)
  const l = BONE.thighL * 3
  const r = BONE.thighR * 3
  let was = 0
  for (let f = 0; f < clip.frames; f++) {
    framePose(pose, clip, f)
    placeJoints(joints, pose, rest, FINGER_START)
    const yaw = Math.atan2(joints.pos[r] - joints.pos[l], joints.pos[r + 2] - joints.pos[l + 2])
    if (f) out[f] = out[f - 1] + wrap(yaw - was)
    was = yaw
  }
  return out
}

/** Whether they come right round. */
export const goesRound = (turn: Float32Array): boolean => Math.abs(turn[turn.length - 1]) > SPIN.round

/** How far they have come at second `t` of the clip, the way the turn goes (radians). */
export function turnAt(turn: Float32Array, t: number): number {
  const last = turn.length - 1
  const x = Math.min(last, Math.max(0, t * FPS))
  const f = Math.min(last - 1, Math.floor(x))
  const at = turn[f] + (turn[f + 1] - turn[f]) * (x - f)
  return turn[last] < 0 ? -at : at
}

/** How much of the legs the stride has (0..1), the hips `turned` round and the figure going at `speed`. It does not get them
 *  back before the blow is over: given back on the way, the boots slide twice as far. */
export const strideHas = (turned: number, speed: number): number =>
  (1 - ramp(turned, SPIN.gives[0], SPIN.gives[1])) * ramp(speed, SPIN.going[0], SPIN.going[1])
