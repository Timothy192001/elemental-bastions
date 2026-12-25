// The arms of a hero at home in their base: walk, jog and run (pure math over MotionBody).
//
// Legs, hips and trunk are the motion library's (motion-graph.ts): its stride clock, its walk, jog and sprint clips and its
// planted feet already fit the speed. This layer is the only one that has a say about the arms. It swings them against the
// legs that are really shown, and builds shoulder and elbow afresh each frame from the way the arm should hang: the elbow
// is a hinge that faces ahead. Nothing of the clip's own arm is kept, so no roll of it can add up with ours.

import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatTurn, ramp, smooth, springTo, type Spring } from '../../game/motion-math.ts'
import { makeJoints, placeJoints, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, PARENT, type RigRest } from '../../game/motion-rig.ts'

const DEG = Math.PI / 180

/** How an arm goes in one gait (degrees). */
export interface ArmSwing {
  /** the upper arm's middle, + = ahead of hanging, and how far it goes to either side of it */
  middle: number
  swing: number
  /** the elbow half way, how much further it closes in front (and opens behind), and a little more at both ends */
  elbow: number
  close: number
  ends: number
  /** the upper arm and the forearm out from the side; the forearm comes in by `cross` in front and goes out by it behind,
   *  round the robe */
  out: number
  fore: number
  cross: number
}

export const CITY_GAIT = {
  /** at ease */
  stand: { middle: -1.1, swing: 0, elbow: 16, close: 0, ends: 0, out: 9.4, fore: 3.1, cross: 0 },
  /** loose pendulums, the elbow a little soft */
  walk: { middle: 1.1, swing: 19.5, elbow: 19.5, close: 6.9, ends: 2.3, out: 10.8, fore: 3.1, cross: 0 },
  /** compact: the elbow stays bent and the hand goes from the hip to the ribs */
  jog: { middle: -15, swing: 24, elbow: 78, close: 5, ends: 0, out: 18, fore: 4, cross: 5 },
  /** a sprinter's drive from the shoulder */
  run: { middle: -17, swing: 38, elbow: 90, close: 4, ends: 0, out: 18, fore: 5, cross: 9 },
  /** m/s between which each comes in: the library's legs change from one to the next there too */
  walkAt: [0.14, 0.85],
  jogAt: [1.78, 3.75],
  runAt: [3.95, 5.1],
  /** arms take this long to go over from one gait to another (s): on a dead stop they come down, they do not drop */
  ease: 0.29,
  /** the knees' lead (leg lengths) at which an arm is most of the way there; a longer stride does not throw it further */
  lead: 0.51,
  /** degrees the chest goes further ahead than the library has it, and how much of that the head takes back */
  lean: { jog: 3, run: 3, level: 0.8 },
  /** the library has the arms again while it does more than carry the body (a cast, a fall ...); s to hand over */
  states: /^(idle|loco|start|stop|pivot|land)$/,
  fade: 0.15,
} as const satisfies Record<string, unknown>

/** How much of each gait there is: `move` 0 = standing; of the moving part, `jog` and `run` (the rest walks). */
export interface GaitMix { move: number; jog: number; run: number }

export function gaitMix(speed: number, out: GaitMix = { move: 0, jog: 0, run: 0 }): GaitMix {
  const G = CITY_GAIT
  out.move = ramp(speed, G.walkAt[0], G.walkAt[1])
  out.run = ramp(speed, G.runAt[0], G.runAt[1])
  out.jog = ramp(speed, G.jogAt[0], G.jogAt[1]) * (1 - out.run)
  return out
}

const NOW: ArmSwing = { ...CITY_GAIT.stand }

/** The mix's own arm. */
export function armSwing(m: GaitMix, out: ArmSwing = NOW): ArmSwing {
  const { stand, walk, jog, run } = CITY_GAIT
  const a = 1 - m.move, b = m.move * (1 - m.jog - m.run), c = m.move * m.jog, d = m.move * m.run
  // Fixed fields keep these products unboxed in the frame loop.
  out.middle = stand.middle * a + walk.middle * b + jog.middle * c + run.middle * d
  out.swing = stand.swing * a + walk.swing * b + jog.swing * c + run.swing * d
  out.elbow = stand.elbow * a + walk.elbow * b + jog.elbow * c + run.elbow * d
  out.close = stand.close * a + walk.close * b + jog.close * c + run.close * d
  out.ends = stand.ends * a + walk.ends * b + jog.ends * c + run.ends * d
  out.out = stand.out * a + walk.out * b + jog.out * c + run.out * d
  out.fore = stand.fore * a + walk.fore * b + jog.fore * c + run.fore * d
  out.cross = stand.cross * a + walk.cross * b + jog.cross * c + run.cross * d
  return out
}

