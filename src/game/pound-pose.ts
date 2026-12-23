// The Ground Pound: how the body goes about it, from the press to standing again.
//   coil     a beat hanging in the air: the knees come up, both fists go back over the head with the elbows bent
//   drive    down as one tucked piece, the fists swinging over and leading, the legs reaching only at the last
//   impact   the ground is taken in a deep crouch with both fists in it: down, a small give back up, held, and up again
// The air part is laid over whatever plays by captain.ts (`stepPound`), on every body; the impact is a clip posed on the
// body's own stance (seismic-slam-clip.ts `makePoundClip`). Pure: tested in pound-pose.test.ts.

import { poseTrack, readPose, type FlipPose, type PoseKey } from './flip-arc.ts'

export const POUND_CLIP = 'Pound_Impact'

export const POUND = {
  /** the beat in the air before the dive (s), and how fast it still rises as that begins (m/s) */
  coil: 0.2,
  lift: 2.4,
  /** the dive is at its full speed this long after (s) */
  drop: 0.07,
  /** the body is the pound's this soon after the press, and the landing's this soon after the ground (1/s; legs, the rest) */
  take: 26,
  give: [34, 18],
  /** how far the whole body leans into the drive (radians) */
  lean: 0.34,
} as const

/** How fast it goes up (+) or down (m/s) `t` seconds after the press, at a dive of `dive` m/s. */
export function poundSpeed(t: number, dive: number): number {
  const { coil, drop, lift } = POUND
  if (t < coil) return lift * (1 - t / coil)
  return -dive * Math.min(1, (t - coil) / drop)
}

const { coil } = POUND
const KEYS: readonly PoseKey[] = [
  // as the jump left it, the arms already on their way up
  { at: 0, bend: 0.2, lean: 0, twist: 0, nod: 0, tip: 0, tilt: 0, arms: [[[0.7, 0.2, 0.68], [0.1, 0.62, 0.78]], [[-0.7, 0.16, 0.7], [-0.1, 0.58, 0.81]]], legs: [[62, 10, 74, 40, 8], [36, 9, 66, 34, 8]] },
  // coiled: the knees up, the fists back past the ears, the eyes on the spot below
  { at: coil * 0.75, bend: 0.3, lean: 0, twist: 0.05, nod: 0.16, tip: 0, tilt: 0, arms: [[[0.62, 0.74, 0.26], [-0.34, 0.42, -0.84]], [[-0.62, 0.72, 0.3], [0.34, 0.44, -0.83]]], legs: [[108, 15, 118, 34, 12], [92, 13, 112, 30, 10]] },
  { at: coil, bend: 0.36, lean: 0, twist: 0.04, nod: 0.18, tip: 0, tilt: 0.04, arms: [[[0.58, 0.78, 0.24], [-0.36, 0.36, -0.86]], [[-0.58, 0.77, 0.28], [0.36, 0.38, -0.85]]], legs: [[110, 15, 119, 34, 12], [95, 13, 114, 30, 10]] },
  // down: the fists come over, the elbows leading, the back closing over the knees
  { at: coil + 0.07, bend: 0.72, lean: 0, twist: 0, nod: -0.06, tip: 0, tilt: 0.8, arms: [[[0.46, 0.2, 0.87], [-0.2, 0.46, 0.86]], [[-0.46, 0.18, 0.88], [0.2, 0.42, 0.88]]], legs: [[104, 15, 112, 40, 12], [88, 13, 108, 36, 10]] },
  // the fists lead, the legs unfold a little to meet the ground bent
  { at: coil + 0.16, bend: 0.86, lean: 0, twist: 0, nod: -0.22, tip: 0, tilt: 1, arms: [[[0.44, -0.36, 0.82], [-0.14, -0.62, 0.77]], [[-0.44, -0.38, 0.81], [0.14, -0.66, 0.74]]], legs: [[92, 16, 98, 54, 14], [72, 15, 94, 50, 12]] },
]
const TRACK = poseTrack(KEYS)

/** The body `t` seconds after the press, in the air (`out.tilt`: the share of `POUND.lean`). */
export function poundPose(t: number, out: FlipPose): FlipPose {
  return readPose(TRACK, t, out)
}
