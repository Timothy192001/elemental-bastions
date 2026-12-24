// The third jump: a tucked somersault, the way the stick is pushed (move.ts counts the presses, captain.ts turns the
// body, jump-boost-visuals.ts draws the ribbons behind the hands and feet).
//
// Pure: no DOM, no three.js. Everything is a function of `u`, the share of the flip's time that has gone by (0..1):
//   how far the body is round     `flipSpin`   not at all while it loads, quickest as a ball, slowing as it opens to land
//   how fast it is carried along  `flipPush`   a swell of speed the way of the flip, so it sweeps over the ground
//   what the body does            `flipPose`   load, throw, tuck, open, reach (see the keys below)
//   how much of it the flip has   `flipHold`   eased in; the reach for the ground is held until it is there

/** Which way the third press turns over. */
export type FlipDir = 'front' | 'back' | 'left' | 'right'

export const FLIP = {
  /** the whole flip, from the press until the body is round (s) */
  time: 0.78,
  /** how much further than the run it carries: with the stick pushed, and from a standing jump (m) */
  reach: 2.5,
  drift: 1.3,
  /** the share of the flip in which that speed comes, and in which it goes again */
  swell: 0.4,
  /** the pull of the ground while the body is going over: a longer arc through the air */
  float: 0.75,
  /** the body is the flip's after this share of it */
  take: 0.09,
  /** once round, the legs go on reaching for the ground while they are in the air: this long at most, and as long to let go
   *  (as shares of the flip); once it is there the body is given to the landing this quickly (1/s) */
  reachOn: 0.75,
  letGo: 0.35,
  give: 11,
  /** ... standing still the guard it lands in stays up longer than that (1/s) */
  guard: 5,
  /** ... but the legs already over the last of the fall (s), for the landing to set the feet where they stay */
  touch: 0.17,
  /** the turn goes round a point this far above the hips (m): the middle of the body's weight, so the hips swing too */
  centre: 0.1,
  /** the chest is this much ahead of the middle of the back in every bend, and the small of the back this much behind */
  wave: 0.035,
  /** a flip that meets the ground first is finished this many times as fast */
  hurry: 3,
} as const

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const smooth = (x: number): number => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
/** the area under `smooth` from 0 to x (0..1) */
const under = (x: number): number => x * x * x - (x * x * x * x) / 2

/** The turn of each way (shares of the flip): the knees and arms load before it starts (`load`, about a tenth of a second);
 *  of what is left it is at its quickest at `whip`, as the ball closes, and slows from there to `open` of that at `spot`,
 *  where the body lets go and the eyes find the ground (three quarters of the way round). */
export const FLIP_TURN: Record<FlipDir, { load: number; whip: number; spot: number; open: number }> = {
  front: { load: 0.1, whip: 0.34, spot: 0.68, open: 0.5 },
  back: { load: 0.13, whip: 0.36, spot: 0.68, open: 0.48 },
  left: { load: 0.1, whip: 0.36, spot: 0.7, open: 0.5 },
  right: { load: 0.1, whip: 0.36, spot: 0.7, open: 0.5 },
}
const topOf = (a: number, b: number, k: number): number => 2 / (a + (b - a) * (1 + k) + (1 - b) * k)

/** How fast it goes round (turns a flip): not at all in the load, quickest in the ball, slower as it opens, 0 at both ends. */
export function flipRate(u: number, dir: FlipDir = 'front'): number {
  const { load, whip: a, spot: b, open: k } = FLIP_TURN[dir]
  const t = (u - load) / (1 - load)
  if (t <= 0 || t >= 1) return 0
  const top = topOf(a, b, k) / (1 - load)
  if (t < a) return top * smooth(t / a)
  if (t < b) return top * (1 + (k - 1) * smooth((t - a) / (b - a)))
  return top * k * (1 - smooth((t - b) / (1 - b)))
}

