// A flip worked out from its keys (flipKeyframes.ts): where the body is, how far round, and what every joint does at any
// moment. Pure: no DOM, no three.js; the same time always gives the same answer.
//
//   height   on the ground a curve through the crouches; off it a plain throw (GRAVITY), joined without a jolt
//   turn     off the ground the swing the legs gave it is all there is, so it goes round faster the tighter the ball
//   way      off the ground at one even speed
//   joints   a smooth curve through the keys, kept within JOINT_LIMITS, hands and feet a moment behind the hips

import { FLIP_LIMBS, makeFlipPose, type FlipPose } from '../../../game/flip-arc.ts'
import { BACKFLIP_KEYS, FLIP_PHASES, GRAVITY, JOINT_LIMITS, SIDE_LEFT_KEYS, TRAIL, timingOf, type FlipKey, type FlipKind, type FlipPhase, type FlipTiming } from './flipKeyframes.ts'

const RAD = Math.PI / 180
const TAU = Math.PI * 2
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
export const smooth = (x: number): number => {
  const t = clamp01(x)
  return t * t * (3 - 2 * t)
}
/** From `a` to `b` in `T` s, going at `va` at the start and `vb` at the end (units a second). */
function join(a: number, b: number, va: number, vb: number, T: number, t: number): number {
  const x = clamp01(t / T)
  const y = 1 - x
  return y * y * (a * (1 + 2 * x) + va * T * x) + x * x * (b * (1 + 2 * y) - vb * T * y)
}

export interface FootState {
  /** how much of the foot is the ground's: 1 = planted */
  contact: number
  /** the heel off the ground, the ball still on it (radians) */
  heel: number
  /** the foot has left and is on its way to, or on, the place where it lands */
  landing: boolean
}

export interface FlipSample {
  phase: FlipPhase
  /** how far into the phase (0..1) */
  share: number
  /** the body's shape, in the form the game's own flip uses (flip-arc.ts): a way for each of FLIP_LIMBS, the back, the head */
  pose: FlipPose
  /** how far round it is (0..1), and that as the angle it is turned over by (radians) */
  spin: number
  angle: number
  /** the middle of the body over its height in the stand (m, for a leg of LEG) */
  rise: number
  /** how far it has carried (m) */
  travel: number
  /** how much of the body the flip has (0..1): eased in at the start, given back at the end */
  hold: number
  /** left, right */
  feet: readonly [FootState, FootState]
}

export function makeFlipSample(): FlipSample {
  const foot = (): FootState => ({ contact: 1, heel: 0, landing: false })
  return { phase: 'coil', share: 0, pose: makeFlipPose(), spin: 0, angle: 0, rise: 0, travel: 0, hold: 0, feet: [foot(), foot()] }
}

// ---- the curves through the keys ----

/** The numbers of a key in a row. */
const BACK = 0
const HEAD = 3
const ARM = 5
const LEG_AT = 13
const row = (k: FlipKey): number[] => [...k.back, ...k.head, ...k.armL, ...k.armR, ...k.legL, ...k.legR]

interface Track {
  at: number[]
  v: number[][]
  /** how fast each number goes at each key (a second) */
  m: number[][]
}
function makeTrack(keys: readonly FlipKey[], start: Record<FlipPhase, number>, T: FlipTiming): Track {
  const at = keys.map((k) => start[k.phase] + k.at * T[k.phase])
  const v = keys.map(row)
  const m = v.map((r, i) =>
    r.map((x, c) => {
      if (i === 0 || i === v.length - 1) return 0
      const before = (x - v[i - 1][c]) / (at[i] - at[i - 1])
      const after = (v[i + 1][c] - x) / (at[i + 1] - at[i])
      // through a key without a stop, and never past it where the number turns back
      return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
    }),
  )
  return { at, v, m }
}
function read(k: Track, t: number, c: number): number {
  const last = k.at.length - 1
  if (t <= k.at[0]) return k.v[0][c]
  if (t >= k.at[last]) return k.v[last][c]
  let i = 0
  while (t > k.at[i + 1]) i++
  return join(k.v[i][c], k.v[i + 1][c], k.m[i][c], k.m[i + 1][c], k.at[i + 1] - k.at[i], t - k.at[i])
}

// ---- one flip's motion ----

