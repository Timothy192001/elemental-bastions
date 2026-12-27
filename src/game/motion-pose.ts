/**
 * Poses and how they are blended (100-clip motion library). A pose is every bone's local turn plus where the hips are;
 * the layers of motion-graph.ts are made of the four operations here: mix, layer (chest over running legs), add (a
 * flinch on top) and inertialise (one move flowing into the next). Pure, tested in motion-pose.test.ts.
 */
import { BONE, BONE_COUNT, MASK, PARENT, TWIN, type Mask, type RigRest } from './motion-rig.ts'
import { clamp, quatAngle, quatAxis, quatCopy, quatInvMul, quatMix, quatMul, quatMulInv, quatNormalize, quatTurn } from './motion-math.ts'

/**
 * `rot`: each bone's turn in its parent's space (x, y, z, w per bone of BONES; the root's entry is unused).
 * `hips`: the pelvis joint against its resting place, in leg lengths, in the figure's space (left, up, forward), so the
 * same pose sits as low on a tall body as on a short one.
 */
export interface Pose {
  rot: Float32Array
  hips: Float32Array
}

export function makePose(): Pose {
  const p = { rot: new Float32Array(BONE_COUNT * 4), hips: new Float32Array(3) }
  for (let i = 0; i < BONE_COUNT; i++) p.rot[i * 4 + 3] = 1
  return p
}

export function copyPose(o: Pose, a: Pose): Pose {
  o.rot.set(a.rot)
  o.hips.set(a.hips)
  return o
}

/** The rig's own resting pose. */
export function restPose(o: Pose, rest: RigRest): Pose {
  o.rot.set(rest.turn)
  o.hips.fill(0)
  return o
}

/** o = a moved `w` of the way to b, bone by bone (each share cut by the mask). `o` may be `a`. */
export function mixPose(o: Pose, a: Pose, b: Pose, w: number, mask?: Mask): Pose {
  if (w <= 0) return o === a ? o : copyPose(o, a)
  for (let i = 1; i < BONE_COUNT; i++) {
    const k = mask ? w * mask[i] : w
    if (k >= 0.9999) quatCopy(o.rot, i * 4, b.rot, i * 4)
    else if (k > 0) quatMix(o.rot, i * 4, a.rot, i * 4, b.rot, i * 4, k)
    else if (o !== a) quatCopy(o.rot, i * 4, a.rot, i * 4)
  }
  const h = mask ? w * mask[BONE.pelvis] : w
  for (let k = 0; k < 3; k++) o.hips[k] = a.hips[k] + (b.hips[k] - a.hips[k]) * h
  return o
}

/** Several poses averaged by weight (a blend tree's node). Weights need not add up to 1. */
export function blendPoses(o: Pose, poses: readonly Pose[], weights: readonly number[], count = poses.length): Pose {
  let sum = 0
  let any = false
  for (let n = 0; n < count; n++) {
    const w = weights[n]
    if (w <= 1e-4) continue
    sum += w
    if (!any) copyPose(o, poses[n])
    else mixPose(o, o, poses[n], w / sum)
    any = true
  }
  return o
}

// ---------------------------------------------------------------------------------------------- layers

const Q = new Float32Array(16)
const CHEST_A = new Float32Array(4)
const CHEST_B = new Float32Array(4)
const SPINE = [BONE.spine1, BONE.spine2, BONE.spine3]

/** The chest's turn in the space of `root`: the pelvis and the three spine bones on top of each other. */
export function chestTurn(o: Float32Array, i: number, p: Pose): void {
  quatCopy(o, i, p.rot, BONE.pelvis * 4)
  for (const b of SPINE) quatMul(o, i, o, i, p.rot, b * 4)
}

/** The furthest the chest may be twisted against the hips to keep a strike on line (radians). */
export const CHEST_TWIST = 1.15

/**
 * The upper body of `over` on the legs of `base`. The arms and spine take over's turns, and then the chest is brought to
 * where it points in `over`: a palm strike keeps its line while the hips under it sway, turn into a strafe or run
 * backwards. (Copying the spine's local turns alone would swing the strike with every step.)
 */