/** How far round the body is (0..1): all of `flipRate` so far. */
export function flipSpin(u: number, dir: FlipDir = 'front'): number {
  const { load, whip: a, spot: b, open: k } = FLIP_TURN[dir]
  const t = clamp01((u - load) / (1 - load))
  const top = topOf(a, b, k)
  if (t < a) return top * a * under(t / a)
  if (t < b) return top * (a / 2 + (t - a) + (k - 1) * (b - a) * under((t - a) / (b - a)))
  return 1 - top * k * (1 - b) * under((1 - t) / (1 - b))
}

/** The extra speed (m/s) `t` seconds into a flip that carries `reach` m further: it swells, holds and dies away. */
export function flipPush(t: number, reach: number): number {
  if (t <= 0 || t >= FLIP.time) return 0
  const u = t / FLIP.time
  const { swell: a } = FLIP
  return (reach / FLIP.time / (1 - a)) * smooth(Math.min(u, 1 - u) / a)
}

/** The way over the ground a flip carries: along the run asked for, else by the way they face (left of +Z is +X). */
export function flipWay(dir: FlipDir, wantX: number, wantZ: number, faceX: number, faceZ: number): { x: number; z: number; pushed: boolean } {
  const w = Math.hypot(wantX, wantZ)
  if (w > 0.5) return { x: wantX / w, z: wantZ / w, pushed: true }
  const f = Math.hypot(faceX, faceZ) || 1
  const x = faceX / f
  const z = faceZ / f
  if (dir === 'front') return { x, z, pushed: false }
  if (dir === 'back') return { x: -x, z: -z, pushed: false }
  return dir === 'left' ? { x: z, z: -x, pushed: false } : { x: -z, z: x, pushed: false }
}

/** How much of the body the flip has (0..1). `u` goes on past 1 while they are still in the air. */
export function flipHold(u: number): number {
  return smooth(u / FLIP.take) * (1 - smooth((u - 1 - FLIP.reachOn) / FLIP.letGo))
}

/** How much of the legs the flip still has (0..1), `height` m over the ground and going up at `vy` m/s. */
export function flipLegs(height: number, vy: number): number {
  if (height <= 0) return 0
  return vy >= 0 ? 1 : smooth(height / -vy / FLIP.touch)
}

/** When the body is wholly its own again, if no ground comes before (a share of the flip, past 1). */
export const FLIP_END = 1 + FLIP.reachOn + FLIP.letGo

// ---- the body ----

/** The parts a pose sets, each as the way it points from its joint (left +X, up +Y, ahead +Z, in the turning body): the
 *  left side, then the right in the same order. */
export const FLIP_LIMBS = ['upperarm_l', 'lowerarm_l', 'thigh_l', 'calf_l', 'foot_l', 'upperarm_r', 'lowerarm_r', 'thigh_r', 'calf_r', 'foot_r'] as const
/** where each of them ends */
export const FLIP_ENDS = ['lowerarm_l', 'hand_l', 'calf_l', 'foot_l', 'ball_l', 'lowerarm_r', 'hand_r', 'calf_r', 'foot_r', 'ball_r'] as const
const SIDE = FLIP_LIMBS.length / 2

type Vec = readonly [number, number, number]
/** degrees: the thigh swung ahead of straight down, and out to its side; the knee's bend; the foot from the shin's line
 *  (about 60 = flat on the ground, 25 = pointed); the knee turned out, so that the shin folds in behind it */
type Leg = readonly [hip: number, out: number, knee: number, toe: number, turn: number]
/** the upper arm's way and the forearm's */
type Arm = readonly [Vec, Vec]
export interface PoseKey {
  at: number
  /** the back bent forward (below 0 = arched), over to the left, and the shoulders turned to the left (radians, all of it) */
  bend: number
  lean: number
  twist: number
  /** the head on top of that: down (below 0 = up and back), and over to the left (radians) */
  nod: number
  tip: number
  /** the whole body off the flip's own axis (radians): over to the left in a front or back flip, forward in a side flip */
  tilt: number
  arms: readonly [Arm, Arm]
  legs: readonly [Leg, Leg]
}