/** Unit vector in figure space (+X = left, +Y = up, +Z = ahead): `side` degrees to the left, `ahead` degrees ahead of hanging. */
function segmentDir(o: Float64Array, i: number, side: number, ahead: number): void {
  const c = Math.cos(side * DEG)
  o[i] = Math.sin(side * DEG)
  o[i + 1] = -Math.cos(ahead * DEG) * c
  o[i + 2] = Math.sin(ahead * DEG) * c
}

/**
 * Where the arms go: left upper arm, left forearm, right upper arm, right forearm (unit vectors in figure space).
 * `lead`: how far the right knee is ahead of the left one (leg lengths); each arm goes with the other side's leg.
 */
export function naturalArms(out: Float64Array, lead: number, m: GaitMix): void {
  const a = armSwing(m)
  // Ease through mid-swing instead of racing between two near-flat extremes.
  const reach = CITY_GAIT.lead * 0.78 + 0.06 * m.jog + 0.18 * m.run
  const s = lead / Math.sqrt(lead * lead + reach * reach)
  for (let i = 0; i < 12; i += 6) {
    const side = i === 0 ? 1 : -1
    const n = s * side
    const upper = a.middle + a.swing * n
    segmentDir(out, i, a.out * side, upper)
    segmentDir(out, i + 3, (a.fore - a.cross * n) * side, upper + a.elbow + a.close * n + a.ends * n * n)
  }
}

const JOINTS = makeJoints()
const ARMS = new Float64Array(12)
const Q = new Float32Array(16)
const LIMBS = [[BONE.armL, BONE.foreL, BONE.handL, 0], [BONE.armR, BONE.foreR, BONE.handR, 6]] as const

/** The turn that brings a bone's own y onto `y` and its x as near to `x` as that leaves (Shepperd's way; `y` of unit length). */
function frameTurn(o: Float32Array, i: number, yx: number, yy: number, yz: number, x0: number, x1: number, x2: number): void {
  const d = x0 * yx + x1 * yy + x2 * yz
  let xx = x0 - d * yx
  let xy = x1 - d * yy
  let xz = x2 - d * yz
  const l = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1
  xx /= l
  xy /= l
  xz /= l
  const zx = xy * yz - xz * yy
  const zy = xz * yx - xx * yz
  const zz = xx * yy - xy * yx
  const w = 1 + xx + yy + zz
  const a = 1 + xx - yy - zz
  const b = 1 - xx + yy - zz
  const c = 1 - xx - yy + zz
  if (w >= a && w >= b && w >= c) put(o, i, yz - zy, zx - xz, xy - yx, w)
  else if (a >= b && a >= c) put(o, i, a, yx + xy, zx + xz, yz - zy)
  else if (b >= c) put(o, i, yx + xy, b, zy + yz, zx - xz)
  else put(o, i, zx + xz, zy + yz, c, xy - yx)
}
function put(o: Float32Array, i: number, x: number, y: number, z: number, w: number): void {
  const k = 1 / Math.sqrt(x * x + y * y + z * z + w * w)
  o[i] = x * k
  o[i + 1] = y * k
  o[i + 2] = z * k
  o[i + 3] = w * k
}

/** An elbow this straight (its sine) has no plane of its own yet: its hinge faces ahead, as a hanging arm's does. */
const STRAIGHT = 0.35

