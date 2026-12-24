// The fight behind the loading bar as plain numbers: who stands or flies where, in which pose, and what each element is
// doing at any moment. Pure (no DOM, no WebGL): the renderer only draws what `fightAt(time)` says, so any moment can be
// asked for directly and the loop closes on itself.
//
// World: x to the right, y up, z towards the camera. The rampart's walkway is y = 0; its breach is round x = 0.

export type V3 = [number, number, number]
export type Warrior = 'flame' | 'tide' | 'stone' | 'gale'

/** Length of the fight before it begins again (s), and when things happen in it. */
export const FIGHT = {
  loop: 9,
  /** where the first frame opens: the leap is already under way, so the clash comes within a second */
  open: 1.15,
  cast: 1.55,
  clash: 2.05,
  erupt: 2.6,
  burst: 4.3,
  fade: 4.75,
  gale: 5.1,
  galeEnd: 7.7,
  bolt: 6.5,
  sink: 8,
} as const

export const WARRIORS: readonly Warrior[] = ['flame', 'tide', 'stone', 'gale']

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a))
  return k * k * (3 - 2 * k)
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const mix3 = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]
/** 0 before a, 1 from b to c, 0 again after d. */
const plateau = (a: number, b: number, c: number, d: number, v: number) => smooth(a, b, v) * (1 - smooth(c, d, v))

/** A body's shape in its own space: x ahead, y up, z to its side. The joints between are worked out from these. */
export interface Pose {
  pelvis: V3
  chest: V3
  head: V3
  hands: [V3, V3]
  feet: [V3, V3]
}

const POSES = {
  ready: { pelvis: [0, 0.88, 0], chest: [0.05, 1.3, 0], head: [0.13, 1.6, 0], hands: [[0.52, 1.24, 0.14], [0.26, 1.02, -0.2]], feet: [[0.36, 0.08, 0.13], [-0.36, 0.08, -0.13]] },
  crouch: { pelvis: [-0.1, 0.6, 0], chest: [0.12, 0.98, 0], head: [0.27, 1.24, 0], hands: [[-0.34, 0.66, 0.3], [-0.3, 0.74, -0.3]], feet: [[0.3, 0.08, 0.13], [-0.36, 0.08, -0.13]] },
  leap: { pelvis: [0, 1, 0], chest: [0.17, 1.4, 0], head: [0.31, 1.67, 0], hands: [[0.4, 1.72, 0.26], [-0.46, 1.5, -0.22]], feet: [[0.36, 0.52, 0.1], [-0.68, 0.4, -0.12]] },
  strike: { pelvis: [0, 1, 0], chest: [0.2, 1.38, 0], head: [0.36, 1.64, 0], hands: [[0.84, 1.5, 0.06], [-0.4, 1.36, -0.34]], feet: [[0.28, 0.42, 0.12], [-0.8, 0.52, -0.1]] },
  press: { pelvis: [0, 1, 0], chest: [0.15, 1.4, 0], head: [0.28, 1.67, 0], hands: [[0.78, 1.53, 0.1], [0.72, 1.38, -0.12]], feet: [[0.2, 0.32, 0.12], [-0.7, 0.36, -0.12]] },
  blown: { pelvis: [0, 1, 0], chest: [-0.15, 1.4, 0], head: [-0.2, 1.7, 0], hands: [[0.44, 1.72, 0.34], [0.36, 1.3, -0.4]], feet: [[0.5, 0.56, 0.12], [0.3, 0.34, -0.12]] },
  land: { pelvis: [-0.06, 0.5, 0], chest: [0.2, 0.84, 0], head: [0.38, 1.08, 0], hands: [[0.44, 0.12, 0.2], [-0.5, 0.94, -0.34]], feet: [[0.34, 0.08, 0.16], [-0.46, 0.1, -0.13]] },
  root: { pelvis: [-0.02, 0.7, 0], chest: [0.03, 1.13, 0], head: [0.1, 1.42, 0], hands: [[0.36, 0.72, 0.36], [0.26, 0.68, -0.38]], feet: [[0.46, 0.08, 0.2], [-0.46, 0.08, -0.2]] },
  raise: { pelvis: [-0.04, 0.76, 0], chest: [-0.02, 1.2, 0], head: [0.03, 1.5, 0], hands: [[0.42, 1.78, 0.36], [0.3, 1.7, -0.4]], feet: [[0.46, 0.08, 0.2], [-0.46, 0.08, -0.2]] },
  wind: { pelvis: [-0.05, 0.84, 0], chest: [-0.08, 1.26, 0], head: [0, 1.56, 0], hands: [[-0.3, 1.62, 0.34], [-0.52, 1.2, -0.2]], feet: [[0.34, 0.08, 0.14], [-0.4, 0.08, -0.14]] },
  sweep: { pelvis: [0.04, 0.8, 0], chest: [0.16, 1.2, 0], head: [0.29, 1.48, 0], hands: [[0.74, 1.46, 0.2], [0.42, 1.02, -0.36]], feet: [[0.46, 0.08, 0.14], [-0.44, 0.08, -0.14]] },
} satisfies Record<string, Pose>
type PoseId = keyof typeof POSES