// Each way as somebody who trains it throws it: a quick load (knees, hips and arms go down together), the arms whip up and the
// hips open into the take-off, then the knees come to the chest and the hands take the shins, the body goes over as a ball,
// kicks open with the eyes on the ground, reaches for it, and lands in soft knees with the guard up.
const FRONT: readonly PoseKey[] = [
  { at: 0, bend: 0.12, lean: 0, twist: 0, nod: 0, tip: 0, tilt: 0, arms: [[[0.55, -0.6, 0.35], [0.2, -0.4, 0.89]], [[-0.55, -0.6, 0.35], [-0.2, -0.4, 0.89]]], legs: [[44, 6, 62, 50, 8], [22, 5, 58, 44, 5]] },
  // the load: down over the knees, the arms swung down and back
  { at: 0.1, bend: 0.36, lean: 0, twist: 0, nod: -0.1, tip: 0, tilt: 0, arms: [[[0.4, -0.88, -0.26], [0.18, -0.92, 0.34]], [[-0.4, -0.88, -0.26], [-0.18, -0.92, 0.34]]], legs: [[62, 7, 84, 58, 8], [46, 6, 76, 54, 6]] },
  { at: 0.18, bend: 0.14, lean: 0, twist: 0.02, nod: -0.06, tip: 0, tilt: 0, arms: [[[0.5, -0.44, 0.75], [0.18, -0.08, 0.98]], [[-0.5, -0.44, 0.75], [-0.18, -0.08, 0.98]]], legs: [[48, 6, 62, 40, 8], [14, 5, 46, 34, 6]] },
  // the arms are thrown up and the chest goes after them, over the lead knee as it drives
  { at: 0.28, bend: 0.1, lean: 0, twist: 0.05, nod: 0.06, tip: 0, tilt: 0.02, arms: [[[0.42, 0.82, 0.4], [0.12, 0.66, 0.74]], [[-0.42, 0.82, 0.38], [-0.12, 0.68, 0.72]]], legs: [[58, 7, 74, 34, 8], [-6, 6, 36, 28, 6]] },
  { at: 0.38, bend: 0.66, lean: 0, twist: 0.04, nod: 0.32, tip: 0, tilt: 0.05, arms: [[[0.7, -0.24, 0.62], [-0.1, -0.44, 0.89]], [[-0.7, -0.24, 0.62], [0.1, -0.44, 0.89]]], legs: [[98, 9, 106, 30, 8], [66, 8, 88, 26, 7]] },
  // the ball: thighs on the chest, the shins folded in and held, the elbows out at the sides
  { at: 0.48, bend: 1.08, lean: 0, twist: 0.02, nod: 0.46, tip: 0, tilt: 0.08, arms: [[[0.62, -0.68, -0.34], [-0.5, -0.8, 0.34]], [[-0.62, -0.68, -0.36], [0.5, -0.8, 0.34]]], legs: [[122, 10, 126, 26, 8], [116, 9, 122, 24, 7]] },
  // it kicks open: the hands let go, the eyes look for the ground
  { at: 0.67, bend: 0.46, lean: 0, twist: -0.06, nod: -0.08, tip: 0, tilt: 0.06, arms: [[[0.8, -0.42, 0.42], [0.36, -0.2, 0.91]], [[-0.8, -0.38, 0.44], [-0.36, -0.12, 0.92]]], legs: [[84, 9, 88, 36, 8], [66, 9, 86, 30, 8]] },
  // the chest comes up, the legs swing under it one after the other, the arms out for balance
  { at: 0.85, bend: 0.04, lean: 0, twist: -0.05, nod: 0.06, tip: 0, tilt: 0.02, arms: [[[0.86, 0.04, 0.48], [0.46, 0.42, 0.78]], [[-0.88, 0.1, 0.42], [-0.5, 0.5, 0.7]]], legs: [[46, 8, 46, 46, 8], [20, 8, 50, 38, 8]] },
  // ... and reach for it
  { at: 1.03, bend: 0.16, lean: 0, twist: 0.02, nod: 0.1, tip: 0, tilt: 0, arms: [[[0.8, -0.3, 0.5], [0.34, 0.24, 0.91]], [[-0.82, -0.24, 0.48], [-0.36, 0.3, 0.88]]], legs: [[38, 8, 36, 54, 8], [20, 8, 42, 46, 8]] },
  // never locked: the knees give before it is there, the chest over them again, the hands come to a guard
  { at: 1.4, bend: 0.4, lean: 0, twist: 0.08, nod: 0, tip: 0, tilt: 0, arms: [[[0.5, -0.78, 0.36], [-0.1, 0.36, 0.93]], [[-0.5, -0.8, 0.3], [0.14, 0.2, 0.97]]], legs: [[60, 10, 68, 60, 9], [40, 10, 68, 56, 9]] },
]
const BACK: readonly PoseKey[] = [
  { at: 0, bend: 0.12, lean: 0, twist: 0, nod: -0.04, tip: 0, tilt: 0, arms: [[[0.5, -0.5, 0.5], [0.2, -0.24, 0.95]], [[-0.5, -0.5, 0.5], [-0.2, -0.24, 0.95]]], legs: [[42, 6, 64, 52, 6], [32, 6, 60, 48, 6]] },
  // the load: a quick sit, the arms swung down past the hips, the eyes still ahead
  { at: 0.11, bend: 0.34, lean: 0, twist: 0, nod: -0.26, tip: 0, tilt: 0, arms: [[[0.36, -0.88, -0.3], [0.16, -0.93, 0.32]], [[-0.36, -0.88, -0.3], [-0.16, -0.93, 0.32]]], legs: [[68, 8, 102, 62, 7], [62, 8, 98, 60, 7]] },
  { at: 0.2, bend: 0.06, lean: 0, twist: 0, nod: -0.12, tip: 0, tilt: 0, arms: [[[0.44, -0.3, 0.85], [0.14, 0.06, 0.99]], [[-0.44, -0.3, 0.85], [-0.14, 0.06, 0.99]]], legs: [[28, 7, 56, 42, 7], [20, 7, 52, 40, 6]] },
  // the arms whip up past the ears and the hips open: one long line, the chest up, the head not thrown back
  { at: 0.3, bend: -0.3, lean: 0, twist: -0.03, nod: -0.06, tip: 0, tilt: 0.01, arms: [[[0.34, 0.93, 0.12], [0.02, 0.92, 0.38]], [[-0.34, 0.93, 0.12], [-0.02, 0.92, 0.38]]], legs: [[0, 6, 32, 26, 7], [-10, 6, 34, 24, 6]] },
  { at: 0.4, bend: 0.36, lean: 0, twist: -0.04, nod: 0.08, tip: 0, tilt: 0.04, arms: [[[0.68, 0, 0.7], [-0.02, -0.16, 0.99]], [[-0.68, 0, 0.7], [0.02, -0.16, 0.99]]], legs: [[82, 9, 94, 26, 8], [70, 8, 90, 24, 7]] },
  // the ball: the knees pulled over the head to the hands
  { at: 0.49, bend: 0.94, lean: 0, twist: -0.04, nod: 0.24, tip: 0, tilt: 0.07, arms: [[[0.62, -0.7, -0.26], [-0.48, -0.78, 0.4]], [[-0.62, -0.7, -0.28], [0.48, -0.78, 0.4]]], legs: [[126, 11, 129, 26, 9], [121, 10, 127, 24, 8]] },
  // three quarters round it opens: the head comes back to spot the ground, the chest lifts off the knees
  { at: 0.67, bend: 0.22, lean: 0, twist: 0.05, nod: -0.46, tip: 0, tilt: 0.05, arms: [[[0.84, -0.22, 0.48], [0.44, 0.06, 0.89]], [[-0.84, -0.28, 0.46], [-0.44, 0, 0.9]]], legs: [[80, 10, 84, 34, 9], [62, 9, 84, 28, 8]] },
  { at: 0.85, bend: 0.06, lean: 0, twist: 0.04, nod: -0.14, tip: 0, tilt: 0.02, arms: [[[0.88, 0.06, 0.44], [0.5, 0.44, 0.74]], [[-0.88, -0.02, 0.46], [-0.48, 0.36, 0.8]]], legs: [[44, 8, 46, 46, 8], [24, 8, 50, 38, 8]] },
  { at: 1.03, bend: 0.24, lean: 0, twist: -0.02, nod: 0, tip: 0, tilt: 0, arms: [[[0.8, -0.28, 0.52], [0.32, 0.26, 0.91]], [[-0.8, -0.32, 0.5], [-0.32, 0.2, 0.92]]], legs: [[46, 8, 50, 54, 8], [32, 8, 52, 48, 8]] },
  { at: 1.4, bend: 0.46, lean: 0, twist: 0.08, nod: -0.06, tip: 0, tilt: 0, arms: [[[0.5, -0.78, 0.36], [-0.1, 0.36, 0.93]], [[-0.5, -0.8, 0.3], [0.14, 0.2, 0.97]]], legs: [[66, 10, 74, 60, 9], [46, 10, 72, 57, 9]] },
]
// A side somersault over the left shoulder: that hip and shoulder lead, the left knee drives while the right leg pushes, and
// the right foot is down first with the left coming after it: a step, ready to run on or to stand in.
const LEFT: readonly PoseKey[] = [
  { at: 0, bend: 0.12, lean: 0.06, twist: 0, nod: 0, tip: 0, tilt: 0, arms: [[[0.6, -0.58, 0.4], [0.24, -0.34, 0.91]], [[-0.55, -0.6, 0.4], [-0.16, -0.4, 0.9]]], legs: [[42, 8, 62, 50, 10], [26, 12, 58, 46, 10]] },
  // the load: down on the right leg, the arms swung down across it, the left hip already on its way
  { at: 0.1, bend: 0.32, lean: 0.12, twist: -0.16, nod: -0.06, tip: 0.04, tilt: 0.02, arms: [[[0.36, -0.9, 0.16], [-0.1, -0.86, 0.5]], [[-0.6, -0.78, -0.16], [-0.3, -0.88, 0.36]]], legs: [[64, 12, 94, 58, 12], [56, 16, 96, 56, 12]] },
  { at: 0.18, bend: 0.16, lean: 0.34, twist: 0.04, nod: -0.04, tip: 0.02, tilt: 0.04, arms: [[[0.72, -0.36, 0.6], [0.3, -0.1, 0.95]], [[-0.66, -0.32, 0.68], [-0.26, 0, 0.97]]], legs: [[62, 12, 78, 42, 13], [18, 16, 48, 40, 12]] },
  // the right arm throws over the head, the left shoulder dips, the right leg pushes long
  { at: 0.28, bend: 0.1, lean: 0.62, twist: 0.24, nod: 0.02, tip: -0.06, tilt: 0.08, arms: [[[0.86, 0.3, 0.42], [0.4, 0.5, 0.77]], [[-0.3, 0.9, 0.3], [0.2, 0.86, 0.47]]], legs: [[80, 14, 92, 32, 14], [-4, 16, 34, 26, 12]] },
  { at: 0.38, bend: 0.5, lean: 0.46, twist: 0.26, nod: 0.18, tip: -0.02, tilt: 0.14, arms: [[[0.74, -0.34, 0.58], [0.04, -0.2, 0.98]], [[-0.62, 0.14, 0.77], [0.2, 0, 0.98]]], legs: [[106, 14, 112, 28, 13], [66, 14, 88, 24, 11]] },
  // the ball: the knees in, the arms tight to the ribs
  { at: 0.48, bend: 0.9, lean: 0.2, twist: 0.2, nod: 0.3, tip: 0.02, tilt: 0.2, arms: [[[0.52, -0.82, -0.24], [-0.46, -0.72, 0.52]], [[-0.52, -0.82, -0.26], [0.46, -0.72, 0.52]]], legs: [[124, 13, 129, 26, 12], [117, 12, 126, 24, 10]] },
  { at: 0.67, bend: 0.34, lean: -0.16, twist: -0.1, nod: -0.12, tip: -0.1, tilt: 0.14, arms: [[[0.84, -0.18, 0.5], [0.44, 0.12, 0.89]], [[-0.8, -0.44, 0.42], [-0.4, -0.16, 0.9]]], legs: [[86, 18, 92, 34, 15], [58, 13, 74, 34, 10]] },
  // the right leg is down first: the hips are over it, the chest still coming up the other way
  { at: 0.85, bend: 0.1, lean: -0.24, twist: -0.12, nod: -0.02, tip: 0.1, tilt: 0.04, arms: [[[0.88, 0.2, 0.44], [0.46, 0.54, 0.7]], [[-0.9, -0.1, 0.42], [-0.5, 0.26, 0.82]]], legs: [[60, 18, 70, 40, 16], [18, 11, 36, 48, 10]] },
  { at: 1.03, bend: 0.2, lean: -0.1, twist: -0.04, nod: 0.04, tip: 0.05, tilt: 0, arms: [[[0.82, -0.16, 0.54], [0.34, 0.32, 0.88]], [[-0.8, -0.34, 0.48], [-0.32, 0.18, 0.93]]], legs: [[52, 14, 64, 50, 14], [28, 11, 44, 54, 10]] },
  { at: 1.4, bend: 0.42, lean: 0, twist: 0.06, nod: 0, tip: 0, tilt: 0, arms: [[[0.5, -0.78, 0.36], [-0.1, 0.36, 0.93]], [[-0.5, -0.8, 0.3], [0.14, 0.2, 0.97]]], legs: [[62, 13, 76, 58, 12], [40, 12, 66, 58, 11]] },
]
const RAD = Math.PI / 180

