// The two fighters of a cinematic: where they are and in which pose at any moment, as joints the shader can draw. Pure.
//
// The picture is a side view: x to the right, y up, the walkway is y = 0, a fighter is about 0.62 tall. The hero stands
// on the left and faces right. Poses are written for a body one unit tall that faces right.
import type { FactionId } from '../../core/index.ts'
import { CINEMATIC_SCENES, type CinematicScene } from './cinematicScenes.ts'

export type V2 = readonly [number, number]

/** Hands are given from the shoulder, feet from the spot stood on; elbows and knees follow. */
interface Pose {
  hip: V2
  /** how far the back leans forward (rad) */
  lean: number
  handA: V2
  handB: V2
  footA: V2
  footB: V2
}

const pose = (hip: V2, lean: number, handA: V2, handB: V2, footA: V2, footB: V2): Pose => ({ hip, lean, handA, handB, footA, footB })

const POSES = {
  stance: pose([0, 0.45], 0.12, [0.27, -0.06], [0.14, -0.15], [0.17, 0], [-0.19, 0]),
  windup: pose([-0.09, 0.4], -0.14, [-0.2, 0.02], [-0.24, -0.12], [0.2, 0], [-0.22, 0]),
  push: pose([0.12, 0.38], 0.38, [0.33, 0.03], [0.31, -0.06], [0.33, 0], [-0.27, 0]),
  ward: pose([-0.08, 0.39], 0.02, [0.24, 0.14], [0.26, -0.08], [0.2, 0], [-0.24, 0]),
  draw: pose([-0.05, 0.36], -0.08, [-0.02, -0.3], [-0.24, -0.16], [0.24, 0], [-0.25, 0]),
  lift: pose([0, 0.47], -0.12, [0.1, 0.31], [-0.1, 0.31], [0.14, 0], [-0.18, 0]),
  tuck: pose([0, 0.5], 0.3, [-0.12, 0.29], [-0.24, 0.2], [0.14, 0.2], [-0.2, 0.14]),
  dive: pose([0.02, 0.5], 0.5, [0.31, -0.08], [0.24, -0.2], [0.05, 0.1], [-0.34, 0.24]),
  knee: pose([0, 0.44], -0.06, [0.18, 0.2], [-0.16, 0.22], [0.2, 0.26], [-0.08, 0]),
  slam: pose([0.06, 0.3], 0.5, [0.24, -0.23], [0.12, -0.29], [0.28, 0], [-0.24, 0]),
  sweep: pose([0.05, 0.42], 0.2, [0.28, 0.19], [-0.3, 0.1], [0.27, 0], [-0.24, 0]),
  struck: pose([-0.14, 0.4], -0.55, [0.2, 0.2], [-0.08, 0.27], [0.22, 0.03], [-0.24, 0]),
  brace: pose([-0.1, 0.33], 0.42, [0.2, -0.1], [0.1, -0.2], [0.18, 0], [-0.3, 0]),
} satisfies Record<string, Pose>

/** A moment to be reached: when (s), in which pose, how far forward and how high off the walkway. */
type Key = readonly [at: number, pose: keyof typeof POSES, forward: number, up: number]

