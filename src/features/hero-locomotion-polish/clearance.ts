// No arm in the body (pure). The trunk is taken as the exported fighters' clothes really are: half as wide and as deep at
// each height as the widest of the fifteen (robes, battlegear, samurai) measured on their meshes, in leg lengths. An arm
// that comes nearer than its own thickness is turned outward at the shoulder, then at the elbow, until it is clear.
import { easeArms } from '../../game/arm-bend.ts'
import { ramp } from '../../game/motion-math.ts'
import { copyPose, makeJoints, makePose, placeJoints, turnBone, type Joints, type Pose } from '../../game/motion-pose.ts'
import { BONE, FINGER_START, boneIndex, type RigRest } from '../../game/motion-rig.ts'

export const TRUNK = {
  /** over the hips' joint (leg lengths): half the width there (and a little for a skirt that swings, hips and down) */
  wide: [[-0.4, 0.29], [-0.12, 0.29], [0, 0.27], [0.15, 0.24], [0.27, 0.195], [0.42, 0.19], [0.6, 0.12]],
  /** its middle is this far ahead of the joints, and this deep to front and back */
  ahead: 0.03,
  deep: 0.225,
  /** half as thick: the upper arm, the elbow's sleeve, the wrist, the hand */
  arm: 0.045, elbow: 0.055, wrist: 0.05, hand: 0.05,
  /** what stays between them (leg lengths) */
  air: 0.012,
  /** and this much more while a skirt swings after a start or a stop */
  swing: 0.05,
} as const
const PUSH = {
  /** the most a shoulder and an elbow give (radians) */
  most: [0.6, 0.7],
  /** the shoulder does this much of what only the hand needs */
  share: 0.45,
  /** seconds until an arm that was turned out is back on its clip: longer than a step, so a run's arms do not pump sideways */
  back: 0.45,
  rounds: 6,
  /** no more than this is left (leg lengths): done */
  done: 0.0015,
} as const

/** Half the trunk's width (leg lengths) at `y` over the hips and `z` ahead of its middle; 0 = nothing there. Everywhere at
 *  least the oval, with soft ends: a hand that passes by is led round, not kicked aside. */
export function halfWidth(y: number, z: number): number {
  const W = TRUNK.wide
  const last = W[W.length - 1]
  if (y <= W[0][0] || y >= last[0] + 0.05) return 0
  let w: number = last[1]
  for (let i = 1; i < W.length; i++)
    if (y < W[i][0]) {
      const u = (y - W[i - 1][0]) / (W[i][0] - W[i - 1][0])
      w = W[i - 1][1] + (W[i][1] - W[i - 1][1]) * u
      break
    }
  return w * (1 - ramp(Math.abs(z) / TRUNK.deep, 0.62, 1.3))
}

const ARMS = [
  { arm: BONE.armL, fore: BONE.foreL, hand: BONE.handL, side: 1 },
  { arm: BONE.armR, fore: BONE.foreR, hand: BONE.handR, side: -1 },
] as const
// Keep the radii with the sample points to avoid boxing them on every clearance pass.
interface Section {
  /** Fraction along the segment. On the hand, 1 reaches the knuckles and 2 the fingertips. */
  at: readonly number[]
  startRadius: number
  endRadius: number
}
const UPPER: Section = { at: [0.55, 0.8, 1], startRadius: TRUNK.arm, endRadius: TRUNK.elbow }
const LOWER: Section = { at: [0.2, 0.45, 0.7, 1], startRadius: TRUNK.elbow, endRadius: TRUNK.wrist }
const HAND: Section = { at: [0.6, 1.2, 1.9], startRadius: TRUNK.hand, endRadius: TRUNK.hand }

const J: Joints = makeJoints()
const EASED = makePose()
const P = J.pos
const A = new Float32Array(3)
const B = new Float32Array(3)
const T = new Float32Array(3)
/** the last measurement: how far a point must go out (m, over all of a part), and the turn that takes it there */
const need = { far: 0, angle: 0 }
/** the trunk is taken this much thinner while the polish comes and goes, or wider while a skirt swings (below 0) (m) */
let thin = 0

function joint(o: Float32Array, bone: number): Float32Array {
  o[0] = P[bone * 3]
  o[1] = P[bone * 3 + 1]
  o[2] = P[bone * 3 + 2]
  return o
}