export function layerPose(o: Pose, base: Pose, over: Pose, w: number, mask: Mask = MASK.upper): Pose {
  if (w <= 1e-4) return o === base ? o : copyPose(o, base)
  chestTurn(CHEST_A, 0, base)
  chestTurn(CHEST_B, 0, over)
  mixPose(o, base, over, w, mask)
  quatMix(Q, 0, CHEST_A, 0, CHEST_B, 0, w) // where the chest should point
  chestTurn(Q, 4, o) // where it points now
  quatMulInv(Q, 8, Q, 0, Q, 4) // the turn still missing, in root space
  quatNormalize(Q, 8)
  const a = quatAngle(Q, 8)
  if (a < 1e-4) return o
  turnSpine(o, Q, 8, Math.min(1, CHEST_TWIST / a))
  return o
}

const T = new Float32Array(16)
/** Turn the chest by `share` of the root-space turn q, spread evenly up the three spine bones. */
export function turnSpine(o: Pose, q: Float32Array, j: number, share: number): void {
  // `part` applied three times is about `share` of q (small angles; the strike's line is what counts, not the maths)
  T[0] = T[1] = T[2] = 0
  T[3] = 1
  quatMix(T, 0, T, 0, q, j, clamp(share, 0, 1) / 3)
  // each bone: local' = inverse(parent) * part * parent * local
  quatCopy(T, 4, o.rot, BONE.pelvis * 4)
  for (const b of SPINE) {
    const at = b * 4
    quatMul(T, 8, T, 0, T, 4) // part * parent
    quatInvMul(T, 8, T, 4, T, 8) // inverse(parent) * part * parent
    quatMul(o.rot, at, T, 8, o.rot, at)
    quatNormalize(o.rot, at)
    quatMul(T, 4, T, 4, o.rot, at)
  }
}

/** Turn one bone about an axis of the figure's own space (x left, y up, z forward), leaving what hangs on it to follow. */
export function turnBone(p: Pose, bone: number, ax: number, ay: number, az: number, angle: number): void {
  if (Math.abs(angle) < 1e-5) return
  parentTurn(T, 4, p, bone)
  quatAxis(T, 0, ax, ay, az, angle)
  quatMul(T, 8, T, 0, T, 4)
  quatInvMul(T, 8, T, 4, T, 8)
  quatMul(p.rot, bone * 4, T, 8, p.rot, bone * 4)
  quatNormalize(p.rot, bone * 4)
}

/** `root`'s own turn: the rig stands z-up under it, so figure space = ROOT_TURN * root space. */
export const ROOT_TURN = new Float32Array([-Math.SQRT1_2, 0, 0, Math.SQRT1_2])

/** The turn of a bone's parent in the figure's own space. */
export function parentTurn(o: Float32Array, i: number, p: Pose, bone: number): void {
  const chain: number[] = CHAIN[bone]
  quatCopy(o, i, ROOT_TURN, 0)
  for (let k = 0; k < chain.length; k++) quatMul(o, i, o, i, p.rot, chain[k] * 4)
}
/** For each bone, its ancestors from the pelvis down to its parent. */
const CHAIN: number[][] = Array.from({ length: BONE_COUNT }, (_, b) => {
  const c: number[] = []
  for (let k = PARENT[b]; k > 0; k = PARENT[k]) c.unshift(k)
  return c
})

/** o = the change from `ref` to `a`, to be laid on another pose with addPose. */
export function diffPose(o: Pose, a: Pose, ref: Pose): Pose {
  for (let i = 1; i < BONE_COUNT; i++) quatInvMul(o.rot, i * 4, ref.rot, i * 4, a.rot, i * 4)
  for (let k = 0; k < 3; k++) o.hips[k] = a.hips[k] - ref.hips[k]
  return o
}

