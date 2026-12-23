// The third jump: a wide, open flip, the way the stick is pushed (move.ts counts the presses, captain.ts turns the body,
// jump-boost-visuals.ts draws the ribbons behind the hands and feet).
//
// Pure: no DOM, no three.js. Everything is a function of `u`, the share of the flip's time that has gone by (0..1):
//   how far the body is round     `flipSpin`   gathers way, turns evenly, and lets go again: no jerk at either end
//   how fast it is carried along  `flipPush`   a swell of speed the way of the flip, so it sweeps over the ground
//   what the limbs do             `flipPose`   thrown open and wide, never tucked, and eased in and out of what plays anyway

/** Which way the third press turns over. */
export type FlipDir = 'front' | 'back' | 'left' | 'right'

export const FLIP = {
  /** the whole flip, from the press until the body is round (s) */
  time: 0.66,
  /** the turn gathers over the first share of it, and runs out over the last */
  gather: 0.3,
  settle: 0.36,
  /** how much further than the run it carries: with the stick pushed, and from a standing jump (m) */
  reach: 2.5,
  drift: 1.3,
  /** the share of the flip in which that speed comes, and in which it goes again */
  swell: 0.4,
  /** the pull of the ground while the body is going over: a longer arc through the air */
  float: 0.8,
  /** the limbs open over the first share, and are given back from here to the end */
  open: 0.2,
  close: 0.72,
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

/** How far round the body is (0..1): a smooth gathering, an even turn, a smooth settling. Its speed is 0 at both ends. */
export function flipSpin(u: number): number {
  const t = clamp01(u)
  const { gather: a, settle: b } = FLIP
  const top = 1 / (1 - (a + b) / 2)
  if (t < a) return top * a * under(t / a)
  if (t <= 1 - b) return top * (a / 2 + (t - a))
  return 1 - top * b * under((1 - t) / b)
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

/** How much of the limbs the flip has (0..1). */
export function flipHold(u: number): number {
  return smooth(u / FLIP.open) * (1 - smooth((u - FLIP.close) / (1 - FLIP.close)))
}

// ---- the open body ----

/** The parts a pose sets, each as the way it points from its joint (left +X, up +Y, ahead +Z, in the turning body). */
export const FLIP_LIMBS = ['upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r'] as const
/** where each of them ends */
export const FLIP_ENDS = ['lowerarm_l', 'hand_l', 'lowerarm_r', 'hand_r', 'calf_l', 'foot_l', 'calf_r', 'foot_r'] as const

type Vec = readonly [number, number, number]
interface Key {
  at: number
  limbs: readonly Vec[]
  /** the back bent forward (below 0 = arched), and over to the left (radians, over the whole spine) */
  bend: number
  lean: number
}

const FRONT: readonly Key[] = [
  // thrown up and out, one leg already kicking behind
  { at: 0.12, bend: 0.1, lean: 0, limbs: [[0.62, 0.7, 0.3], [0.5, 0.85, 0.25], [-0.62, 0.7, 0.3], [-0.5, 0.85, 0.25], [0.16, -0.85, 0.5], [0.12, -0.98, -0.1], [-0.2, -0.9, -0.4], [-0.16, -0.75, -0.65]] },
  // over the top in a split as wide as the legs go, arms out like wings
  { at: 0.46, bend: 0.42, lean: 0, limbs: [[0.96, 0.12, 0.25], [0.93, 0.3, 0.2], [-0.96, 0.12, 0.25], [-0.93, 0.3, 0.2], [0.24, -0.3, 0.92], [0.2, -0.42, 0.88], [-0.26, -0.72, -0.64], [-0.2, -0.55, -0.81]] },
  // the legs come together under a long body
  { at: 0.8, bend: 0.08, lean: 0, limbs: [[0.9, 0.05, 0.42], [0.82, 0.3, 0.48], [-0.9, 0.05, 0.42], [-0.82, 0.3, 0.48], [0.17, -0.9, 0.42], [0.12, -0.98, -0.12], [-0.18, -0.96, 0.18], [-0.13, -0.94, -0.3]] },
]
const BACK: readonly Key[] = [
  // the arms lead up and behind, the chest opens
  { at: 0.12, bend: -0.22, lean: 0, limbs: [[0.5, 0.82, 0.05], [0.42, 0.88, -0.2], [-0.5, 0.82, 0.05], [-0.42, 0.88, -0.2], [0.16, -0.95, 0.2], [0.12, -0.97, -0.2], [-0.18, -0.92, 0.35], [-0.12, -0.99, 0]] },
  // a long arch, one leg whipping over ahead of the other
  { at: 0.46, bend: -0.55, lean: 0, limbs: [[0.82, 0.42, -0.38], [0.74, 0.5, -0.45], [-0.82, 0.42, -0.38], [-0.74, 0.5, -0.45], [0.26, -0.42, 0.87], [0.22, -0.6, 0.77], [-0.24, -0.9, -0.36], [-0.18, -0.8, -0.57]] },
  { at: 0.8, bend: 0.05, lean: 0, limbs: [[0.92, 0.1, 0.3], [0.85, 0.28, 0.42], [-0.92, 0.1, 0.3], [-0.85, 0.28, 0.42], [0.18, -0.85, 0.5], [0.13, -0.99, 0], [-0.18, -0.93, 0.32], [-0.13, -0.97, -0.2]] },
]
// an aerial cartwheel over the left
const LEFT: readonly Key[] = [
  // reaching the way it goes, the far leg already swinging
  { at: 0.12, bend: 0.05, lean: 0.24, limbs: [[0.85, 0.5, 0.15], [0.84, 0.52, 0.12], [-0.4, 0.9, 0.12], [-0.12, 0.98, 0.1], [0.32, -0.94, 0.12], [0.22, -0.97, -0.08], [-0.55, -0.83, 0.02], [-0.55, -0.83, -0.08]] },
  // the widest straddle, a wheel with four spokes
  { at: 0.46, bend: 0.04, lean: 0.05, limbs: [[0.86, 0.5, 0.06], [0.84, 0.54, 0.04], [-0.86, 0.5, 0.06], [-0.84, 0.54, 0.04], [0.84, -0.53, 0.1], [0.83, -0.55, 0.02], [-0.84, -0.53, 0.1], [-0.83, -0.55, 0.02]] },
  { at: 0.8, bend: 0.06, lean: -0.08, limbs: [[0.96, 0.12, 0.25], [0.9, 0.36, 0.24], [-0.96, 0.12, 0.25], [-0.9, 0.36, 0.24], [0.34, -0.92, 0.2], [0.26, -0.95, -0.14], [-0.38, -0.9, 0.2], [-0.28, -0.95, -0.14]] },
]
const KEYS: Record<'front' | 'back' | 'left', readonly Key[]> = { front: FRONT, back: BACK, left: LEFT }

export interface FlipPose {
  /** a unit vector for each of FLIP_LIMBS, x y z after one another */
  limbs: Float64Array
  bend: number
  lean: number
}

export function makeFlipPose(): FlipPose {
  return { limbs: new Float64Array(FLIP_LIMBS.length * 3), bend: 0, lean: 0 }
}

/** The open body `u` into a flip (written into `out`): from one shape into the next without a stop between them. */
export function flipPose(dir: FlipDir, u: number, out: FlipPose): FlipPose {
  const mirror = dir === 'right'
  const keys = KEYS[mirror ? 'left' : (dir as 'front' | 'back' | 'left')]
  // (a smooth weight for each shape: they overlap, and always add up to one)
  const a = 1 - smooth((u - keys[0].at) / (keys[1].at - keys[0].at))
  const c = smooth((u - keys[1].at) / (keys[2].at - keys[1].at))
  const w = [a, 1 - a - c, c]
  out.bend = out.lean = 0
  for (let k = 0; k < 3; k++) {
    out.bend += keys[k].bend * w[k]
    out.lean += keys[k].lean * w[k] * (mirror ? -1 : 1)
  }
  for (let i = 0; i < FLIP_LIMBS.length; i++) {
    // the right-hand side of a mirrored pose is the left of the drawn one
    const from = mirror ? (i + (i % 4 < 2 ? 2 : -2)) : i
    let x = 0
    let y = 0
    let z = 0
    for (let k = 0; k < 3; k++) {
      const v = keys[k].limbs[from]
      x += v[0] * w[k]
      y += v[1] * w[k]
      z += v[2] * w[k]
    }
    const l = Math.hypot(x, y, z) || 1
    out.limbs[i * 3] = (mirror ? -x : x) / l
    out.limbs[i * 3 + 1] = y / l
    out.limbs[i * 3 + 2] = z / l
  }
  return out
}
