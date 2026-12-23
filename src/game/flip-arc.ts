// The third jump: a wide, athletic flip, the way the stick is pushed (move.ts counts the presses, captain.ts turns the
// body, jump-boost-visuals.ts draws the ribbons behind the hands and feet).
//
// Pure: no DOM, no three.js. Everything is a function of `u`, the share of the flip's time that has gone by (0..1):
//   how far the body is round     `flipSpin`   whipped out of the take-off, floating over the top, slowing into the landing
//   how fast it is carried along  `flipPush`   a swell of speed the way of the flip, so it sweeps over the ground
//   what the body does            `flipPose`   the chest leans the way it goes, the knees drive up, the body opens over the
//                                              top with soft knees, the eyes find the ground and the legs reach for it
//   how much of it the flip has   `flipHold`   eased in; the reach for the ground is held until it is there

/** Which way the third press turns over. */
export type FlipDir = 'front' | 'back' | 'left' | 'right'

export const FLIP = {
  /** the whole flip, from the press until the body is round (s) */
  time: 0.74,
  /** the turn: at its quickest here, with the knees drawn up; and from here on it slows, from this share of its quickest
   *  (an open body turns slower than a gathered one) */
  whip: 0.26,
  spot: 0.66,
  open: 0.5,
  /** how much further than the run it carries: with the stick pushed, and from a standing jump (m) */
  reach: 2.5,
  drift: 1.3,
  /** the share of the flip in which that speed comes, and in which it goes again */
  swell: 0.4,
  /** the pull of the ground while the body is going over: a longer arc through the air */
  float: 0.75,
  /** the body is the flip's after this share of it */
  take: 0.16,
  /** once round, the legs go on reaching for the ground while they are in the air: this long at most, and as long to let go
   *  (as shares of the flip); once it is there the body is given to the landing this quickly (1/s) */
  reachOn: 0.75,
  letGo: 0.35,
  give: 11,
  /** ... but the legs already over the last of the fall (s), for the landing to set the feet where they stay */
  touch: 0.13,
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

const TOP = 2 / (FLIP.whip + (FLIP.spot - FLIP.whip) * (1 + FLIP.open) + (1 - FLIP.spot) * FLIP.open)

/** How fast it goes round (turns a flip): quick with the knees up, slower as it opens, and 0 at both ends. */
export function flipRate(u: number): number {
  const { whip: a, spot: b, open: k } = FLIP
  if (u <= 0 || u >= 1) return 0
  if (u < a) return TOP * smooth(u / a)
  if (u < b) return TOP * (1 + (k - 1) * smooth((u - a) / (b - a)))
  return TOP * k * (1 - smooth((u - b) / (1 - b)))
}

/** How far round the body is (0..1): all of `flipRate` so far. */
export function flipSpin(u: number): number {
  const t = clamp01(u)
  const { whip: a, spot: b, open: k } = FLIP
  if (t < a) return TOP * a * under(t / a)
  if (t < b) return TOP * (a / 2 + (t - a) + (k - 1) * (b - a) * under((t - a) / (b - a)))
  return 1 - TOP * k * (1 - b) * under((1 - t) / (1 - b))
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

// Each way is a tucked somersault as an acrobat throws it: the arms swing up and pull, the knees come to the chest one a
// little after the other and the hands take the shins, the body goes over as a ball, then it kicks open, finds the ground
// and reaches for it with soft knees that give.
const FRONT: readonly PoseKey[] = [
  // the arms are thrown up and the chest goes after them, over the lead knee as it drives
  { at: 0, bend: 0.1, lean: 0, twist: 0, nod: 0, tip: 0, tilt: 0, arms: [[[0.46, 0.74, 0.5], [0.2, 0.6, 0.79]], [[-0.46, 0.76, 0.46], [-0.2, 0.64, 0.76]]], legs: [[46, 6, 60, 45, 8], [-6, 5, 44, 30, 5]] },
  // the arms whip down, the back rounds and the chin goes in, both knees on their way to the chest
  { at: 0.2, bend: 0.8, lean: 0, twist: 0.1, nod: 0.42, tip: 0, tilt: 0.06, arms: [[[0.46, -0.3, 0.82], [0.04, -0.52, 0.85]], [[-0.48, -0.16, 0.84], [-0.04, -0.42, 0.9]]], legs: [[112, 9, 108, 34, 8], [88, 8, 98, 28, 6]] },
  // the ball: thighs on the chest, the shins folded in and held, the elbows out at the sides
  { at: 0.42, bend: 1.08, lean: 0, twist: 0.02, nod: 0.46, tip: 0, tilt: 0.08, arms: [[[0.62, -0.62, -0.48], [-0.5, -0.8, 0.34]], [[-0.62, -0.62, -0.5], [0.5, -0.8, 0.34]]], legs: [[122, 10, 126, 26, 8], [115, 9, 122, 24, 7]] },
  // it kicks open: the hands let go, the eyes look for the ground
  { at: 0.62, bend: 0.5, lean: 0, twist: -0.06, nod: -0.02, tip: 0, tilt: 0.06, arms: [[[0.8, -0.42, 0.42], [0.36, -0.2, 0.91]], [[-0.8, -0.38, 0.44], [-0.36, -0.12, 0.92]]], legs: [[84, 9, 88, 36, 8], [66, 9, 86, 30, 8]] },
  // the chest comes up, the legs swing under it one after the other, the arms out for balance
  { at: 0.82, bend: 0.04, lean: 0, twist: -0.05, nod: 0.06, tip: 0, tilt: 0.02, arms: [[[0.86, 0.04, 0.48], [0.46, 0.42, 0.78]], [[-0.88, 0.1, 0.42], [-0.5, 0.5, 0.7]]], legs: [[46, 8, 44, 46, 8], [20, 8, 52, 36, 8]] },
  // ... and reach for it
  { at: 1.02, bend: 0.16, lean: 0, twist: 0.02, nod: 0.12, tip: 0, tilt: 0, arms: [[[0.84, -0.2, 0.46], [0.44, 0.18, 0.86]], [[-0.86, -0.12, 0.44], [-0.48, 0.28, 0.82]]], legs: [[38, 8, 36, 54, 8], [20, 8, 42, 46, 8]] },
  // never locked: the knees give before it is there, the chest over them again
  { at: 1.4, bend: 0.4, lean: 0, twist: 0, nod: 0.06, tip: 0, tilt: 0, arms: [[[0.7, -0.54, 0.44], [0.32, -0.12, 0.92]], [[-0.74, -0.5, 0.4], [-0.36, -0.06, 0.92]]], legs: [[58, 10, 64, 60, 9], [38, 10, 66, 56, 9]] },
]
const BACK: readonly PoseKey[] = [
  // the arms swing up past the ears, the chest lifts and leads them backward, the knees still loaded
  { at: 0, bend: -0.14, lean: 0, twist: 0, nod: -0.1, tip: 0, tilt: 0, arms: [[[0.4, 0.86, 0.3], [0.04, 0.9, 0.44]], [[-0.4, 0.86, 0.3], [-0.04, 0.9, 0.44]]], legs: [[26, 6, 48, 40, 6], [10, 6, 44, 32, 6]] },
  // the hips go over the shoulders: the knees are pulled up to the hands
  { at: 0.2, bend: 0.12, lean: 0, twist: -0.08, nod: -0.3, tip: 0, tilt: 0.05, arms: [[[0.6, 0.28, 0.75], [0.12, 0.16, 0.98]], [[-0.6, 0.16, 0.78], [-0.12, 0.04, 0.99]]], legs: [[98, 10, 96, 34, 9], [76, 9, 88, 28, 7]] },
  // the ball
  { at: 0.42, bend: 0.86, lean: 0, twist: 0, nod: 0.1, tip: 0, tilt: 0.08, arms: [[[0.62, -0.66, -0.3], [-0.48, -0.76, 0.44]], [[-0.62, -0.66, -0.32], [0.48, -0.76, 0.44]]], legs: [[122, 11, 124, 26, 9], [114, 10, 120, 24, 8]] },
  // it opens early to see the ground, the chest lifting off the knees
  { at: 0.62, bend: 0.3, lean: 0, twist: 0.06, nod: -0.24, tip: 0, tilt: 0.06, arms: [[[0.84, -0.18, 0.5], [0.44, 0.14, 0.88]], [[-0.84, -0.24, 0.48], [-0.44, 0.06, 0.9]]], legs: [[78, 10, 80, 34, 9], [58, 9, 82, 28, 8]] },
  { at: 0.82, bend: 0.1, lean: 0, twist: 0.04, nod: 0.02, tip: 0, tilt: 0.02, arms: [[[0.88, 0.06, 0.44], [0.5, 0.44, 0.74]], [[-0.88, -0.02, 0.46], [-0.48, 0.36, 0.8]]], legs: [[46, 8, 44, 46, 8], [22, 8, 52, 36, 8]] },
  { at: 1.02, bend: 0.22, lean: 0, twist: -0.02, nod: 0.1, tip: 0, tilt: 0, arms: [[[0.82, -0.18, 0.52], [0.42, 0.2, 0.88]], [[-0.82, -0.24, 0.5], [-0.4, 0.14, 0.9]]], legs: [[40, 8, 38, 54, 8], [24, 8, 44, 46, 8]] },
  { at: 1.4, bend: 0.44, lean: 0, twist: 0, nod: 0.04, tip: 0, tilt: 0, arms: [[[0.68, -0.54, 0.48], [0.3, -0.12, 0.94]], [[-0.68, -0.56, 0.46], [-0.3, -0.14, 0.94]]], legs: [[60, 10, 66, 60, 9], [42, 10, 68, 56, 9]] },
]
// a side somersault over the left shoulder: the chest dips that way, the knees come up after it, the left one leading
const LEFT: readonly PoseKey[] = [
  { at: 0, bend: 0.12, lean: 0.3, twist: 0, nod: 0, tip: 0.06, tilt: 0, arms: [[[0.68, 0.66, 0.32], [0.3, 0.8, 0.52]], [[-0.36, 0.88, 0.32], [0.16, 0.86, 0.48]]], legs: [[34, 6, 56, 40, 12], [4, 16, 44, 30, 14]] },
  // the right arm throws over the head, the left pulls in at the ribs
  { at: 0.2, bend: 0.5, lean: 0.56, twist: 0.2, nod: 0.16, tip: 0.1, tilt: 0.1, arms: [[[0.72, -0.42, 0.55], [0.06, -0.3, 0.95]], [[-0.5, 0.3, 0.81], [0.2, 0.02, 0.98]]], legs: [[104, 16, 104, 32, 16], [78, 20, 92, 28, 14]] },
  // the ball, a little open at the knees
  { at: 0.42, bend: 0.84, lean: 0.2, twist: 0.08, nod: 0.3, tip: 0.02, tilt: 0.12, arms: [[[0.64, -0.65, -0.3], [-0.46, -0.76, 0.46]], [[-0.64, -0.65, -0.3], [0.46, -0.76, 0.46]]], legs: [[118, 17, 122, 26, 14], [110, 16, 118, 24, 12]] },
  { at: 0.62, bend: 0.36, lean: -0.16, twist: -0.04, nod: -0.04, tip: -0.08, tilt: 0.08, arms: [[[0.86, -0.1, 0.5], [0.46, 0.2, 0.86]], [[-0.84, -0.36, 0.42], [-0.44, -0.1, 0.89]]], legs: [[76, 20, 84, 32, 16], [64, 14, 78, 32, 10]] },
  // the right leg is down first: the hips are over it, the chest still coming up the other way
  { at: 0.82, bend: 0.1, lean: -0.24, twist: -0.06, nod: 0.02, tip: 0.08, tilt: 0.03, arms: [[[0.88, 0.22, 0.42], [0.46, 0.58, 0.67]], [[-0.9, -0.08, 0.42], [-0.52, 0.28, 0.8]]], legs: [[44, 18, 54, 38, 18], [28, 12, 40, 46, 10]] },
  { at: 1.02, bend: 0.18, lean: -0.1, twist: -0.02, nod: 0.1, tip: 0.04, tilt: 0, arms: [[[0.86, -0.04, 0.5], [0.46, 0.3, 0.84]], [[-0.84, -0.28, 0.46], [-0.46, 0.08, 0.88]]], legs: [[36, 13, 44, 48, 14], [28, 11, 38, 54, 10]] },
  { at: 1.4, bend: 0.4, lean: 0, twist: 0, nod: 0.06, tip: 0, tilt: 0, arms: [[[0.72, -0.5, 0.48], [0.36, -0.08, 0.93]], [[-0.72, -0.55, 0.44], [-0.34, -0.14, 0.93]]], legs: [[52, 13, 66, 58, 12], [44, 12, 64, 58, 11]] },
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