interface Key {
  t: number
  at: V3
  /** lean back (+) or into the move (-), radians */
  roll?: number
  pose: PoseId
}

/** Each warrior's part, the last key flowing on into the first. */
const PARTS: Record<Warrior, { side: 1 | -1; yaw: number; keys: Key[] }> = {
  flame: {
    side: 1,
    yaw: -0.42,
    keys: [
      { t: 0, at: [-3.5, 0, -0.1], pose: 'ready' },
      { t: 0.6, at: [-3.45, 0, -0.1], pose: 'crouch' },
      { t: 1.35, at: [-2.6, 1.75, 0], roll: -0.12, pose: 'leap' },
      { t: 1.95, at: [-2.1, 2.2, 0.1], roll: -0.16, pose: 'strike' },
      { t: 4.2, at: [-1.86, 2.34, 0.1], roll: -0.1, pose: 'press' },
      { t: 4.62, at: [-2.6, 2.5, 0], roll: 0.3, pose: 'blown' },
      { t: 5.45, at: [-3.75, 0, -0.1], roll: 0, pose: 'land' },
      { t: 6.5, at: [-3.55, 0, -0.1], pose: 'ready' },
    ],
  },
  tide: {
    side: -1,
    yaw: -0.36,
    keys: [
      { t: 0, at: [3.35, 0, -0.2], pose: 'ready' },
      { t: 0.7, at: [3.35, 0, -0.2], pose: 'crouch' },
      { t: 1.45, at: [2.6, 2.1, -0.1], roll: -0.08, pose: 'leap' },
      { t: 2, at: [2.16, 2.66, 0], roll: -0.04, pose: 'press' },
      { t: 4.2, at: [1.95, 2.74, 0], roll: -0.1, pose: 'strike' },
      { t: 4.66, at: [2.7, 2.9, -0.1], roll: 0.34, pose: 'blown' },
      { t: 5.6, at: [3.65, 0, -0.2], roll: 0, pose: 'land' },
      { t: 6.7, at: [3.4, 0, -0.2], pose: 'ready' },
    ],
  },
  stone: {
    side: 1,
    yaw: -0.7,
    keys: [
      { t: 0, at: [-4.5, 0, 1.2], pose: 'ready' },
      { t: 1.9, at: [-4.5, 0, 1.2], pose: 'root' },
      { t: 2.6, at: [-4.45, 0, 1.2], pose: 'root' },
      { t: 3.2, at: [-4.45, 0, 1.2], pose: 'raise' },
      { t: 6.4, at: [-4.45, 0, 1.2], pose: 'raise' },
      { t: 8, at: [-4.5, 0, 1.2], pose: 'root' },
    ],
  },
  gale: {
    side: -1,
    yaw: -0.62,
    keys: [
      { t: 0, at: [4.75, 0, 1], pose: 'ready' },
      { t: 4.1, at: [4.75, 0, 1], pose: 'wind' },
      { t: 4.9, at: [4.8, 0, 1], pose: 'wind' },
      { t: 5.4, at: [4.65, 0, 1], pose: 'sweep' },
      { t: 7.4, at: [4.65, 0, 1], pose: 'sweep' },
      { t: 8.4, at: [4.75, 0, 1], pose: 'ready' },
    ],
  },
}

const wrap = (t: number) => ((t % FIGHT.loop) + FIGHT.loop) % FIGHT.loop

function between(keys: Key[], time: number): [Key, Key, number] {
  const t = wrap(time)
  let i = keys.length - 1
  while (i > 0 && keys[i].t > t) i--
  const a = keys[i]
  const b = keys[(i + 1) % keys.length]
  const end = b.t > a.t ? b.t : b.t + FIGHT.loop
  return [a, b, smooth(a.t, end, t)]
}

/** Where a warrior's feet would stand. `spread` below 1 draws the fight together for an upright screen. */
export function placeOf(who: Warrior, time: number, spread = 1): V3 {
  const [a, b, k] = between(PARTS[who].keys, time)
  const p = mix3(a.at, b.at, k)
  // (nobody hangs quite still in the air)
  const air = smooth(0.2, 1.4, p[1])
  p[1] += air * 0.07 * Math.sin(time * 2.1 + (who === 'tide' ? 1.7 : 0))
  p[0] *= spread
  return p
}

