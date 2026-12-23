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
  time: 0.66,
  /** the turn: at its quickest here, with the knees drawn up; and from here on it slows, from this share of its quickest
   *  (an open body turns slower than a gathered one) */
  whip: 0.22,
  spot: 0.62,
  open: 0.6,
  /** how much further than the run it carries: with the stick pushed, and from a standing jump (m) */
  reach: 2.5,
  drift: 1.3,
  /** the share of the flip in which that speed comes, and in which it goes again */
  swell: 0.4,
  /** the pull of the ground while the body is going over: a longer arc through the air */
  float: 0.8,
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
interface Key {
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

const FRONT: readonly Key[] = [
  // the arms are thrown up and the chest goes after them, over the lead knee as it drives
  { at: 0, bend: 0.1, lean: 0, twist: 0, nod: 0, tip: 0, tilt: 0, arms: [[[0.46, 0.74, 0.5], [0.26, 0.56, 0.79]], [[-0.46, 0.76, 0.46], [-0.26, 0.6, 0.76]]], legs: [[46, 6, 60, 45, 8], [-10, 5, 40, 30, 5]] },
  // gathered: the arms whip down past the shins, the back rounds, the other knee comes after the first
  { at: 0.22, bend: 0.78, lean: 0, twist: 0.14, nod: 0.3, tip: 0, tilt: 0.1, arms: [[[0.46, -0.22, 0.86], [0.16, -0.5, 0.85]], [[-0.5, 0.02, 0.86], [-0.16, -0.4, 0.9]]], legs: [[92, 10, 82, 40, 12], [42, 9, 70, 26, 8]] },
  // over the top and floating: a long stride with soft knees, the arms opening like wings
  { at: 0.5, bend: 0.34, lean: 0, twist: -0.12, nod: -0.24, tip: 0, tilt: 0.14, arms: [[[0.9, -0.06, 0.42], [0.66, 0.28, 0.7]], [[-0.92, 0.12, 0.26], [-0.72, 0.52, 0.46]]], legs: [[66, 11, 36, 34, 10], [-8, 10, 43, 24, 12]] },
  // the ground is found: the chest comes up, the legs swing under it one after the other
  { at: 0.78, bend: -0.02, lean: 0, twist: -0.06, nod: 0.06, tip: 0, tilt: 0.05, arms: [[[0.86, 0.12, 0.44], [0.55, 0.46, 0.7]], [[-0.9, 0.2, 0.34], [-0.62, 0.56, 0.55]]], legs: [[44, 8, 30, 48, 8], [6, 7, 43, 34, 8]] },
  // ... and reach for it, the arms coming down for balance
  { at: 1.02, bend: 0.14, lean: 0, twist: 0.02, nod: 0.14, tip: 0, tilt: 0, arms: [[[0.86, -0.18, 0.44], [0.56, 0.2, 0.8]], [[-0.88, -0.08, 0.42], [-0.6, 0.32, 0.72]]], legs: [[34, 8, 28, 56, 8], [12, 8, 36, 46, 8]] },
  // never locked: the knees give before it is there, the chest over them again
  { at: 1.4, bend: 0.3, lean: 0, twist: 0, nod: 0.12, tip: 0, tilt: 0, arms: [[[0.72, -0.52, 0.42], [0.42, -0.1, 0.9]], [[-0.76, -0.48, 0.36], [-0.46, -0.04, 0.88]]], legs: [[44, 9, 46, 60, 8], [22, 9, 48, 54, 8]] },
]
const BACK: readonly Key[] = [
  // the arms swing up, the chest lifts and leads them backward, the knees still loaded
  { at: 0, bend: -0.12, lean: 0, twist: 0, nod: -0.1, tip: 0, tilt: 0, arms: [[[0.4, 0.88, 0.26], [0.1, 0.98, 0.12]], [[-0.4, 0.88, 0.26], [-0.1, 0.98, 0.12]]], legs: [[26, 6, 48, 40, 6], [10, 6, 40, 32, 6]] },
  // the knees drive up over the chest, the head looks back for the ground
  { at: 0.22, bend: -0.22, lean: 0, twist: -0.12, nod: -0.42, tip: 0, tilt: 0.08, arms: [[[0.66, 0.6, 0.45], [0.36, 0.8, 0.48]], [[-0.66, 0.42, 0.62], [-0.34, 0.62, 0.7]]], legs: [[82, 10, 80, 36, 12], [40, 9, 68, 26, 8]] },
  // a long arch over the top, the first leg whipping through ahead of the other
  { at: 0.5, bend: -0.44, lean: 0, twist: 0.12, nod: -0.4, tip: 0, tilt: 0.13, arms: [[[0.9, 0.34, -0.26], [0.72, 0.68, 0.06]], [[-0.93, 0.26, -0.16], [-0.74, 0.62, 0.2]]], legs: [[54, 11, 32, 28, 10], [-10, 10, 43, 24, 12]] },
  { at: 0.78, bend: 0.06, lean: 0, twist: 0.05, nod: 0.02, tip: 0, tilt: 0.04, arms: [[[0.9, 0.14, 0.34], [0.6, 0.5, 0.62]], [[-0.9, 0.04, 0.4], [-0.58, 0.4, 0.7]]], legs: [[44, 8, 34, 46, 8], [12, 7, 43, 34, 8]] },
  { at: 1.02, bend: 0.2, lean: 0, twist: -0.02, nod: 0.12, tip: 0, tilt: 0, arms: [[[0.84, -0.14, 0.5], [0.52, 0.24, 0.82]], [[-0.84, -0.22, 0.48], [-0.5, 0.16, 0.85]]], legs: [[36, 8, 30, 56, 8], [16, 8, 38, 46, 8]] },
  { at: 1.4, bend: 0.34, lean: 0, twist: 0, nod: 0.1, tip: 0, tilt: 0, arms: [[[0.7, -0.52, 0.46], [0.38, -0.1, 0.92]], [[-0.7, -0.54, 0.44], [-0.38, -0.12, 0.92]]], legs: [[46, 9, 48, 60, 8], [26, 9, 50, 54, 8]] },
]
// an aerial over the left: the right leg swings up first, the left pushes off and comes after it with its knee turned out
const LEFT: readonly Key[] = [
  { at: 0, bend: 0.12, lean: 0.3, twist: 0, nod: 0, tip: 0.06, tilt: 0, arms: [[[0.68, 0.66, 0.32], [0.4, 0.86, 0.32]], [[-0.36, 0.9, 0.26], [0.12, 0.96, 0.24]]], legs: [[34, 6, 56, 40, 15], [4, 20, 38, 30, 20]] },
  // over the bent leg, reaching low the way it goes; the free leg already high
  { at: 0.22, bend: 0.34, lean: 0.52, twist: 0.24, nod: -0.05, tip: -0.16, tilt: 0.12, arms: [[[0.78, 0.16, 0.6], [0.34, 0.1, 0.94]], [[-0.62, 0.5, 0.6], [-0.04, 0.68, 0.73]]], legs: [[52, 24, 84, 30, 45], [26, 46, 44, 26, 38]] },
  // a wide wheel with soft knees, one leg leading the other round
  { at: 0.5, bend: 0.18, lean: 0.06, twist: 0.12, nod: -0.2, tip: -0.12, tilt: 0.16, arms: [[[0.9, 0.3, 0.32], [0.58, 0.64, 0.5]], [[-0.9, 0.26, 0.34], [-0.52, 0.6, 0.6]]], legs: [[34, 44, 45, 26, 62], [22, 50, 34, 26, 42]] },
  // the free leg is down first: the hips are over it, the chest still coming up the other way
  { at: 0.78, bend: 0.1, lean: -0.26, twist: -0.08, nod: 0.02, tip: 0.1, tilt: 0.05, arms: [[[0.88, 0.3, 0.34], [0.5, 0.68, 0.54]], [[-0.92, -0.06, 0.36], [-0.6, 0.3, 0.74]]], legs: [[32, 32, 45, 32, 52], [22, 15, 30, 46, 18]] },
  { at: 1.02, bend: 0.16, lean: -0.1, twist: -0.02, nod: 0.12, tip: 0.04, tilt: 0, arms: [[[0.88, 0, 0.44], [0.54, 0.36, 0.76]], [[-0.86, -0.28, 0.42], [-0.54, 0.1, 0.83]]], legs: [[30, 19, 40, 48, 28], [24, 11, 32, 56, 12]] },
  { at: 1.4, bend: 0.32, lean: 0, twist: 0, nod: 0.1, tip: 0, tilt: 0, arms: [[[0.76, -0.46, 0.44], [0.44, -0.04, 0.9]], [[-0.74, -0.54, 0.4], [-0.42, -0.12, 0.9]]], legs: [[40, 13, 50, 58, 14], [30, 12, 48, 58, 12]] },
]
const RAD = Math.PI / 180

/** The numbers of a key in a row: the back, the head and the tilt, then the arms, then the legs. */
const BODY = 6
const ARMS = BODY
const LEGS = BODY + 12
interface Track {
  at: readonly number[]
  v: readonly (readonly number[])[]
  /** how fast each number goes at each key (none at the ends) */
  m: readonly (readonly number[])[]
}
function track(keys: readonly Key[]): Track {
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
const TRACKS: Record<'front' | 'back' | 'left', Track> = { front: track(FRONT), back: track(BACK), left: track(LEFT) }

/** Number `c` of a track at `u`: a curve through the keys with no corner in it, never past them. */
function read(k: Track, u: number, c: number): number {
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
  const k = TRACKS[mirror ? 'left' : dir]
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
