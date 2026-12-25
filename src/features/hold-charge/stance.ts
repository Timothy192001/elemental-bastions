// The hero's body while a move charges, and as it goes off. `ChargeStance` keeps the clock: how far into the stance they are,
// how high the charge is, the wind-up and the slam after letting go. `layCharge` lays that over a pose the motion library has
// finished: the hips sink between planted boots, the trunk and the arms take the element's own martial shape. Pure.
import { solveLeg } from '../../game/motion-legs.ts'
import { makeJoints, placeJoints, turnBone, type Joints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../../game/motion-rig.ts'
import type { ChargeElement, ChargeView } from '../../game/hold-charge.ts'

export const STANCE = {
  /** how quickly the body goes into it and out of it (a second) */
  into: 11,
  out: 9,
  /** a throw whose blow never comes is forgotten after this long (s) */
  wait: 1.4,
  /** the slam as the blow goes off: down, held there, up again (s) */
  slam: { down: 0.07, hold: 0.16, up: 0.42 },
  /** at a full charge the arms strain (radians) */
  strain: 0.022,
} as const

type Way = readonly [number, number, number]
/** Upper arm and forearm as directions (x the figure's left, y up, z ahead), at no charge and at a full one. */
interface Arm {
  readonly up: readonly [Way, Way]
  readonly fore: readonly [Way, Way]
}
export interface Shape {
  /** hips down, boots apart to the sides, and one ahead of the other (m, on a leg of 0.86 m) */
  readonly sink: number
  readonly wide: number
  readonly stride: number
  /** the trunk forward and turned to its left (radians) */
  readonly bow: number
  readonly twist: number
  readonly left: Arm
  readonly right: Arm
  /** how hard the body comes down with the blow (1: the ground gives way) */
  readonly slam: number
}

export const SHAPES: Readonly<Record<ChargeElement, Shape>> = {
  // a deep horse stance: both hands haul the rock up out of the ground, over the shoulders at last
  stone: {
    sink: 0.27, wide: 0.15, stride: 0.04, bow: 0.16, twist: 0, slam: 1,
    left: { up: [[0.45, -0.85, 0.3], [0.8, 0.35, 0.3]], fore: [[-0.1, -0.25, 1], [-0.25, 1, 0.1]] },
    right: { up: [[-0.45, -0.85, 0.3], [-0.8, 0.35, 0.3]], fore: [[0.1, -0.25, 1], [0.25, 1, 0.1]] },
  },
  // a long front stance: one palm sights the foe, the other fist is drawn back to the hip
  flame: {
    sink: 0.2, wide: 0.05, stride: 0.2, bow: 0.1, twist: -0.45, slam: 0.5,
    left: { up: [[0.25, -0.35, 1], [0.12, 0.02, 1]], fore: [[-0.1, 0.35, 1], [0, 0.12, 1]] },
    right: { up: [[-0.45, -0.8, -0.35], [-0.6, -0.35, -0.95]], fore: [[0.05, 0.1, 1], [0.2, -0.05, 1]] },
  },
  // a rooted, round stance: the arms hold a turning ball of water before the chest
  tide: {
    sink: 0.17, wide: 0.1, stride: 0.08, bow: 0.05, twist: 0.2, slam: 0.45,
    left: { up: [[0.6, -0.6, 0.45], [0.75, 0.1, 0.55]], fore: [[-0.6, 0.35, 0.8], [-0.65, 0.35, 0.65]] },
    right: { up: [[-0.6, -0.8, 0.35], [-0.65, -0.65, 0.5]], fore: [[0.6, -0.05, 0.8], [0.75, 0.05, 0.65]] },
  },
  // light on a bent back leg: one arm gathers the wind overhead, the other sweeps it in low
  gale: {
    sink: 0.14, wide: 0.04, stride: 0.15, bow: -0.06, twist: 0.35, slam: 0.4,
    left: { up: [[0.6, -0.1, 0.6], [0.6, 0.75, 0.2]], fore: [[0, 0.8, 0.6], [-0.45, 0.85, 0.3]] },
    right: { up: [[-0.65, -0.6, 0.2], [-0.8, -0.4, -0.45]], fore: [[0, -0.25, 1], [-0.25, -0.35, 0.8]] },
  },
}

const clamp01 = (v: number): number => (v > 0 ? Math.min(1, v) : 0)
const ease = (u: number): number => u * u * (3 - 2 * u)

export class ChargeStance {
  /** how much of the stance shows (0..1), of which element, and the charge it is drawn at */
  weight = 0
  el: ChargeElement = 'stone'
  level = 0
  /** the blow: 0 none .. 1 all the way down */
  slam = 0
  t = 0
  private force = 0
  private due = 0
  private since = Infinity
  private throws = -1
  private blows = -1

  update(dt: number, v: ChargeView): void {
    this.t += dt
    if (this.throws < 0) this.forget(v)
    if (v.on) {
      if (this.weight < 0.02) this.el = v.el
      this.level = v.el === this.el ? v.level : 0
    }
    if (v.throws !== this.throws) {
      this.throws = v.throws
      this.force = SHAPES[v.thrownEl].slam * (0.35 + 0.65 * v.thrown)
      this.due = STANCE.wait
    }
    this.due -= dt
    if (v.blows !== this.blows) {
      this.blows = v.blows
      if (this.due > 0) this.since = this.due = 0
    } else this.since += dt
    const want = v.on && v.el === this.el ? 1 : 0
    this.weight += (want - this.weight) * (1 - Math.exp(-(want ? STANCE.into : STANCE.out) * dt))
    if (this.weight < 0.004 && !want) this.weight = 0
    const { down, hold, up } = STANCE.slam
    const s = this.since
    this.slam = this.force * (s < down ? clamp01((s + dt) / down) : s < down + hold ? 1 : 1 - ease(clamp01((s - down - hold) / up)))
  }

  /** Whatever was thrown before is not ours to show. */
  forget(v: ChargeView): void {
    this.throws = v.throws
    this.blows = v.blows
    this.since = Infinity
    this.due = this.weight = this.slam = 0
  }

  get shows(): boolean {
    return this.weight > 0 || this.slam > 0.004
  }
}

const J: Joints = makeJoints()
const N: Joints = makeJoints()
const foot = new Float32Array(3)
const sole = new Float32Array(4)

/** Turns a limb's bone so that its child lies in the direction (x, y, z), by `w` of the way. */
function point(p: Pose, rest: RigRest, bone: number, child: number, x: number, y: number, z: number, w: number): void {
  placeJoints(N, p, rest, FINGER_START)
  const { pos } = N
  const ax = pos[child * 3] - pos[bone * 3]
  const ay = pos[child * 3 + 1] - pos[bone * 3 + 1]
  const az = pos[child * 3 + 2] - pos[bone * 3 + 2]
  const cx = ay * z - az * y
  const cy = az * x - ax * z
  const cz = ax * y - ay * x
  const n = Math.hypot(cx, cy, cz)
  if (n < 1e-6) return
  turnBone(p, bone, cx / n, cy / n, cz / n, Math.atan2(n, ax * x + ay * y + az * z) * w)
}

const mix = (a: readonly [Way, Way], i: 0 | 1 | 2, k: number): number => a[0][i] + (a[1][i] - a[0][i]) * k

/** Lays the stance and the slam on a finished pose, in place. The boots stay on the ground. */
export function layCharge(p: Pose, rest: RigRest, s: ChargeStance, calm = false): void {
  const w = ease(clamp01(s.weight))
  const { slam } = s
  if (w <= 0 && slam <= 0) return
  const o = SHAPES[s.el]
  const k = ease(clamp01(s.level))
  const m = rest.leg / 0.86
  placeJoints(J, p, rest, FINGER_START)
  const strain = calm ? 0 : Math.sin(s.t * 43) * STANCE.strain * clamp01((s.level - 0.6) / 0.4) * w

  // the trunk: into the stance, then folded over the blow; the eyes stay ahead
  const bow = o.bow * w * (1 - 0.6 * k) + 0.62 * slam
  const twist = o.twist * w * (0.5 + 0.5 * k)
  for (const [bone, share] of [[BONE.spine1, 0.3], [BONE.spine2, 0.35], [BONE.spine3, 0.35]] as const) {
    turnBone(p, bone, 1, 0, 0, bow * share)
    turnBone(p, bone, 0, 1, 0, twist * share)
  }
  turnBone(p, BONE.neck, 0, 1, 0, -twist * 0.45)
  turnBone(p, BONE.head, 0, 1, 0, -twist * 0.45)
  turnBone(p, BONE.neck, 1, 0, 0, -bow * 0.35)
  turnBone(p, BONE.head, 1, 0, 0, -bow * 0.3)

  // the arms: gathering with the charge, and both driven down into the ground by a heavy blow
  if (w > 0) {
    const sway = calm ? 0 : Math.sin(s.t * 2.6) * 0.08
    for (const [arm, up, fore, hand, side] of [[o.left, BONE.armL, BONE.foreL, BONE.handL, 1], [o.right, BONE.armR, BONE.foreR, BONE.handR, -1]] as const) {
      point(p, rest, up, fore, mix(arm.up, 0, k), mix(arm.up, 1, k) + sway * side + strain, mix(arm.up, 2, k), w)
      point(p, rest, fore, hand, mix(arm.fore, 0, k), mix(arm.fore, 1, k) + sway + strain, mix(arm.fore, 2, k), w)
    }
  }
  const drive = clamp01(slam * 1.25 - 0.45)
  if (drive > 0)
    for (const [up, fore, hand, side] of [[BONE.armL, BONE.foreL, BONE.handL, 1], [BONE.armR, BONE.foreR, BONE.handR, -1]] as const) {
      point(p, rest, up, fore, 0.3 * side, -0.85, 0.5, drive)
      point(p, rest, fore, hand, -0.1 * side, -1, 0.3, drive)
    }

  // the hips sink between the boots, which stand wide and stay flat where they are
  const sink = Math.max(o.sink * w * (0.7 + 0.3 * k), 0.3 * slam) * m
  p.hips[1] -= sink / rest.leg
  placeJoints(N, p, rest, FINGER_START)
  const wide = Math.max(o.wide * w, 0.08 * slam) * m
  for (const i of [0, 1] as const) {
    const at = (i ? BONE.footR : BONE.footL) * 3
    const side = i ? -1 : 1
    foot[0] = J.pos[at] + wide * side
    foot[1] = J.pos[at + 1]
    foot[2] = J.pos[at + 2] + o.stride * w * m * side
    const q = (i ? BONE.footR : BONE.footL) * 4
    for (let c = 0; c < 4; c++) sole[c] = J.turn[q + c]
    solveLeg(p, N, rest, i, foot, null, sole)
  }
}