interface Plan {
  T: FlipTiming
  start: Record<FlipPhase, number>
  total: number
  track: Track
  /** the speed it leaves the ground with, and comes down with (m/s, up) */
  up: number
  down: number
  /** the turn done at even steps of the rotation, and how fast it goes at its two ends (turns, turns a second) */
  turn: Float64Array
  rate: [number, number]
}
const STEPS = 128

/** How hard the body is to turn, against standing long: a tight ball is well under half of it. */
export function inertia(hipL: number, kneeL: number, hipR: number, kneeR: number): number {
  return 1 - 0.6 * smooth((hipL + kneeL + hipR + kneeR) / 480)
}

function makePlan(keys: readonly FlipKey[], T: FlipTiming): Plan {
  const start = { coil: 0, launch: T.coil, rotate: T.coil + T.launch, land: T.coil + T.launch + T.rotate }
  const track = makeTrack(keys, start, T)
  const up = (T.on - T.off) / T.rotate + (GRAVITY * T.rotate) / 2
  // the swing stays the same from the last toe to the first, so the turn is all of 1 / inertia
  const ease = (i: number): number => {
    const t = start.rotate + (i / STEPS) * T.rotate
    return 1 / inertia(read(track, t, LEG_AT), read(track, t, LEG_AT + 2), read(track, t, LEG_AT + 5), read(track, t, LEG_AT + 7))
  }
  const turn = new Float64Array(STEPS + 1)
  for (let i = 1; i <= STEPS; i++) turn[i] = turn[i - 1] + ((ease(i - 1) + ease(i)) / 2) * (T.rotate / STEPS)
  // before and after it the feet are down: it gathers over the launch and dies away over the settling (cubes)
  const lead = (ease(0) * T.launch) / 3
  const swing = 1 / (lead + turn[STEPS] + (ease(STEPS) * T.settle) / 3)
  for (let i = 0; i <= STEPS; i++) turn[i] = (lead + turn[i]) * swing
  return { T, start, total: start.land + T.land, track, up, down: up - GRAVITY * T.rotate, turn, rate: [ease(0) * swing, ease(STEPS) * swing] }
}

const BACKFLIP = makePlan(BACKFLIP_KEYS, timingOf('backflip'))
const SIDE = makePlan(SIDE_LEFT_KEYS, timingOf('side-left'))
const planOf = (kind: FlipKind): Plan => (kind === 'backflip' ? BACKFLIP : SIDE)

/** Seconds from the stand to the stand. */
export const flipDuration = (kind: FlipKind): number => planOf(kind).total
/** When a phase begins (s). */
export const phaseStart = (kind: FlipKind, phase: FlipPhase): number => planOf(kind).start[phase]
/** How fast the body comes down onto its feet (m/s). */
export const impactSpeed = (kind: FlipKind): number => -planOf(kind).down

/** When each foot leaves the ground and is down again (s): left, right. */
export function footTimes(kind: FlipKind): readonly [{ off: number; on: number }, { off: number; on: number }] {
  const { T, start } = planOf(kind)
  const foot = (i: 0 | 1): { off: number; on: number } => ({ off: start.rotate + T.leaves[i], on: start.land + T.lands[i] })
  return kind === 'side-right' ? [foot(1), foot(0)] : [foot(0), foot(1)]
}

function riseAt({ T, start, up, down }: Plan, t: number): number {
  if (t < start.launch) return join(0, T.low, 0, 0, T.coil, t)
  if (t < start.rotate) return join(T.low, T.off, 0, up, T.launch, t - start.launch)
  const a = t - start.rotate
  if (a < T.rotate) return T.off + up * a - (GRAVITY * a * a) / 2
  const l = a - T.rotate
  return l < T.absorb ? join(T.on, T.deep, down, 0, T.absorb, l) : join(T.deep, 0, 0, 0, T.land - T.absorb, l - T.absorb)
}

function spinAt({ T, start, turn }: Plan, t: number): number {
  if (t <= start.launch) return 0
  if (t < start.rotate) return turn[0] * ((t - start.launch) / T.launch) ** 3
  if (t < start.land) {
    const x = ((t - start.rotate) / T.rotate) * STEPS
    const i = Math.min(STEPS - 1, Math.floor(x))
    return turn[i] + (turn[i + 1] - turn[i]) * (x - i)
  }
  return 1 - (1 - turn[STEPS]) * (1 - clamp01((t - start.land) / T.settle)) ** 3
}