function keysOf({ faction, beats: b }: CinematicScene): { hero: Key[]; foe: Key[] } {
  const foe: Key[] = [
    [0, 'stance', 0, 0],
    [b.foeLoose - 0.4, 'windup', -0.03, 0],
    [b.foeLoose, 'push', 0.05, 0],
    [b.foeHit, 'push', 0.05, 0],
    [b.gather + 0.3, 'stance', 0, 0],
    [b.loose, 'ward', 0, 0],
    [b.hit - 0.06, 'ward', 0, 0],
    [b.hit + 0.2, 'struck', -0.13, 0.07],
    [b.hit + 0.75, 'brace', -0.2, 0],
    [b.rest, 'brace', -0.18, 0],
  ]
  const start: Key[] = [
    [0, 'stance', 0, 0],
    [b.foeLoose, 'stance', 0, 0],
    [b.foeHit - 0.2, 'ward', 0, 0],
    [b.foeHit + 0.25, 'ward', -0.05, 0],
  ]
  const answer: Record<FactionId, Key[]> = {
    // a leap over the breach, and the arc brought down with both hands
    flame: [
      [b.gather + 0.3, 'draw', -0.05, 0],
      [b.loose - 0.45, 'tuck', 0.04, 0.3],
      [b.loose - 0.1, 'tuck', 0.12, 0.38],
      [b.loose + 0.16, 'dive', 0.18, 0.37],
      [b.hit + 0.3, 'slam', 0.16, 0],
      [b.hit + 1, 'push', 0.12, 0],
    ],
    // the water is drawn up, held overhead, and let fall
    tide: [
      [b.gather + 0.35, 'draw', -0.04, 0],
      [b.loose - 0.2, 'lift', -0.02, 0.02],
      [b.loose + 0.35, 'lift', 0, 0.03],
      [b.hit - 0.35, 'push', 0.06, 0],
      [b.hit + 0.9, 'push', 0.06, 0],
    ],
    // one stomp and both fists to the ground
    stone: [
      [b.gather + 0.4, 'knee', 0, 0],
      [b.loose - 0.25, 'knee', 0.02, 0.03],
      [b.loose, 'slam', 0.05, 0],
      [b.hit, 'slam', 0.05, 0],
      [b.hit + 0.8, 'lift', 0.03, 0],
    ],
    // a turning sweep, off the ground on its own wind
    gale: [
      [b.gather + 0.35, 'sweep', -0.03, 0.05],
      [b.loose - 0.3, 'windup', 0, 0.2],
      [b.loose + 0.1, 'push', 0.06, 0.24],
      [b.hit + 0.3, 'push', 0.08, 0.2],
      [b.hit + 1.2, 'sweep', 0.02, 0.05],
    ],
  }
  return { hero: [...start, ...answer[faction], [b.rest, 'stance', 0, 0]], foe }
}

const KEYS = Object.fromEntries(Object.values(CINEMATIC_SCENES).map((s) => [s.faction, keysOf(s)])) as Record<FactionId, ReturnType<typeof keysOf>>

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const mix2 = (a: V2, b: V2, k: number): V2 => [mix(a[0], b[0], k), mix(a[1], b[1], k)]

/** A hand on its way: it swings round the shoulder, the short way, and never goes through it. */
function swing(a: V2, b: V2, k: number): V2 {
  const from = Math.atan2(a[0], -a[1])
  const by = Math.atan2(b[0], -b[1]) - from
  const angle = from + Math.atan2(Math.sin(by), Math.cos(by)) * k
  const reach = mix(Math.hypot(...a), Math.hypot(...b), k)
  return [Math.sin(angle) * reach, -Math.cos(angle) * reach]
}

function poseAt(keys: readonly Key[], loop: number, time: number): { pose: Pose; forward: number; up: number } {
  const t = ((time % loop) + loop) % loop
  let i = keys.length - 1
  while (i > 0 && keys[i][0] > t) i--
  const from = keys[i]
  const last = i === keys.length - 1
  const to = last ? keys[0] : keys[i + 1]
  const line = (t - from[0]) / ((last ? loop : to[0]) - from[0])
  const k = line * line * (3 - 2 * line)
  const a = POSES[from[1]]
  const b = POSES[to[1]]
  return {
    pose: {
      hip: mix2(a.hip, b.hip, k),
      lean: mix(a.lean, b.lean, k),
      handA: swing(a.handA, b.handA, k),
      handB: swing(a.handB, b.handB, k),
      footA: mix2(a.footA, b.footA, k),
      footB: mix2(a.footB, b.footB, k),
    },
    forward: mix(from[2], to[2], k),
    up: mix(from[3], to[3], k),
  }
}

/** The body, for one unit of height. */
export const BODY = { height: 0.62, back: 0.29, head: 0.1, arm: 0.175, leg: 0.255 } as const

/** Where the elbow or knee is between `a` and `b`, both halves `half` long; `side` picks the way it bends. */
function bend(a: V2, b: V2, half: number, side: 1 | -1): { mid: V2; end: V2 } {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const d = Math.hypot(dx, dy) || 1e-6
  const reach = Math.min(d, half * 1.99)
  const [ux, uy] = [dx / d, dy / d]
  const out = Math.sqrt(Math.max(0, half * half - (reach / 2) ** 2)) * side
  return { mid: [a[0] + (ux * reach) / 2 - uy * out, a[1] + (uy * reach) / 2 + ux * out], end: [a[0] + ux * reach, a[1] + uy * reach] }
}