const ID = new Float32Array([0, 0, 0, 1])
const D = new Float32Array(4)
/** Lay a change (diffPose) on top of a pose. */
export function addPose(o: Pose, diff: Pose, w: number, mask?: Mask): Pose {
  if (Math.abs(w) <= 1e-4) return o
  for (let i = 1; i < BONE_COUNT; i++) {
    const k = mask ? w * mask[i] : w
    if (k <= 0) continue
    quatMix(D, 0, ID, 0, diff.rot, i * 4, k)
    quatMul(o.rot, i * 4, o.rot, i * 4, D, 0)
    quatNormalize(o.rot, i * 4)
  }
  const h = mask ? w * mask[BONE.pelvis] : w
  for (let k = 0; k < 3; k++) o.hips[k] += diff.hips[k] * h
  return o
}

/** The same pose with left and right swapped. `o` must not be `a`. */
export function mirrorPose(o: Pose, a: Pose): Pose {
  for (let i = 0; i < BONE_COUNT; i++) {
    const j = TWIN[i] * 4
    o.rot[i * 4] = a.rot[j]
    o.rot[i * 4 + 1] = -a.rot[j + 1]
    o.rot[i * 4 + 2] = -a.rot[j + 2]
    o.rot[i * 4 + 3] = a.rot[j + 3]
  }
  o.hips[0] = -a.hips[0]
  o.hips[1] = a.hips[1]
  o.hips[2] = a.hips[2]
  return o
}

// ---------------------------------------------------------------------------------------------- where the joints are

/** Every joint of a posed figure in its own space (metres): `pos` 3 per bone, `turn` 4 per bone. */
export interface Joints {
  pos: Float32Array
  turn: Float32Array
}
export function makeJoints(): Joints {
  return { pos: new Float32Array(BONE_COUNT * 3), turn: new Float32Array(BONE_COUNT * 4) }
}

/** Walk the skeleton: where each joint of `rest` stands in pose `p`. `upTo` cuts the walk short (FINGER_START skips the fingers). */
export function placeJoints(o: Joints, p: Pose, rest: RigRest, upTo = BONE_COUNT): Joints {
  quatCopy(o.turn, 0, ROOT_TURN, 0)
  o.pos[0] = o.pos[1] = o.pos[2] = 0
  for (let i = 1; i < upTo; i++) {
    const pa = PARENT[i]
    quatTurn(o.pos, i * 3, o.turn, pa * 4, rest.offset[i * 3], rest.offset[i * 3 + 1], rest.offset[i * 3 + 2])
    for (let k = 0; k < 3; k++) o.pos[i * 3 + k] += o.pos[pa * 3 + k]
    if (i === BONE.pelvis) for (let k = 0; k < 3; k++) o.pos[i * 3 + k] += p.hips[k] * rest.leg
    quatMul(o.turn, i * 4, o.turn, pa * 4, p.rot, i * 4)
  }
  return o
}

// ---------------------------------------------------------------------------------------------- inertialisation

/**
 * A new move starts at once and the old one's leftover (how far each bone still is from the new pose, and how fast it was
 * going) dies away on a quintic, after David Bollo's inertialisation (GDC 2018). Compared with a cross-fade nothing is
 * averaged: a punch cut into a step keeps the swing's momentum, no in-between pose goes limp, and only one clip is read.
 */
export class Inertia {
  /** the offsets still running */
  live = false
  private t = 0
  private readonly axis = new Float32Array(BONE_COUNT * 3)
  /** per bone and per hip axis: the quintic's six numbers and its own end time */
  private readonly c = new Float32Array((BONE_COUNT + 3) * 7)

