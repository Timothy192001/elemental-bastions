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
/** along the upper arm; along the forearm; past the wrist toward the knuckles (2 = the fingertips) */
const UPPER = [0.55, 0.8, 1]
const LOWER = [0.2, 0.45, 0.7, 1]
const HAND = [0.6, 1.2, 1.9]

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
  const at = (l: number, r: number, k: number): number => P[l * 3 + k] - P[r * 3 + k]
  const x = at(BONE.thighL, BONE.thighR, 0) * (1 - high) + at(BONE.armL, BONE.armR, 0) * high
  const z = at(BONE.thighL, BONE.thighR, 2) * (1 - high) + at(BONE.armL, BONE.armR, 2) * high
  const l = Math.hypot(x, z) || 1
  L[0] = x / l
  L[1] = z / l
}

/** How deep a point with that thickness is in the trunk, sideways (m; below 0: that much is between them, at most 1). */
function depth(rest: RigRest, x: number, y: number, z: number, side: number, thick: number): number {
  const { leg } = rest
  const hip = BONE.pelvis * 3
  const up = P[BONE.spine3 * 3 + 1] - P[hip + 1]
  const u = Math.max(0, (y - P[hip + 1]) / (up || 1))
  // the trunk's middle at that height: along the back, and straight down under the hips
  const [a, b, k] = u < 1 ? [BONE.pelvis, BONE.spine3, u] : [BONE.spine3, BONE.neck, Math.min(1, (y - P[BONE.spine3 * 3 + 1]) / Math.max(0.05, P[BONE.neck * 3 + 1] - P[BONE.spine3 * 3 + 1]))]
  const cx = P[a * 3] + (P[b * 3] - P[a * 3]) * k
  const cz = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * k
  across(Math.min(1, u))
  const dx = x - cx
  const dz = z - cz
  const out = (dx * L[0] + dz * L[1]) * side
  const fore = (dz * L[0] - dx * L[1]) / leg - TRUNK.ahead
  const w = halfWidth((y - P[hip + 1]) / leg, fore)
  // (somewhere near its front and back the thickness goes the same way as the width)
  return w > 0 ? (w + thick * Math.min(1, w / 0.1)) * leg - out : -1
}

/** Measures points of a stretch from `from` toward `to` that turns about `pivot`. */
function measure(rest: RigRest, pivot: Float32Array, from: Float32Array, to: Float32Array, at: readonly number[], side: number, thick: number, thicker: number): void {
  for (const u of at) {
    for (let k = 0; k < 3; k++) T[k] = from[k] + (to[k] - from[k]) * u
    const d = depth(rest, T[0], T[1], T[2], side, thick + (thicker - thick) * Math.min(1, u)) + TRUNK.air * rest.leg - thin
    if (d <= 0) continue
    need.far = Math.max(need.far, d)
    // (only what lies square to "outward" turns outward)
    const o = ((T[0] - pivot[0]) * L[0] + (T[2] - pivot[2]) * L[1]) * side
    const r = Math.hypot(T[0] - pivot[0], T[1] - pivot[1], T[2] - pivot[2])
    const arm = Math.sqrt(Math.max(0, r * r - o * o))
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
  const l = Math.hypot(x, y, z)
  if (l < 1e-4) return
  x /= l
  y /= l
  z /= l
  turnBone(p, bone, x, y, z, angle)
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
    const show = (): void => {
      copyPose(EASED, p)
      easeArms(EASED.rot, rest, loose)
      placeJoints(J, EASED, rest, FINGER_START)
    }
    show()
    ARMS.forEach(({ arm, fore, hand, side }, i) => {
      // first where it was held, a little further back
      for (let part = 0; part < 2; part++) {
        const h = i * 2 + part
        held[h] = held[h] * back < 1e-3 ? 0 : held[h] * back
        if (!held[h]) continue
        const bone = part ? fore : arm
        across(1)
        outward(p, bone, joint(A, bone), joint(B, part ? hand : fore), side, held[h])
        changed = true
        show()
      }
      for (let n = 0; n < PUSH.rounds; n++) {
        const s = joint(A, arm)
        const e = joint(B, fore)
        need.far = need.angle = 0
        measure(rest, s, s, e, UPPER, side, TRUNK.arm, TRUNK.elbow)
        const upper = need.angle
        const far = need.far
        below(rest, fore, hand, side, joint(A, arm))
        const whole = need.angle
        if (Math.max(far, need.far) <= PUSH.done * rest.leg) {
          if (n === 0) return
          break
        }
        const a = Math.min(Math.max(upper, whole * PUSH.share), PUSH.most[0] - held[i * 2])
        if (a > 1e-4) {
          across(1)
          outward(p, arm, joint(A, arm), joint(B, fore), side, a)
          held[i * 2] += a
          show()
        }
        below(rest, fore, hand, side, joint(A, fore))
        const b = Math.min(need.angle, PUSH.most[1] - held[i * 2 + 1])
        if (b > 1e-4) {
          across(1)
          outward(p, fore, joint(A, fore), joint(B, hand), side, b)
          held[i * 2 + 1] += b
          show()
        }
        changed = true
      }
      this.left = Math.max(this.left, deepest(rest, i as 0 | 1))
    })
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
  const [x, y, z] = [o[m * 3], o[m * 3 + 1], o[m * 3 + 2]]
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
  measure(rest, pivot, joint(E, fore), joint(W, hand), LOWER, side, TRUNK.elbow, TRUNK.wrist)
  measure(rest, pivot, W, knuckles(rest, hand), HAND, side, TRUNK.hand, TRUNK.hand)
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
  measure(rest, A, A, joint(E, fore), UPPER, side, TRUNK.arm, TRUNK.elbow)
  thin = was
  return Math.max(far, need.far)
}