export function poseOf(who: Warrior, time: number): Pose {
  const [ka, kb, k] = between(PARTS[who].keys, time)
  const a: Pose = POSES[ka.pose] as Pose
  const b: Pose = POSES[kb.pose] as Pose
  const out: Pose = {
    pelvis: mix3(a.pelvis, b.pelvis, k),
    chest: mix3(a.chest, b.chest, k),
    head: mix3(a.head, b.head, k),
    hands: [mix3(a.hands[0], b.hands[0], k), mix3(a.hands[1], b.hands[1], k)],
    feet: [mix3(a.feet[0], b.feet[0], k), mix3(a.feet[1], b.feet[1], k)],
  }
  const breath = Math.sin(time * 1.9 + who.length) * 0.012
  out.chest[1] += breath
  out.head[1] += breath * 1.3
  return out
}

const LIMB = { upperArm: 0.3, foreArm: 0.29, thigh: 0.45, shin: 0.45 }

/** The middle joint of a two-bone limb from `a` to `b`, folded towards `hint`; `b` is pulled in when out of reach. */
export function twoBone(a: V3, b: V3, l1: number, l2: number, hint: V3): { mid: V3; end: V3 } {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const len = Math.hypot(...d) || 1e-4
  const reach = clamp(len, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.995)
  const u: V3 = [d[0] / len, d[1] / len, d[2] / len]
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach)
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const dot = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2]
  const h: V3 = [hint[0] - u[0] * dot, hint[1] - u[1] * dot, hint[2] - u[2] * dot]
  const hl = Math.hypot(...h) || 1
  return {
    mid: [a[0] + u[0] * along + (h[0] / hl) * out, a[1] + u[1] * along + (h[1] / hl) * out, a[2] + u[2] * along + (h[2] / hl) * out],
    end: [a[0] + u[0] * reach, a[1] + u[1] * reach, a[2] + u[2] * reach],
  }
}

const shoulderOf = (chest: V3, z: number): V3 => [chest[0] + 0.02, chest[1] + 0.09, 0.19 * z]
const along = (p: V3, d: V3, n: number): V3 => [p[0] + d[0] * n, p[1] + d[1] * n, p[2] + d[2] * n]
const unit = (d: V3): V3 => {
  const l = Math.hypot(...d) || 1
  return [d[0] / l, d[1] / l, d[2] / l]
}
/** From one direction to another at an even pace. */
const swing = (a: V3, b: V3, k: number): V3 => {
  const w = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -0.9999, 1))
  if (w < 0.01) return b
  const [p, q] = [Math.sin((1 - k) * w), Math.sin(k * w)]
  return unit([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q])
}
const arms = new Map<string, { upper: V3; fore: V3 }>()

/** Which way a pose's arm points, above and below the elbow. Between two poses these are blended, not the hand's
 *  place: a hand that passes its own shoulder would make the elbow snap over. */
function armOf(id: PoseId, s: 0 | 1): { upper: V3; fore: V3 } {
  const key = id + s
  let a = arms.get(key)
  if (!a) {
    const pose: Pose = POSES[id] as Pose
    const z = s === 0 ? 1 : -1
    const from = shoulderOf(pose.chest, z)
    const { mid, end } = twoBone(from, pose.hands[s], LIMB.upperArm, LIMB.foreArm, [-0.5, -1, 0.35 * z])
    a = { upper: unit([mid[0] - from[0], mid[1] - from[1], mid[2] - from[2]]), fore: unit([end[0] - mid[0], end[1] - mid[1], end[2] - mid[2]]) }
    arms.set(key, a)
  }
  return a
}

/** The body's parts, each a tube or a sheet drawn along a curve of three points. The order is the shader's. */
export const PART = {
  torso: 0, skirt: 1, legA: 2, legB: 3, bootA: 4, bootB: 5, armA: 6, armB: 7, handA: 8, handB: 9, mantle: 10, hood: 11, face: 12, cloak: 13, sashA: 14, sashB: 15,
} as const
export const PARTS_N = 16
export const TALL = 1.14

export interface Figure {
  /** three points a part, xyz and unused w, in the world */
  points: Float32Array
  /** the direction of the body's own side axis, in the world */
  side: V3
  /** between the hands, in the world: where the element leaves from */
  hands: V3
}