/** The numbers of a key in a row: the back, the head and the tilt, then the arms, then the legs. */
const BODY = 6
const ARMS = BODY
const LEGS = BODY + 12
export interface PoseTrack {
  at: readonly number[]
  v: readonly (readonly number[])[]
  /** how fast each number goes at each key (none at the ends) */
  m: readonly (readonly number[])[]
}
export function poseTrack(keys: readonly PoseKey[]): PoseTrack {
  const at = keys.map((k) => k.at)
  const v = keys.map((k) => [k.bend, k.lean, k.twist, k.nod, k.tip, k.tilt, ...k.arms.flat(2), ...k.legs.flat()])
  const m = v.map((row, i) =>
    row.map((x, c) => {
      if (i === 0 || i === v.length - 1) return 0
      // through a key without a stop; a number that turns back there turns round softly
      const before = (x - v[i - 1][c]) / (at[i] - at[i - 1])
      const after = (v[i + 1][c] - x) / (at[i + 1] - at[i])
      return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
    }),
  )
  return { at, v, m }
}
const TRACKS: Record<'front' | 'back' | 'left', PoseTrack> = { front: poseTrack(FRONT), back: poseTrack(BACK), left: poseTrack(LEFT) }

/** Number `c` of a track at `u`: a curve through the keys with no corner in it, never past them. */
function read(k: PoseTrack, u: number, c: number): number {
  const last = k.at.length - 1
  if (u <= k.at[0]) return k.v[0][c]
  if (u >= k.at[last]) return k.v[last][c]
  let i = 0
  while (u > k.at[i + 1]) i++
  const h = k.at[i + 1] - k.at[i]
  const t = (u - k.at[i]) / h
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * k.v[i][c] + (t3 - 2 * t2 + t) * h * k.m[i][c] + (3 * t2 - 2 * t3) * k.v[i + 1][c] + (t3 - t2) * h * k.m[i + 1][c]
}