/** Puts the arms of `naturalArms` on a pose, by `w` (0..1). Shoulders, elbows and wrists only. */
export function poseArms(p: Pose, rest: RigRest, m: GaitMix, w = 1, lead?: number): void {
  const { pos, turn } = placeJoints(JOINTS, p, rest, BONE.armR + 1)
  naturalArms(ARMS, lead ?? (pos[BONE.calfR * 3 + 2] - pos[BONE.calfL * 3 + 2]) / (rest.leg || 1), m)
  for (let n = 0; n < LIMBS.length; n++) {
    const limb = LIMBS[n]
    const arm = limb[0], fore = limb[1], hand = limb[2], i = limb[3]
    const ux = ARMS[i], uy = ARMS[i + 1], uz = ARMS[i + 2]
    const fx = ARMS[i + 3], fy = ARMS[i + 4], fz = ARMS[i + 5]
    // the upper arm: along `u`, rolled so that the elbow's hinge (the bone's own x) stands square to the arm's plane
    frameTurn(Q, 0, ux, uy, uz, uy * fz - uz * fy - STRAIGHT, uz * fx - ux * fz, ux * fy - uy * fx)
    // the forearm: as it rests on that upper arm, bent the short way onto `f`
    quatMul(Q, 4, Q, 0, rest.turn, fore * 4)
    const h = hand * 3
    quatTurn(Q, 8, Q, 4, rest.offset[h], rest.offset[h + 1], rest.offset[h + 2])
    quatBetween(Q, 12, Q[8], Q[9], Q[10], fx, fy, fz)
    quatMul(Q, 4, Q, 12, Q, 4)
    // from the figure's space into each bone's own; the palm goes on along the forearm
    quatInvMul(Q, 8, turn, PARENT[arm] * 4, Q, 0)
    quatInvMul(Q, 4, Q, 0, Q, 4)
    quatMix(p.rot, arm * 4, p.rot, arm * 4, Q, 8, w)
    quatMix(p.rot, fore * 4, p.rot, fore * 4, Q, 4, w)
    quatCopy(Q, 8, rest.turn, hand * 4)
    quatMix(p.rot, hand * 4, p.rot, hand * 4, Q, 8, w)
  }
}

/** The gait layer of one hero: call it once a frame after the library has posed the body. */
export class CityWalk {
  /** what is shown now */
  readonly mix: GaitMix = { move: 0, jog: 0, run: 0 }
  private readonly want: GaitMix = { move: 0, jog: 0, run: 0 }
  private readonly eased: Record<keyof GaitMix, Spring> = { move: { x: 0, v: 0 }, jog: { x: 0, v: 0 }, run: { x: 0, v: 0 } }
  private fade = 1
  private lead = 0

  /** True when the pose was changed (and written again). */
  update(dt: number, body: MotionBody, state: CaptainState): boolean {
    if (!(dt > 0)) return false
    const { graph, rest } = body
    // (the shares are eased and not the speed: the gaits lie close together, a braking runner is through them in a moment)
    const m = this.mix
    gaitMix(state.speed, this.want)
    m.move = springTo(this.eased.move, this.want.move, CITY_GAIT.ease, dt)
    m.jog = springTo(this.eased.jog, this.want.jog, CITY_GAIT.ease, dt)
    m.run = springTo(this.eased.run, this.want.run, CITY_GAIT.ease, dt)
    const mine = !!state.calm && state.grounded && state.alive && state.downT < 0 && !state.flying && !state.sliding && CITY_GAIT.states.test(graph.state)
    this.fade = mine ? Math.min(1, this.fade + dt / CITY_GAIT.fade) : Math.max(0, this.fade - dt / CITY_GAIT.fade)
    const w = smooth(this.fade)
    if (w <= 0) return false
    const p = graph.pose
    const L = CITY_GAIT.lean
    const lean = (L.jog * m.jog + L.run * m.run) * DEG * w
    turnBone(p, BONE.spine1, 1, 0, 0, lean * 0.6)
    turnBone(p, BONE.spine2, 1, 0, 0, lean * 0.4)
    turnBone(p, BONE.neck, 1, 0, 0, -lean * L.level)
    // Let the shoulder follow the opposite thigh, keeping the gaze on course.
    const P = placeJoints(JOINTS, p, rest, BONE.calfR + 1).pos
    const lead = (P[BONE.calfR * 3 + 2] - P[BONE.calfL * 3 + 2]) / rest.leg
    // The arms trail a foot plant slightly, filtering abrupt IK corrections.
    this.lead += (lead - this.lead) * (1 - Math.exp(-dt / 0.025))
    const twist = -Math.tanh(this.lead) * (0.038 - 0.025 * m.run) * w * m.move
    turnBone(p, BONE.spine2, 0, 1, 0, twist)
    turnBone(p, BONE.neck, 0, 1, 0, -twist)
    poseArms(p, rest, m, w, this.lead)
    // (`loose`: these elbows are bent as they should be; the floor for the clips' stiff ones is not to close them further)
    body.write(p, graph.loose + (1 - graph.loose) * w)
    return true
  }
}