/** One warrior's body in the world at a moment. */
export function figureAt(who: Warrior, time: number, spread = 1, into = new Float32Array(PARTS_N * 12)): Figure {
  const part = PARTS[who]
  const pose = poseOf(who, time)
  const [ka, kb, k] = between(part.keys, time)
  const roll = mix(ka.roll ?? 0, kb.roll ?? 0, k)
  const at = placeOf(who, time, spread)
  const before = placeOf(who, time - 0.2, spread)
  const yaw = part.side > 0 ? part.yaw : Math.PI - part.yaw
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cr = Math.cos(roll)
  const sr = Math.sin(roll)
  const world = (p: V3): V3 => {
    // lean about the hips, turn, then stand in the world
    const x0 = p[0]
    const y0 = p[1] - 0.95
    const x = (x0 * cr - y0 * sr) * TALL
    const y = (x0 * sr + y0 * cr + 0.95) * TALL
    const z = p[2] * TALL
    return [at[0] + x * cy + z * sy, at[1] + y, at[2] - x * sy + z * cy]
  }
  // cloth is left behind by the body's own speed, and the storm blows from right to left
  const lag: V3 = [clamp((before[0] - at[0]) * 0.9, -0.7, 0.7), clamp((before[1] - at[1]) * 0.8, -0.35, 0.75), 0]
  const gust = 0.16 + 0.07 * Math.sin(time * 1.3 + part.keys.length) + 0.22 * plateau(5, 5.6, 7, 8, wrap(time))
  const trail = (p: V3, much: number): V3 => {
    const w = world(p)
    return [w[0] + (lag[0] - gust) * much, w[1] + lag[1] * much + gust * 0.25 * much, w[2] + lag[2] * much]
  }
  const set = (id: number, a: V3, b: V3, c: V3) => {
    const o = id * 12
    into.set(a, o)
    into.set(b, o + 4)
    into.set(c, o + 8)
  }
  const { pelvis: P, chest: C, head: H, hands, feet } = pose
  const hipMid: V3 = [P[0], P[1] - 0.03, 0]
  const neck: V3 = [mix(C[0], H[0], 0.55), mix(C[1], H[1], 0.5), 0]
  set(PART.torso, world([P[0], P[1] - 0.08, 0]), world([mix(P[0], C[0], 0.45) - 0.03, mix(P[1], C[1], 0.5), 0]), world([neck[0], neck[1] + 0.02, 0]))

  const ankles: V3[] = []
  for (const s of [0, 1] as const) {
    const z = s === 0 ? 1 : -1
    const hip: V3 = [P[0], P[1] - 0.05, 0.1 * z]
    const leg = twoBone(hip, feet[s], LIMB.thigh, LIMB.shin, [1, 0.25, 0.12 * z])
    ankles.push(leg.end)
    set(s === 0 ? PART.legA : PART.legB, world(hip), world(leg.mid), world(leg.end))
    // a foot off the ground points its toes
    const drop = feet[s][1] > 0.2 ? -0.13 : -0.03
    const e = leg.end
    set(s === 0 ? PART.bootA : PART.bootB, world([e[0] - 0.07, e[1] + 0.03, e[2]]), world([e[0] + 0.05, e[1] + 0.03 + drop * 0.3, e[2]]), world([e[0] + 0.2, e[1] + drop, e[2] + 0.02 * z]))
    const shoulder = shoulderOf(C, z)
    const [from, to] = [armOf(ka.pose, s), armOf(kb.pose, s)]
    const upper = swing(from.upper, to.upper, k)
    const f = swing(from.fore, to.fore, k)
    const elbow = along(shoulder, upper, LIMB.upperArm)
    const arm = { mid: elbow, end: along(elbow, f, LIMB.foreArm) }
    set(s === 0 ? PART.armA : PART.armB, world(shoulder), world(arm.mid), world(arm.end))
    const reach = (n: number) => along(arm.end, f, n)
    set(s === 0 ? PART.handA : PART.handB, world(reach(-0.03)), world(reach(0.05)), world(reach(0.13)))
  }
  const under: V3 = [mix(P[0], (ankles[0][0] + ankles[1][0]) / 2, 0.75), Math.min(P[1] - 0.62, (ankles[0][1] + ankles[1][1]) / 2 + 0.2), 0]
  set(PART.skirt, world([hipMid[0], P[1] + 0.1, 0]), trail([mix(P[0], under[0], 0.4), P[1] - 0.24, 0], 0.3), trail(under, 0.95))
  set(PART.mantle, world([neck[0], neck[1] + 0.05, 0]), world([C[0], C[1] + 0.12, 0]), trail([C[0] - 0.03, C[1] - 0.13, 0], 0.12))
  // the hood looks where the head looks: along the neck's lean, a little down
  const nod = clamp((H[0] - C[0]) * 0.5, -0.16, 0.2)
  set(PART.hood, world([H[0] - 0.24, H[1] - 0.02 + nod * 0.4, 0]), world([H[0] - 0.02, H[1] + 0.07, 0]), world([H[0] + 0.17, H[1] - 0.02 - nod * 0.4, 0]))
  set(PART.face, world([H[0] + 0.01, H[1] + 0.1, 0]), world([H[0] + 0.03, H[1] - 0.01, 0]), world([H[0] + 0.02, H[1] - 0.14, 0]))
  set(PART.cloak, world([C[0] - 0.08, C[1] + 0.16, 0]), trail([C[0] - 0.3, C[1] - 0.35, 0], 0.55), trail([P[0] - 0.55, P[1] - 0.42, 0], 1.5))
  set(PART.sashA, world([P[0] + 0.05, P[1] + 0.05, 0.15]), trail([P[0] + 0.02, P[1] - 0.3, 0.26], 0.4), trail([P[0] - 0.22, P[1] - 0.55, 0.3], 1.2))
  set(PART.sashB, world([P[0] - 0.02, P[1] + 0.05, 0.15]), trail([P[0] - 0.12, P[1] - 0.22, 0.28], 0.5), trail([P[0] - 0.42, P[1] - 0.4, 0.33], 1.3))

  const h0 = into.subarray(PART.handA * 12 + 8, PART.handA * 12 + 11)
  const h1 = into.subarray(PART.handB * 12 + 8, PART.handB * 12 + 11)
  // the hand further ahead throws it
  const lead = hands[0][0] >= hands[1][0] ? 0.85 : 0.15
  return { points: into, side: [sy, 0, cy], hands: [mix(h1[0], h0[0], lead), mix(h1[1], h0[1], lead), mix(h1[2], h0[2], lead)] }
}