/** The way across the chest or the hips at a height: x and z of the figure's left seen from there. */
const L = new Float32Array(2)
function across(high: number): void {
  const x = (P[BONE.thighL * 3] - P[BONE.thighR * 3]) * (1 - high) + (P[BONE.armL * 3] - P[BONE.armR * 3]) * high
  const z = (P[BONE.thighL * 3 + 2] - P[BONE.thighR * 3 + 2]) * (1 - high) + (P[BONE.armL * 3 + 2] - P[BONE.armR * 3 + 2]) * high
  const l = Math.sqrt(x * x + z * z) || 1
  L[0] = x / l
  L[1] = z / l
}

/** Measures points of a stretch from `from` toward `to` that turns about `pivot`. */
function measure(rest: RigRest, pivot: Float32Array, from: Float32Array, to: Float32Array, section: Section, side: number): void {
  const { at, startRadius, endRadius } = section
  const { leg } = rest
  const hip = BONE.pelvis * 3
  const chest = BONE.spine3 * 3
  const neck = BONE.neck * 3
  const up = P[chest + 1] - P[hip + 1] || 1
  for (let i = 0; i < at.length; i++) {
    const t = at[i]
    for (let k = 0; k < 3; k++) T[k] = from[k] + (to[k] - from[k]) * t
    // Trunk centre along the back at this height, straight down below the hips.
    const height = T[1] - P[hip + 1]
    const u = Math.max(0, height / up)
    const a = u < 1 ? hip : chest
    const b = u < 1 ? chest : neck
    const k = u < 1 ? u : Math.min(1, (T[1] - P[chest + 1]) / Math.max(0.05, P[neck + 1] - P[chest + 1]))
    const dx = T[0] - (P[a] + (P[b] - P[a]) * k)
    const dz = T[2] - (P[a + 2] + (P[b + 2] - P[a + 2]) * k)
    across(Math.min(1, u))
    const out = (dx * L[0] + dz * L[1]) * side
    const fore = (dz * L[0] - dx * L[1]) / leg - TRUNK.ahead
    const w = halfWidth(height / leg, fore)
    const radius = startRadius + (endRadius - startRadius) * Math.min(1, t)
    const depth = w > 0 ? (w + radius * Math.min(1, w / 0.1)) * leg - out : -1
    const d = depth + TRUNK.air * leg - thin
    if (d <= 0) continue
    need.far = Math.max(need.far, d)
    // (only what lies square to "outward" turns outward)
    const x = T[0] - pivot[0]
    const y = T[1] - pivot[1]
    const z = T[2] - pivot[2]
    const o = (x * L[0] + z * L[1]) * side
    const arm = Math.sqrt(Math.max(0, x * x + y * y + z * z - o * o))
    need.angle = Math.max(need.angle, d / Math.max(arm, 0.07 * rest.leg))
  }
}

/** Turns a bone so that the way to `end` goes outward. */
function outward(p: Pose, bone: number, from: Float32Array, to: Float32Array, side: number, angle: number): void {
  // the axis square to the limb and to outward
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const dz = to[2] - from[2]
  const ox = L[0] * side
  const oz = L[1] * side
  let x = dy * oz
  let y = dz * ox - dx * oz
  let z = -dy * ox
  const l = Math.sqrt(x * x + y * y + z * z)
  if (l < 1e-4) return
  x /= l
  y /= l
  z /= l
  turnBone(p, bone, x, y, z, angle)
}

// Only this arm changed since the previous joint measurement. The other
// side is already eased, and still contributes to the width of the chest.
function refreshArm(p: Pose, rest: RigRest, loose: number, i: number): void {
  // Each arm occupies a contiguous run from clavicle through hand.
  const first = (i === 0 ? BONE.clavL : BONE.clavR) * 4
  const end = (ARMS[i].hand + 1) * 4
  for (let k = first; k < end; k++) EASED.rot[k] = p.rot[k]
  easeArms(EASED.rot, rest, loose, i)
  placeJoints(J, EASED, rest, FINGER_START)
}

/** The arms of one body: how far out they are held now. */
export class Clearance {
  /** left shoulder, left elbow, right shoulder, right elbow (radians) */
  readonly held = new Float64Array(4)
  /** what of an arm was still in the trunk after the last `keep` (m; 0 = clear) */
  left = 0

  reset(): void {
    this.held.fill(0)
    this.left = 0
  }