/** The turn's speed (turns a second) at a moment. */
export function spinRate(kind: FlipKind, t: number): number {
  const p = planOf(kind)
  const h = 1e-3
  return (spinAt(p, t + h) - spinAt(p, t - h)) / (2 * h)
}

function travelAt({ T, start }: Plan, t: number): number {
  const pace = T.reach / (T.launch / 3 + T.rotate + T.absorb / 3)
  if (t <= start.launch) return 0
  if (t < start.rotate) return ((pace * T.launch) / 3) * ((t - start.launch) / T.launch) ** 3
  if (t < start.land) return pace * (T.launch / 3 + t - start.rotate)
  return T.reach - ((pace * T.absorb) / 3) * (1 - clamp01((t - start.land) / T.absorb)) ** 3
}

/** Seconds: the body goes over to the flip, and back; a foot lets go of the ground, and reaches for it; the heel comes up
 *  before the toes leave, and down after they land. */
export const CONTACT = { take: 0.13, give: 0.3, release: 0.12, reach: 0.12, peel: 0.12, lay: 0.09, heelOff: 58 * RAD, heelOn: 24 * RAD } as const

function footAt(foot: FootState, off: number, on: number, t: number): void {
  foot.landing = t > (off + on) / 2
  if (!foot.landing) {
    foot.contact = 1 - smooth((t - off) / CONTACT.release)
    foot.heel = CONTACT.heelOff * clamp01((t - off + CONTACT.peel) / CONTACT.peel) ** 2
  } else {
    foot.contact = smooth((t - on + CONTACT.reach) / CONTACT.reach)
    foot.heel = CONTACT.heelOn * (1 - smooth((t - on) / CONTACT.lay))
  }
}

// ---- the joints ----

type Range = readonly [number, number]
const within = (x: number, [a, b]: Range): number => (x < a ? a : x > b ? b : x)

/** An arm's two ways (left side; x is mirrored for the right with `side` -1), written at `out[i]`: the upper arm, then the
 *  forearm. The forearm is the upper arm folded about its elbow by `elbow`, so it only ever folds the way an elbow does. */
export function armWays(raise: number, wide: number, elbow: number, roll: number, side: number, out: Float64Array, i: number): void {
  const r = within(raise, JOINT_LIMITS.raise) * RAD
  const o = within(wide, JOINT_LIMITS.out) * RAD
  const e = within(elbow, JOINT_LIMITS.elbow) * RAD
  const q = within(roll, JOINT_LIMITS.roll) * RAD
  const ux = Math.sin(o)
  const uy = -Math.cos(o) * Math.cos(r)
  const uz = Math.cos(o) * Math.sin(r)
  // square to the arm: the way a forearm folds ahead, and the way it folds in across the body
  const fx = -Math.cos(o) * Math.sin(q)
  const fy = Math.sin(r) * Math.cos(q) - Math.sin(o) * Math.cos(r) * Math.sin(q)
  const fz = Math.cos(r) * Math.cos(q) + Math.sin(o) * Math.sin(r) * Math.sin(q)
  const c = Math.cos(e)
  const s = Math.sin(e)
  out[i] = ux * side
  out[i + 1] = uy
  out[i + 2] = uz
  out[i + 3] = (ux * c + fx * s) * side
  out[i + 4] = uy * c + fy * s
  out[i + 5] = uz * c + fz * s
}

/** A leg's three ways in the same manner: thigh, shin, foot. */
export function legWays(hip: number, wide: number, knee: number, toe: number, turn: number, side: number, out: Float64Array, i: number): void {
  const h = within(hip, JOINT_LIMITS.hip) * RAD
  const o = wide * RAD
  const q = turn * RAD
  const x = Math.cos(h) * Math.sin(o)
  const y = -Math.cos(h) * Math.cos(o)
  const z = Math.sin(h)
  const bx = Math.sin(h) * Math.sin(o) * Math.cos(q) - Math.cos(o) * Math.sin(q)
  const by = -Math.sin(h) * Math.cos(o) * Math.cos(q) - Math.sin(o) * Math.sin(q)
  const bz = -Math.cos(h) * Math.cos(q)
  const k = within(knee, JOINT_LIMITS.knee) * RAD
  const put = (j: number, a: number): void => {
    out[i + j * 3] = (x * Math.cos(a) + bx * Math.sin(a)) * side
    out[i + j * 3 + 1] = y * Math.cos(a) + by * Math.sin(a)
    out[i + j * 3 + 2] = z * Math.cos(a) + bz * Math.sin(a)
  }
  put(0, 0)
  put(1, k)
  put(2, k - within(toe, JOINT_LIMITS.toe) * RAD)
}