export interface FlipPose {
  /** a unit vector for each of FLIP_LIMBS, x y z after one another */
  limbs: Float64Array
  /** the small, the middle and the top of the back: bent forward, and over to the left (radians, of each) */
  bend: [number, number, number]
  lean: [number, number, number]
  /** the shoulders turned to the left; the head down, and over to the left (radians) */
  twist: number
  nod: number
  tip: number
  /** the whole body off the flip's axis (see `Key`) */
  tilt: number
}

export function makeFlipPose(): FlipPose {
  return { limbs: new Float64Array(FLIP_LIMBS.length * 3), bend: [0, 0, 0], lean: [0, 0, 0], twist: 0, nod: 0, tip: 0, tilt: 0 }
}

/** The body `u` into a flip (written into `out`): one movement from the take-off to the reach for the ground. */
export function flipPose(dir: FlipDir, u: number, out: FlipPose): FlipPose {
  const mirror = dir === 'right'
  return readPose(TRACKS[mirror ? 'left' : dir], u, out, mirror)
}

/** The body at `u` of a row of keys (written into `out`), left and right swapped with `mirror`. */
export function readPose(k: PoseTrack, u: number, out: FlipPose, mirror = false): FlipPose {
  const over = mirror ? -1 : 1
  for (let i = 0; i < 3; i++) {
    // (a bend runs through the back: the chest first, the hips last)
    const at = u + (i - 1) * FLIP.wave
    out.bend[i] = read(k, at, 0) / 3
    out.lean[i] = (read(k, at, 1) / 3) * over
  }
  out.twist = read(k, u, 2) * over
  out.nod = read(k, u, 3)
  out.tip = read(k, u, 4) * over
  out.tilt = read(k, u, 5)
  const put = (i: number, x: number, y: number, z: number): void => {
    const l = Math.hypot(x, y, z) || 1
    out.limbs[i * 3] = (x / l) * over
    out.limbs[i * 3 + 1] = y / l
    out.limbs[i * 3 + 2] = z / l
  }
  for (let s = 0; s < 2; s++) {
    // the right-hand side of a mirrored pose is the left of the drawn one
    const to = (mirror ? 1 - s : s) * SIDE
    const arm = ARMS + s * 6
    for (let j = 0; j < 2; j++) put(to + j, read(k, u, arm + j * 3), read(k, u, arm + j * 3 + 1), read(k, u, arm + j * 3 + 2))
    const leg = LEGS + s * 5
    const hip = read(k, u, leg) * RAD
    const wide = read(k, u, leg + 1) * RAD
    const turn = read(k, u, leg + 4) * RAD
    // down the thigh; and square to it, the way the shin folds: behind it, and inward as the knee turns out
    // (drawn for the left leg, and mirrored for the right)
    const x = Math.cos(hip) * Math.sin(wide)
    const y = -Math.cos(hip) * Math.cos(wide)
    const z = Math.sin(hip)
    const bx = Math.sin(hip) * Math.sin(wide) * Math.cos(turn) - Math.cos(wide) * Math.sin(turn)
    const by = -Math.sin(hip) * Math.cos(wide) * Math.cos(turn) - Math.sin(wide) * Math.sin(turn)
    const bz = -Math.cos(hip) * Math.cos(turn)
    const side = s === 0 ? 1 : -1
    let a = 0
    for (let j = 0; j < 3; j++) {
      if (j === 1) a = read(k, u, leg + 2) * RAD
      if (j === 2) a -= read(k, u, leg + 3) * RAD
      const c = Math.cos(a)
      const f = Math.sin(a)
      put(to + 2 + j, (x * c + bx * f) * side, y * c + by * f, z * c + bz * f)
    }
  }
  return out
}