  /** Changes `p` in place; `loose` as the graph has it (the arms are judged as they go onto the bones). `k`: 0..1, how much
   *  of it is wanted; `swing`: 0..1, how much the skirt swings now. True when something was changed. */
  keep(p: Pose, rest: RigRest, loose: number, dt: number, k = 1, swing = 0): boolean {
    const { held } = this
    const back = Math.exp(-dt / (PUSH.back / 3))
    this.left = 0
    if (k <= 0) {
      held.fill(0)
      return false
    }
    thin = ((1 - Math.min(1, k)) * 0.18 - Math.min(1, swing) * TRUNK.swing) * rest.leg
    let changed = false
    copyPose(EASED, p)
    easeArms(EASED.rot, rest, loose)
    placeJoints(J, EASED, rest, FINGER_START)
    arms: for (let i = 0; i < ARMS.length; i++) {
      const { arm, fore, hand, side } = ARMS[i]
      // first where it was held, a little further back
      for (let part = 0; part < 2; part++) {
        const h = i * 2 + part
        held[h] = held[h] * back < 1e-3 ? 0 : held[h] * back
        if (!held[h]) continue
        const bone = part ? fore : arm
        across(1)
        outward(p, bone, joint(A, bone), joint(B, part ? hand : fore), side, held[h])
        changed = true
        refreshArm(p, rest, loose, i)
      }
      for (let n = 0; n < PUSH.rounds; n++) {
        const s = joint(A, arm)
        const e = joint(B, fore)
        need.far = need.angle = 0
        measure(rest, s, s, e, UPPER, side)
        const upper = need.angle
        const far = need.far
        below(rest, fore, hand, side, joint(A, arm))
        const whole = need.angle
        if (Math.max(far, need.far) <= PUSH.done * rest.leg) {
          if (n === 0) continue arms
          break
        }
        const a = Math.min(Math.max(upper, whole * PUSH.share), PUSH.most[0] - held[i * 2])
        if (a > 1e-4) {
          across(1)
          outward(p, arm, joint(A, arm), joint(B, fore), side, a)
          held[i * 2] += a
          refreshArm(p, rest, loose, i)
        }
        below(rest, fore, hand, side, joint(A, fore))
        const b = Math.min(need.angle, PUSH.most[1] - held[i * 2 + 1])
        if (b > 1e-4) {
          across(1)
          outward(p, fore, joint(A, fore), joint(B, hand), side, b)
          held[i * 2 + 1] += b
          refreshArm(p, rest, loose, i)
        }
        changed = true
      }
      this.left = Math.max(this.left, deepest(rest, i as 0 | 1))
    }
    return changed
  }
}

const MID = [boneIndex('middle_01_l'), boneIndex('middle_01_r')] as const
const E = new Float32Array(3)
const W = new Float32Array(3)
const K = new Float32Array(3)

/** The middle knuckle, where the hand's own turn puts it. */
function knuckles(rest: RigRest, hand: number): Float32Array {
  const m = hand === BONE.handL ? MID[0] : MID[1]
  const o = rest.offset
  const q = J.turn
  const i = hand * 4
  const x = o[m * 3]
  const y = o[m * 3 + 1]
  const z = o[m * 3 + 2]
  const tx = 2 * (q[i + 1] * z - q[i + 2] * y)
  const ty = 2 * (q[i + 2] * x - q[i] * z)
  const tz = 2 * (q[i] * y - q[i + 1] * x)
  K[0] = P[hand * 3] + x + q[i + 3] * tx + q[i + 1] * tz - q[i + 2] * ty
  K[1] = P[hand * 3 + 1] + y + q[i + 3] * ty + q[i + 2] * tx - q[i] * tz
  K[2] = P[hand * 3 + 2] + z + q[i + 3] * tz + q[i] * ty - q[i + 1] * tx
  return K
}

/** Forearm and hand, about `pivot`. */
function below(rest: RigRest, fore: number, hand: number, side: number, pivot: Float32Array): void {
  need.far = need.angle = 0
  measure(rest, pivot, joint(E, fore), joint(W, hand), LOWER, side)
  measure(rest, pivot, W, knuckles(rest, hand), HAND, side)
}

/** How deep an arm (0 = left, 1 = right) of a pose as it is shown is in the trunk (m; 0 = clear), for checks. */
export function armDepth(p: Pose, rest: RigRest, arm: 0 | 1): number {
  placeJoints(J, p, rest, FINGER_START)
  return deepest(rest, arm)
}

function deepest(rest: RigRest, i: 0 | 1): number {
  const { arm, fore, hand, side } = ARMS[i]
  const was = thin
  // (the air between them is not cloth)
  thin = TRUNK.air * rest.leg
  joint(A, arm)
  below(rest, fore, hand, side, A)
  const { far } = need
  need.far = 0
  measure(rest, A, A, joint(E, fore), UPPER, side)
  thin = was
  return Math.max(far, need.far)
}