const HALF = (FLIP_LIMBS.length / 2) * 3

function poseAt(k: Track, t: number, out: FlipPose, mirror: boolean): void {
  const over = mirror ? -1 : 1
  for (let i = 0; i < 3; i++) {
    // (a bend runs up the back from the hips)
    const at = t - i * TRAIL.chest
    out.bend[i] = read(k, at, BACK) / 3
    out.lean[i] = (read(k, at, BACK + 1) / 3) * over
  }
  out.twist = read(k, t, BACK + 2) * over
  out.nod = read(k, t - TRAIL.head, HEAD)
  out.tip = read(k, t - TRAIL.head, HEAD + 1) * over
  out.tilt = 0
  for (let s = 0; s < 2; s++) {
    // the left of the keys is the right of a mirrored body
    const left = (s === 0) !== mirror
    const to = left ? 0 : HALF
    const side = left ? 1 : -1
    const a = ARM + s * 4
    armWays(read(k, t - TRAIL.arm, a), read(k, t - TRAIL.arm, a + 1), read(k, t - TRAIL.forearm, a + 2), read(k, t - TRAIL.arm, a + 3), side, out.limbs, to)
    const l = LEG_AT + s * 5
    legWays(read(k, t, l), read(k, t, l + 1), read(k, t - TRAIL.shin, l + 2), read(k, t - TRAIL.foot, l + 3), read(k, t, l + 4), side, out.limbs, to + 6)
  }
}

/** The whole flip `t` seconds in (written into `out`). */
export function evaluateFlip(kind: FlipKind, t: number, out: FlipSample = makeFlipSample()): FlipSample {
  const p = planOf(kind)
  t = Math.max(0, Math.min(p.total, t))
  out.phase = 'coil'
  for (const ph of FLIP_PHASES) if (t >= p.start[ph]) out.phase = ph
  out.share = clamp01((t - p.start[out.phase]) / p.T[out.phase])
  poseAt(p.track, t, out.pose, kind === 'side-right')
  out.spin = spinAt(p, t)
  out.angle = out.spin * TAU
  out.rise = riseAt(p, t)
  out.travel = travelAt(p, t)
  out.hold = smooth(t / CONTACT.take) * smooth((p.total - t) / CONTACT.give)
  const times = footTimes(kind)
  footAt(out.feet[0], times[0].off, times[0].on, t)
  footAt(out.feet[1], times[1].off, times[1].on, t)
  return out
}

export const evaluateBackflip = (t: number, out?: FlipSample): FlipSample => evaluateFlip('backflip', t, out)
export const evaluateSideFlipLeft = (t: number, out?: FlipSample): FlipSample => evaluateFlip('side-left', t, out)
export const evaluateSideFlipRight = (t: number, out?: FlipSample): FlipSample => evaluateFlip('side-right', t, out)

/** Which side a flip goes over to in the figure's own space (left +X, ahead +Z), as the axis it turns about (right-handed) and
 *  the way it carries. */
export const FLIP_AXES: Readonly<Record<FlipKind, { axis: readonly [number, number, number]; way: readonly [number, number] }>> = {
  backflip: { axis: [-1, 0, 0], way: [0, -1] },
  'side-left': { axis: [0, 0, -1], way: [1, 0] },
  'side-right': { axis: [0, 0, 1], way: [-1, 0] },
}

export type Foot = 'left' | 'right'
export type FlipEvent =
  | { type: 'phase'; at: number; phase: FlipPhase }
  | { type: 'takeoff'; at: number }
  | { type: 'plant'; at: number; foot: Foot }
  | { type: 'end'; at: number }

/** Everything that happens in a flip, in order: the same list however long the frames are. */
export function flipEvents(kind: FlipKind): readonly FlipEvent[] {
  const p = planOf(kind)
  const [l, r] = footTimes(kind)
  const list: FlipEvent[] = [
    ...FLIP_PHASES.map((phase): FlipEvent => ({ type: 'phase', at: p.start[phase], phase })),
    { type: 'takeoff', at: Math.max(l.off, r.off) },
    { type: 'plant', at: l.on, foot: 'left' },
    { type: 'plant', at: r.on, foot: 'right' },
    { type: 'end', at: p.total },
  ]
  return list.sort((a, b) => a.at - b.at)
}