export interface Fight {
  /** seconds into the loop */
  t: number
  /** how far each stream has reached (0..1) and how strong it is */
  flame: { head: number; power: number }
  tide: { head: number; power: number }
  /** the light where the two meet */
  hit: number
  /** seconds since the last shock went out, and how hard it was (0 = none about) */
  shockAge: number
  shock: number
  /** how far Stone's monoliths stand (0..1) */
  erupt: number
  /** seconds since the big burst, for what it threw up */
  burstAge: number
  /** Gale's spiral: how far it has crossed (0..1.4: past 1 its tail follows) and how strong */
  gale: { cross: number; power: number }
  /** lightning in the sky */
  bolt: number
  /** camera shake (0..1) */
  shake: number
}

export function fightAt(time: number): Fight {
  const t = wrap(time)
  const F = FIGHT
  const hold = plateau(F.cast, F.clash, F.burst + 0.05, F.fade + 0.25, t)
  const ring = (at: number) => (t >= at && t < at + 1.4 ? t - at : -1)
  const last = ring(F.burst) >= 0 ? F.burst : ring(F.clash) >= 0 ? F.clash : -1
  const kick = (at: number, k: number, fall: number) => (t >= at ? k * Math.exp(-(t - at) * fall) : 0)
  const bolt = (at: number) => (t >= at && t < at + 0.7 ? Math.exp(-(t - at) * 5) * (0.72 + 0.28 * Math.cos((t - at) * 30)) : 0)
  return {
    t,
    flame: { head: smooth(F.cast, F.clash, t), power: hold },
    tide: { head: smooth(F.cast + 0.08, F.clash, t), power: hold },
    hit: t < F.clash - 0.05 ? 0 : (0.55 + 0.1 * Math.sin(t * 9)) * (1 - smooth(F.burst, F.fade, t)) + kick(F.clash, 0.8, 5) + kick(F.burst, 1.35, 3.4),
    shockAge: last < 0 ? 9 : t - last,
    shock: last < 0 ? 0 : last === F.burst ? 1 : 0.6,
    erupt: smooth(F.erupt, F.erupt + 0.9, t) * (1 - smooth(F.sink, F.loop, t)),
    burstAge: wrap(t - F.burst),
    gale: { cross: ((t - F.gale) / (F.galeEnd - F.gale)) * 1.4, power: plateau(F.gale, F.gale + 0.3, F.galeEnd - 0.7, F.galeEnd, t) },
    bolt: bolt(F.bolt) + bolt(F.burst + 0.1) * 0.55,
    shake: Math.min(1, kick(F.clash, 0.55, 4.5) + kick(F.burst, 1, 3) + kick(F.erupt + 0.15, 0.4, 3) + 0.1 * hold),
  }
}