/** The order the shader reads a fighter's points in. */
export const JOINT = { head: 0, neck: 1, hip: 2, elbowA: 3, handA: 4, elbowB: 5, handB: 6, kneeA: 7, footA: 8, kneeB: 9, footB: 10, cloak1: 11, cloak2: 12, cloak3: 13, skirt: 14, facing: 15 } as const
export const JOINTS = 16

/** Half the distance between the two fighters on a picture as wide as this. */
export const spreadFor = (aspect: number): number => 0.5 + 0.24 * Math.max(0, Math.min(1, (aspect - 0.6) / 0.9))

/** Write a fighter's points for `time` into `out` (x, y each). */
export function fighterAt(scene: CinematicScene, who: 'hero' | 'foe', time: number, spread: number, out = new Float32Array(JOINTS * 2)): Float32Array {
  const keys = KEYS[scene.faction][who]
  const { loop } = scene.beats
  const now = poseAt(keys, loop, time)
  const before = poseAt(keys, loop, time - 0.16)
  const side = who === 'hero' ? 1 : -1
  const p = now.pose
  const breath = Math.sin(time * 2.1 + (side > 0 ? 0 : 1.7)) * 0.008
  const hip: V2 = [p.hip[0], p.hip[1] + breath]
  const neck: V2 = [hip[0] + Math.sin(p.lean) * BODY.back, hip[1] + Math.cos(p.lean) * BODY.back]
  const from = (v: V2): V2 => [neck[0] + v[0], neck[1] - 0.03 + v[1]]
  const shoulder: V2 = [neck[0], neck[1] - 0.03]
  const armA = bend(shoulder, from(p.handA), BODY.arm, -1)
  const armB = bend(shoulder, from(p.handB), BODY.arm, -1)
  const legA = bend(hip, p.footA, BODY.leg, 1)
  const legB = bend(hip, p.footB, BODY.leg, 1)
  // the cloth hangs, and is left behind by whatever the body does
  const vx = (now.forward + p.hip[0] - before.forward - before.pose.hip[0]) / 0.16
  const vy = (now.up + p.hip[1] - before.up - before.pose.hip[1]) / 0.16
  const wind = scene.faction === 'gale' ? 0.13 : 0.05
  const hang = (n: number): V2 => {
    const sway = Math.sin(time * 3.1 - n * 1.1 + side) * 0.016 * n
    return [neck[0] - 0.05 - n * (0.035 + wind * 0.55) - vx * 0.05 * n + sway, neck[1] - 0.05 - n * (0.155 - wind * 0.35) - vy * 0.045 * n + sway * 0.4]
  }
  const points: V2[] = [
    [neck[0] + Math.sin(p.lean * 0.5) * BODY.head + 0.012, neck[1] + BODY.head * 0.9],
    neck, hip, armA.mid, armA.end, armB.mid, armB.end, legA.mid, legA.end, legB.mid, legB.end,
    hang(1), hang(2), hang(3),
    [(legA.mid[0] + legB.mid[0]) / 2 - vx * 0.03, Math.min(legA.mid[1], legB.mid[1]) - 0.05 - vy * 0.02],
  ]
  const x = -side * spread + side * now.forward * Math.min(1, spread / 0.6)
  points.forEach(([px, py], i) => {
    out[i * 2] = x + side * px * BODY.height
    // (cloth lies on the walkway, never under it)
    out[i * 2 + 1] = Math.max(0.012, now.up + py * BODY.height)
  })
  out[JOINT.facing * 2] = side
  out[JOINT.facing * 2 + 1] = now.up
  return out
}

/** How a picture of this size looks at the scene: half its height in scene units, and where its middle is. */
export function framing(width: number, height: number): { aspect: number; zoom: number; spread: number; y: number } {
  const aspect = width / Math.max(1, height)
  const spread = spreadFor(aspect)
  // the walkway stays clear of the words: they need more of a low screen, and an upright one has room to spare
  const words = height <= 480 ? 172 : 262
  const low = aspect < 0.8 ? -0.1 : Math.max(-0.27, Math.min(-0.02, (2 * words) / height - 0.98))
  // (a leap takes a head to about 1)
  const zoom = Math.max(1.03 / (0.97 - low), (spread + 0.37) / aspect)
  return { aspect, zoom, spread, y: -low * zoom }
}