  /**
   * `out` and `outPrev` are the last two poses shown, `dt` apart; `to` and `toPrev` the new source now and `dt` ago.
   * `seconds` is the longest any bone takes; `mask` (0..1) shortens it per bone, so arms can be on time while legs settle.
   */
  start(out: Pose, outPrev: Pose, to: Pose, toPrev: Pose, dt: number, seconds: number, mask?: Mask): void {
    this.t = 0
    this.live = seconds > 0
    const h = Math.max(1e-4, dt)
    for (let i = 1; i < BONE_COUNT; i++) {
      const at = i * 4
      quatMulInv(Q, 0, out.rot, at, to.rot, at)
      if (Q[3] < 0) for (let k = 0; k < 4; k++) Q[k] = -Q[k]
      const l = Math.sqrt(Q[0] * Q[0] + Q[1] * Q[1] + Q[2] * Q[2])
      quatMulInv(Q, 4, outPrev.rot, at, toPrev.rot, at)
      if (Q[7] < 0) for (let k = 4; k < 8; k++) Q[k] = -Q[k]
      let ax = 0
      let ay = 0
      let az = 0
      let x0 = 0
      let v0 = 0
      if (l > 1e-5) {
        ax = Q[0] / l
        ay = Q[1] / l
        az = Q[2] / l
        x0 = 2 * Math.atan2(l, Q[3])
        // the last step's offset, read about the same axis
        const p = 2 * Math.atan2(Q[4] * ax + Q[5] * ay + Q[6] * az, Q[7])
        v0 = (x0 - p) / h
      } else {
        // on the pose already but still moving through it: keep the motion
        const m = Math.sqrt(Q[4] * Q[4] + Q[5] * Q[5] + Q[6] * Q[6])
        if (m > 1e-5) {
          ax = -Q[4] / m
          ay = -Q[5] / m
          az = -Q[6] / m
          v0 = (2 * Math.atan2(m, Q[7])) / h
        }
      }
      this.axis[i * 3] = ax
      this.axis[i * 3 + 1] = ay
      this.axis[i * 3 + 2] = az
      this.fit(i, x0, v0, seconds * (mask ? Math.max(0.2, mask[i]) : 1))
    }
    for (let k = 0; k < 3; k++) {
      const x = out.hips[k] - to.hips[k]
      const p = outPrev.hips[k] - toPrev.hips[k]
      this.fit(BONE_COUNT + k, x, (x - p) / h, seconds)
    }
  }

  private fit(slot: number, x: number, v: number, time: number): void {
    const s = x < 0 ? -1 : 1
    const x0 = x * s
    // a wild last frame must not fling a limb round: at most a fast punch's own speed
    let v0 = clamp(v * s, -30, 12)
    let t1 = time
    if (v0 < 0 && x0 > 0) t1 = Math.min(t1, (-5 * x0) / v0) // already on its way: be there sooner, never past it
    t1 = Math.max(t1, 1 / 60)
    if (x0 === 0 && v0 < 0) v0 = 0
    const t2 = t1 * t1
    const a0 = Math.max(0, (-8 * v0 * t1 - 20 * x0) / t2)
    const o = slot * 7
    this.c[o] = (-(a0 * t2 + 6 * v0 * t1 + 12 * x0) / (2 * t2 * t2 * t1)) * s
    this.c[o + 1] = ((3 * a0 * t2 + 16 * v0 * t1 + 30 * x0) / (2 * t2 * t2)) * s
    this.c[o + 2] = (-(3 * a0 * t2 + 12 * v0 * t1 + 20 * x0) / (2 * t2 * t1)) * s
    this.c[o + 3] = (a0 / 2) * s
    this.c[o + 4] = v0 * s
    this.c[o + 5] = x0 * s
    this.c[o + 6] = t1
  }

  /** Move on by `dt` and lay what is left of the old move on the new pose. */
  apply(p: Pose, dt: number): void {
    if (!this.live) return
    this.t += dt
    const t = this.t
    const c = this.c
    let any = false
    // The last three slots are hip translations. Evaluate each offset here so
    // transitions don't box a return value and four rotation arguments per bone.
    for (let i = 1; i < BONE_COUNT + 3; i++) {
      const o = i * 7
      if (t >= c[o + 6]) continue
      const x = ((((c[o] * t + c[o + 1]) * t + c[o + 2]) * t + c[o + 3]) * t + c[o + 4]) * t + c[o + 5]
      if (x === 0) continue
      any = true
      if (i >= BONE_COUNT) {
        p.hips[i - BONE_COUNT] += x
        continue
      }
      const half = x / 2
      const sin = Math.sin(half)
      Q[0] = this.axis[i * 3] * sin
      Q[1] = this.axis[i * 3 + 1] * sin
      Q[2] = this.axis[i * 3 + 2] * sin
      Q[3] = Math.cos(half)
      quatMul(p.rot, i * 4, Q, 0, p.rot, i * 4)
    }
    this.live = any
  }

  clear(): void {
    this.live = false
  }
}
