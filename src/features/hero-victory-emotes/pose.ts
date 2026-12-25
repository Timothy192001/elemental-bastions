// Lays a figure on a body, whatever its size: `Performance` remembers how the body was when it began and leads it from
// there. Pure (no three.js); the boots are set down one after the other and never slide.
import { solveArm } from '../../game/motion-fallback.ts'
import { LEG_BONES, solveLeg } from '../../game/motion-legs.ts'
import { clamp01, mix, quatAxis, quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatMulInv, quatNormalize, quatTurn, smooth, type Nums } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, mixPose, placeJoints, restPose, turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, MASK, boneIndex, type RigRest } from '../../game/motion-rig.ts'
import type { Figure, Key, Step } from './figures.ts'
import { at } from './track.ts'

const RAD = Math.PI / 180
const LEG = 0.86
type Vec = [number, number, number]

/** How high the ground lies under a place of the figure's space, against the ground the figure stands on (m). */
export type Ground = (x: number, z: number) => number

const unit = (x: number, y: number, z: number): Vec => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
const cross = (a: Nums, b: Nums): Vec => unit(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

/** What is measured of a body once. */
interface Measured {
  pelvis: number
  /** the chest at rest: where, and how turned */
  chest: Float32Array
  turn: Float32Array
  /** left, right: the way the fingers and the palm look, in the hand's own space */
  hand: readonly [Vec, Vec][]
  /** left, right: ankle and ball, turned as they stand flat */
  foot: Float32Array
  ball: Float32Array
  /** from the ankle to the ball: ahead */
  ahead: number
}
const MEASURED = new WeakMap<RigRest, Measured>()

function measure(rest: RigRest): Measured {
  let m = MEASURED.get(rest)
  if (m) return m
  const j = placeJoints(makeJoints(), restPose(makePose(), rest), rest, FINGER_START)
  const offset = (name: string): Vec => {
    const i = boneIndex(name) * 3
    return [rest.offset[i], rest.offset[i + 1], rest.offset[i + 2]]
  }
  const pair = (bone: 'foot' | 'ball'): Float32Array => {
    const o = new Float32Array(8)
    for (const s of [0, 1] as const) quatCopy(o, s * 4, j.turn, LEG_BONES[s][bone] * 4)
    return o
  }
  const c = BONE.spine3
  const [a, b] = [LEG_BONES[0].foot * 3, LEG_BONES[0].ball * 3]
  m = {
    pelvis: j.pos[BONE.pelvis * 3 + 1],
    chest: j.pos.slice(c * 3, c * 3 + 3),
    turn: j.turn.slice(c * 4, c * 4 + 4),
    hand: ['l', 'r'].map((s) => {
      const [f, i, p] = [offset(`middle_01_${s}`), offset(`index_01_${s}`), offset(`pinky_01_${s}`)]
      const point = unit(...f)
      const palm = cross(point, [i[0] - p[0], i[1] - p[1], i[2] - p[2]])
      return [point, s === 'l' ? palm : [-palm[0], -palm[1], -palm[2]]] as [Vec, Vec]
    }),
    foot: pair('foot'),
    ball: pair('ball'),
    ahead: Math.hypot(j.pos[b] - j.pos[a], j.pos[b + 2] - j.pos[a + 2]),
  }
  MEASURED.set(rest, m)
  return m
}

const J = makeJoints()
const Q = new Float32Array(40)
const V = new Float32Array(12)
const FIG = makePose()

/** Q[o..] = the turn that takes the pair (a, b) to (c, d): the first exactly, the second as near as it goes. */
function align(o: number, a: Nums, b: Nums, c: Nums, d: Nums): void {
  quatBetween(Q, 0, a[0], a[1], a[2], c[0], c[1], c[2])
  quatTurn(V, 0, Q, 0, b[0], b[1], b[2])
  const [x, y, z] = c as Vec
  const s = V[0] * x + V[1] * y + V[2] * z
  const u = d[0] * x + d[1] * y + d[2] * z
  const [px, py, pz] = [V[0] - x * s, V[1] - y * s, V[2] - z * s]
  const [qx, qy, qz] = [d[0] - x * u, d[1] - y * u, d[2] - z * u]
  const side = x * (py * qz - pz * qy) + y * (pz * qx - px * qz) + z * (px * qy - py * qx)
  quatAxis(Q, 4, x, y, z, Math.atan2(side, px * qx + py * qy + pz * qz))
  quatMul(Q, o, Q, 4, Q, 0)
}

/** The share of a hand's roll that the forearm takes: a wrist does not twist, the two bones over it do. */
const FOREARM = 0.65

/** Point hand `s`; `chest`: Q[24..] holds how the chest is turned, and the hand goes with it. */
function pointHand(p: Pose, rest: RigRest, m: Measured, s: 0 | 1, keys: readonly Key[], t: number, chest: boolean): void {
  const [fore, hand] = s ? [BONE.foreR, BONE.handR] : [BONE.foreL, BONE.handL]
  align(8, m.hand[s][0], m.hand[s][1], unit(at(keys, t, 1), at(keys, t, 2), at(keys, t, 3)), unit(at(keys, t, 4), at(keys, t, 5), at(keys, t, 6)))
  if (chest) quatMul(Q, 8, Q, 24, Q, 8)
  quatInvMul(Q, 8, J.turn, fore * 4, Q, 8) // in the forearm
  const [ax, ay, az] = unit(rest.offset[hand * 3], rest.offset[hand * 3 + 1], rest.offset[hand * 3 + 2])
  quatMulInv(Q, 12, Q, 8, rest.turn, hand * 4)
  let roll = 2 * Math.atan2(Q[12] * ax + Q[13] * ay + Q[14] * az, Q[15])
  if (roll > Math.PI) roll -= Math.PI * 2
  else if (roll < -Math.PI) roll += Math.PI * 2
  quatAxis(Q, 16, ax, ay, az, roll * FOREARM)
  quatMul(p.rot, fore * 4, p.rot, fore * 4, Q, 16)
  quatInvMul(p.rot, hand * 4, Q, 16, Q, 8)
  quatNormalize(p.rot, fore * 4)
  quatNormalize(p.rot, hand * 4)
}

/** One figure on one body, from how that body was at the first moment. Allocated when a fight ends, not in its frames. */
export class Performance {
  readonly figure: Figure
  readonly rest: RigRest
  /** seconds in */
  t = 0
  private readonly m: Measured
  private readonly k: number
  private readonly from = makePose()
  /** ankles (3 numbers a foot) and how foot and ball were turned (8 a foot) */
  private readonly ankle = new Float32Array(6)
  private readonly sole = new Float32Array(16)
  private readonly want = new Float32Array(3)
  private readonly turn = new Float32Array(8)
  private readonly knee = new Float32Array(3)
  private breath = 0

  constructor(figure: Figure, rest: RigRest, now: Pose) {
    this.figure = figure
    this.rest = rest
    this.m = measure(rest)
    this.k = rest.leg / LEG
    copyPose(this.from, now)
    placeJoints(J, now, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const { foot, ball } = LEG_BONES[s]
      for (let i = 0; i < 3; i++) this.ankle[s * 3 + i] = J.pos[foot * 3 + i]
      quatCopy(this.sole, s * 8, J.turn, foot * 4)
      quatCopy(this.sole, s * 8 + 4, J.turn, ball * 4)
    }
  }

  /** How much of it is on the body. */
  get weight(): number {
    return smooth(this.t / this.figure.ease)
  }

  get aura(): number {
    return at(this.figure.aura, this.t, 1)
  }

  /** On the ground for good: whoever puts soles on the floor must leave this body alone. */
  get grounded(): boolean {
    return !this.figure.carried
  }

  step(dt: number): void {
    this.t += dt
    this.breath += dt * at(this.figure.breath, this.t, 2) * Math.PI * 2
  }

  /** The body now, into `o`. `fist`: a pose whose hands are closed. */
  pose(o: Pose, fist: Pose, ground: Ground): Pose {
    const { figure: g, rest, m, k, t } = this
    const air = Math.sin(this.breath) * at(g.breath, t, 1)
    restPose(FIG, rest)
    // a kneeling body sinks with the ground under its feet, a standing one keeps its height over the higher one
    FIG.hips[0] = (at(g.hips, t, 1) * k) / rest.leg
    FIG.hips[1] = (at(g.hips, t, 2) * k - m.pelvis - air * 0.0012) / rest.leg
    FIG.hips[2] = (at(g.hips, t, 3) * k) / rest.leg
    const tip = at(g.trunk, t, 1)
    const back = at(g.trunk, t, 2) - air
    const turn = at(g.trunk, t, 3)
    const nod = at(g.trunk, t, 4)
    const look = at(g.trunk, t, 5)
    turnBone(FIG, BONE.pelvis, 0, 1, 0, turn * 0.35 * RAD)
    turnBone(FIG, BONE.pelvis, 1, 0, 0, tip * RAD)
    turnBone(FIG, BONE.spine2, 0, 1, 0, turn * 0.65 * RAD)
    turnBone(FIG, BONE.spine1, 1, 0, 0, back * 0.3 * RAD)
    turnBone(FIG, BONE.spine2, 1, 0, 0, back * 0.35 * RAD)
    turnBone(FIG, BONE.spine3, 1, 0, 0, back * 0.35 * RAD)
    // (the head does not go up and down with the breath as the shoulders do)
    turnBone(FIG, BONE.neck, 0, 1, 0, look * 0.45 * RAD)
    turnBone(FIG, BONE.head, 0, 1, 0, look * 0.55 * RAD)
    turnBone(FIG, BONE.neck, 1, 0, 0, (nod * 0.45 + air * 0.5) * RAD)
    turnBone(FIG, BONE.head, 1, 0, 0, (nod * 0.55 + air * 0.3) * RAD)

    placeJoints(J, FIG, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      this.foot(s, ground)
      solveLeg(FIG, J, rest, s, this.want, this.knee, this.turn.subarray(0, 4))
      quatInvMul(FIG.rot, LEG_BONES[s].ball * 4, this.turn, 0, this.turn, 4)
    }

    // the arms
    placeJoints(J, FIG, rest, FINGER_START)
    const c = BONE.spine3
    quatMulInv(Q, 24, J.turn, c * 4, m.turn, 0)
    const [cx, cy, cz] = [J.pos[c * 3], J.pos[c * 3 + 1], J.pos[c * 3 + 2]]
    for (const s of [0, 1] as const) {
      // (one hand a hair behind the other: a body, not a machine)
      const at0 = Math.max(0, t - s * 0.025)
      const keys = s ? g.right : g.left
      const [x, y, z] = [at(keys, at0, 1) * k, at(keys, at0, 2) * k, at(keys, at0, 3) * k]
      quatTurn(V, 3, Q, 24, (s ? -1 : 1) * g.elbow[0], g.elbow[1], g.elbow[2])
      if (g.carried) {
        quatTurn(V, 0, Q, 24, x - m.chest[0], y - m.chest[1], z - m.chest[2])
        solveArm(FIG, J, s, [cx + V[0], cy + V[1], cz + V[2]], [V[3], V[4], V[5]])
      } else solveArm(FIG, J, s, [x, y + ground(x, z) * clamp01(1.4 - y / k / 0.3), z], [V[3], V[4], V[5]])
    }
    placeJoints(J, FIG, rest, FINGER_START)
    quatMulInv(Q, 24, J.turn, c * 4, m.turn, 0)
    pointHand(FIG, rest, m, 0, g.leftHand, t, g.carried)
    pointHand(FIG, rest, m, 1, g.rightHand, t, g.carried)
    mixPose(FIG, FIG, fist, at(g.fist, t, 1), LEFT)
    mixPose(FIG, FIG, fist, at(g.fist, t, 2), RIGHT)

    const w = this.weight
    mixPose(o, this.from, FIG, w)
    // on the way in the joints are between two poses, but the boots are where they are
    if (w < 1) {
      placeJoints(J, o, rest, FINGER_START)
      for (const s of [0, 1] as const) {
        this.foot(s, ground)
        solveLeg(o, J, rest, s, this.want, null, this.turn.subarray(0, 4))
        quatInvMul(o.rot, LEG_BONES[s].ball * 4, this.turn, 0, this.turn, 4)
      }
    }
    for (let i = 4; i < FINGER_START * 4; i += 4) quatNormalize(o.rot, i)
    return o
  }

  /** Where foot `s` is: its ankle in `want`, how foot and ball are turned in `turn`, where the knee points in `knee`. */
  private foot(s: 0 | 1, ground: Ground): void {
    const { want, turn, knee, t } = this
    for (let i = 0; i < 3; i++) want[i] = this.ankle[s * 3 + i]
    quatCopy(turn, 0, this.sole, s * 8)
    quatCopy(turn, 4, this.sole, s * 8 + 4)
    // (a knee looks the way it does until its foot is told where to go)
    knee[0] = 0
    knee[1] = this.figure.carried ? 0 : 0.6
    knee[2] = 1
    for (const b of this.figure.steps[s]) {
      if (t <= b.from) break
      const u = smooth((t - b.from) / (b.to - b.from))
      this.stand(b, s, ground)
      for (let i = 0; i < 3; i++) want[i] = mix(want[i], V[6 + i], u)
      want[1] += Math.sin(u * Math.PI) * b.lift * this.k
      quatMix(turn, 0, turn, 0, Q, 32, u)
      quatMix(turn, 4, turn, 4, Q, 36, u)
      for (let i = 0; i < 3; i++) knee[i] = mix(knee[i], b.knee[i], u)
    }
  }

  /** A foot set down as step `b` has it: the ankle in V[6..8], foot and ball turned in Q[32..39]. */
  private stand(b: Step, s: 0 | 1, ground: Ground): void {
    const { rest, m, k } = this
    quatAxis(Q, 0, 0, 1, 0, b.yaw * RAD)
    quatAxis(Q, 4, 1, 0, 0, b.tip * RAD)
    quatMul(Q, 4, Q, 0, Q, 4)
    quatMul(Q, 32, Q, 4, m.foot, s * 4)
    quatMul(Q, 36, Q, 0, m.ball, s * 4)
    // the heel comes up about the ball
    quatTurn(V, 0, Q, 4, 0, rest.ankle - rest.ball, -m.ahead)
    quatTurn(V, 3, Q, 0, 0, rest.ball, m.ahead)
    const x = b.x * k
    const z = b.z * k
    V[6] = x + V[0] + V[3]
    V[7] = V[1] + V[4] + ground(x, z)
    V[8] = z + V[2] + V[5]
  }
}

const LEFT = MASK.fingers.map((w, i) => w * MASK.armL[i])
const RIGHT = MASK.fingers.map((w, i) => w * MASK.armR[i])
