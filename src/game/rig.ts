// A runtime rig for the static samurai GLBs.
//
// The four captain models share one mesh (same vertices, different textures), centered at the
// origin, about 1.9 tall, facing +z, arms hanging at the sides, katana behind the +x hip. They ship
// with no skeleton, so this module invents one: a handful of joints plus per-vertex skin weights
// worked out from where each vertex sits. It has no three.js imports so the maths can be tested in
// plain node. samurai.ts turns these numbers into Bones and a SkinnedMesh.

export const BONE_COUNT = 7

// Bone indices. "N" is the -x side of the model, "P" is the +x side (the sword side).
export const HIPS = 0
export const THIGH_N = 1
export const SHIN_N = 2
export const THIGH_P = 3
export const SHIN_P = 4
export const ARM_N = 5
export const ARM_P = 6

export interface JointDef {
  name: string
  parent: number
  // Joint position in the model's own (unscaled) space.
  pos: [number, number, number]
}

const HIP_Y = -0.3
const KNEE_Y = -0.62
// Hip joint to knee joint.
const THIGH_LENGTH = HIP_Y - KNEE_Y
const LEG_X = 0.18
const SHOULDER_X = 0.27
const SHOULDER_Y = 0.42

export const JOINTS: readonly JointDef[] = [
  { name: 'hips', parent: -1, pos: [0, HIP_Y, 0] },
  { name: 'thighN', parent: HIPS, pos: [-LEG_X, HIP_Y, 0] },
  { name: 'shinN', parent: THIGH_N, pos: [-LEG_X, KNEE_Y, 0] },
  { name: 'thighP', parent: HIPS, pos: [LEG_X, HIP_Y, 0] },
  { name: 'shinP', parent: THIGH_P, pos: [LEG_X, KNEE_Y, 0] },
  { name: 'armN', parent: HIPS, pos: [-SHOULDER_X, SHOULDER_Y, 0] },
  { name: 'armP', parent: HIPS, pos: [SHOULDER_X, SHOULDER_Y, 0] },
]

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

// 0 at `from`, 1 at `to`, smooth between. Works in either direction (from > to is fine).
export function smooth(from: number, to: number, v: number): number {
  const t = clamp01((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}

export interface Skin {
  // Four bone indices per vertex.
  indices: Uint16Array
  // Four weights per vertex, summing to 1.
  weights: Float32Array
}

// positions is a flat xyz array in the model's own space.
export function computeSkin(positions: ArrayLike<number>): Skin {
  const n = Math.floor(positions.length / 3)
  const indices = new Uint16Array(n * 4)
  const weights = new Float32Array(n * 4)
  const w = new Float32Array(BONE_COUNT)

  for (let i = 0; i < n; i++) {
    const x = positions[i * 3]
    const y = positions[i * 3 + 1]
    const z = positions[i * 3 + 2]
    const ax = Math.abs(x)
    w.fill(0)

    // Arms: the band outside the torso, between the shoulder pads and the hands. The katana
    // sticks out behind the +x hip, so anything far back is left on the body.
    let arm = smooth(0.205, 0.245, ax) * smooth(-0.24, -0.18, y) * smooth(0.58, 0.5, y)
    arm *= smooth(-0.22, -0.14, z)

    // Legs: ramp in below the belt, split down the middle, and bend at the knee. Out past the
    // thighs (above the feet) is only the katana, which stays with the hips.
    let leg = smooth(-0.16, -0.36, y)
    if (y > -0.55) leg *= smooth(0.37, 0.31, ax)
    leg *= 1 - arm
    const side = smooth(-0.07, 0.07, x)
    const shin = smooth(-0.58, -0.68, y)

    w[THIGH_N] = leg * (1 - side) * (1 - shin)
    w[SHIN_N] = leg * (1 - side) * shin
    w[THIGH_P] = leg * side * (1 - shin)
    w[SHIN_P] = leg * side * shin
    if (x < 0) w[ARM_N] = arm
    else w[ARM_P] = arm
    w[HIPS] = Math.max(0, 1 - leg - arm)

    // Keep the four strongest influences.
    const order = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => w[b] - w[a])
    let sum = 0
    for (let k = 0; k < 4; k++) sum += w[order[k]]
    for (let k = 0; k < 4; k++) {
      indices[i * 4 + k] = order[k]
      weights[i * 4 + k] = sum > 0 ? w[order[k]] / sum : k === 0 ? 1 : 0
    }
  }
  return { indices, weights }
}

export interface RigPose {
  // Rotation about the x axis, in radians, for each bone. Negative swings the limb forward (+z).
  rot: Float32Array
  // Extra rotation of the sword arm about z, so a chop can swing out and across.
  armPZ: number
  // How far the body drops from its standing height (model units, positive is down).
  dip: number
}

export function makePose(): RigPose {
  return { rot: new Float32Array(BONE_COUNT), armPZ: 0, dip: 0 }
}

const STRIDE_HIP = 0.66
const STRIDE_KNEE = 0.95
const STRIDE_ARM = 0.4

// phase: the walk phase in radians, one full cycle is two steps. stride: 0 (standing) to 1 (full
// run). swing01: 0..1 progress through a strike, or 0 when not striking.
export function walkPose(phase: number, stride: number, swing01: number, out: RigPose): RigPose {
  const s = clamp01(stride)
  const rot = out.rot
  rot.fill(0)

  // sw > 0 means the +x leg is forward and the -x leg is back.
  const sw = Math.sin(phase) * s
  rot[THIGH_P] = -STRIDE_HIP * sw
  rot[THIGH_N] = STRIDE_HIP * sw

  // The knee folds while a leg is swinging forward, and stays a touch soft while it plants.
  rot[SHIN_P] = (Math.max(0, Math.cos(phase)) * STRIDE_KNEE + 0.12) * s
  rot[SHIN_N] = (Math.max(0, -Math.cos(phase)) * STRIDE_KNEE + 0.12) * s

  // Arms counter-swing against the leg on their own side.
  rot[ARM_P] = STRIDE_ARM * sw
  rot[ARM_N] = -STRIDE_ARM * sw

  out.armPZ = 0
  // Double-support dips the body, passing lifts it.
  out.dip = Math.abs(Math.sin(phase)) * 0.045 * s

  const t = clamp01(swing01)
  if (t > 0) {
    // Raise the sword arm overhead, chop down and across, then settle. Same beats as the
    // tailored figure's blade swing in samurai.ts.
    let raise: number
    let across: number
    if (t < 0.22) {
      const u = t / 0.22
      raise = -0.2 + (-2.3 + 0.2) * u
      across = 0.1 * u
    } else if (t < 0.58) {
      const u = (t - 0.22) / 0.36
      raise = -2.3 + (-0.15 + 2.3) * u
      across = 0.1 - 0.5 * u
    } else {
      const u = (t - 0.58) / 0.42
      raise = -0.15 + (-0.2 + 0.15) * u
      across = -0.4 + 0.4 * u
    }
    const env = smooth(0, 0.1, t) * smooth(1, 0.88, t)
    rot[ARM_P] = rot[ARM_P] * (1 - env) + raise * env
    out.armPZ = across * env
    // Off hand comes forward a little to guide the chop.
    rot[ARM_N] = rot[ARM_N] * (1 - env) + -0.55 * env
  }
  return out
}

// How the body is moving through the air, from game.ts / move.ts. All zero means "on the ground,
// nothing special", and applyMotion then leaves the walk pose alone.
export interface MotionPose {
  // 0..1: knees pulled up (jumping, flipping, rolling).
  tuck: number
  // 0..1: knees bending to soak up a landing.
  land: number
  // 0..1: leaning into an air dash, arms swept back.
  dash: number
  // 0..1: sword held across the body to block.
  guard: number
  // A combo hit in progress (null = none): its kind, progress 0..1, and when in it the blade lands.
  strike: StrikeKind | null
  strike01: number
  strikeImpact: number
}

// Whole-body parts of a strike, applied by samurai.ts to the figure's body group (radians).
export interface StrikeBody {
  // Turn about the vertical axis (shoulders into the cut), a full spin, and a forward lean.
  twist: number
  spin: number
  lean: number
}

export function makeStrikeBody(): StrikeBody {
  return { twist: 0, spin: 0, lean: 0 }
}

export type StrikeKind =
  | 'overhead'
  | 'diagonal'
  | 'reverse'
  | 'horizontal'
  | 'backhand'
  | 'thrust'
  | 'rising'
  | 'slam'
  | 'spin'
  | 'sweep'

interface StrikeShape {
  // Sword arm (x rotation, across rotation) and off arm, at the top of the wind-up and at the end of
  // the follow-through.
  wind: readonly [number, number, number]
  follow: readonly [number, number, number]
  twist: readonly [number, number]
  dip: number
  lean: number
  spin: boolean
}

function shape(
  wind: readonly [number, number, number],
  follow: readonly [number, number, number],
  twist: readonly [number, number],
  dip: number,
  lean: number,
  spin = false,
): StrikeShape {
  return { wind, follow, twist, dip, lean, spin }
}

// Arm x: negative raises the arm forward and up (-2.3 is overhead). Across: positive swings out to
// the sword side, negative across the body.
export const STRIKE_SHAPES: Record<StrikeKind, StrikeShape> = {
  overhead: shape([-2.5, 0.1, -0.6], [-0.15, -0.35, -0.5], [0.1, 0.25], 0.06, 0.1),
  diagonal: shape([-2.1, 0.75, -0.5], [-0.35, -0.75, -0.3], [0.35, -0.45], 0.04, 0.08),
  reverse: shape([-0.7, -0.85, -0.3], [-2.0, 0.7, -0.6], [-0.4, 0.4], 0.03, 0.06),
  horizontal: shape([-1.35, 1.0, -0.4], [-1.35, -1.05, -0.5], [0.6, -0.7], 0.05, 0.05),
  backhand: shape([-1.3, -1.0, -0.5], [-1.3, 1.0, -0.3], [-0.6, 0.7], 0.05, 0.05),
  thrust: shape([0.35, 0.15, -0.8], [-1.55, 0, 0.3], [0.3, -0.1], 0.08, 0.14),
  rising: shape([0.3, -0.35, -0.3], [-2.7, 0.3, -0.9], [-0.3, 0.3], 0, -0.1),
  slam: shape([-2.9, 0, -2.6], [-0.05, 0, -0.4], [0, 0], 0.17, 0.16),
  spin: shape([-1.2, 1.0, 0.6], [-1.3, -0.9, 0.6], [0.5, -0.5], 0.05, 0.05, true),
  sweep: shape([-0.5, 1.1, -0.2], [-0.4, -1.15, 0.5], [0.9, -0.9], 0.15, 0.12),
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

// rest -> wind-up -> follow-through -> back to rest.
function arc(rest: number, wind: number, follow: number, a: number, b: number, r: number): number {
  return lerp(lerp(lerp(rest, wind, a), follow, b), rest, r)
}

/**
 * Pose a combo hit over the current pose. u: 0..1 through the hit; impact: 0..1, when the blade
 * lands. The arms start and end on whatever the walk pose had, so a hit blends in and out.
 */
export function strikePose(kind: StrikeKind, u: number, impact: number, out: RigPose, body: StrikeBody): void {
  const sh = STRIKE_SHAPES[kind]
  const t = clamp01(u)
  const windEnd = impact * 0.7
  const a = smooth(0, windEnd, t)
  const b = smooth(windEnd, Math.min(1, impact + 0.12), t)
  const r = smooth(0.72, 1, t)
  const rot = out.rot
  rot[ARM_P] = arc(rot[ARM_P], sh.wind[0], sh.follow[0], a, b, r)
  out.armPZ = arc(out.armPZ, sh.wind[1], sh.follow[1], a, b, r)
  rot[ARM_N] = arc(rot[ARM_N], sh.wind[2], sh.follow[2], a, b, r)
  const bell = b * (1 - r)
  out.dip += sh.dip * bell
  body.twist = arc(0, sh.twist[0], sh.twist[1], a, b, r)
  body.lean = sh.lean * bell
  body.spin = sh.spin ? Math.PI * 2 * b : 0
}

export function makeMotion(): MotionPose {
  return { tuck: 0, land: 0, dash: 0, guard: 0, strike: null, strike01: 0, strikeImpact: 0.5 }
}

/**
 * Layer air, landing, guard and combo-strike shapes over a walk pose (call after walkPose). If body
 * is given it receives the strike's whole-body twist / spin / lean (zero when not striking).
 */
export function applyMotion(m: MotionPose, out: RigPose, body?: StrikeBody): RigPose {
  if (body) {
    body.twist = 0
    body.spin = 0
    body.lean = 0
  }
  const rot = out.rot
  const tuck = clamp01(m.tuck)
  const land = clamp01(m.land)
  const dash = clamp01(m.dash)
  // Air legs replace the stride; the arms keep whatever the swing asked for.
  const air = Math.max(tuck, dash)
  if (air > 0) {
    const keep = 1 - air
    // Slightly uneven knees read as a real jump rather than a seated pose.
    rot[THIGH_P] = rot[THIGH_P] * keep + (-1.25 * tuck - 0.35 * dash) * air
    rot[THIGH_N] = rot[THIGH_N] * keep + (-0.85 * tuck + 0.55 * dash) * air
    rot[SHIN_P] = rot[SHIN_P] * keep + (1.7 * tuck + 0.9 * dash) * air
    rot[SHIN_N] = rot[SHIN_N] * keep + (1.25 * tuck + 0.6 * dash) * air
    // Off arm out for balance; swept back in a dash.
    rot[ARM_N] = rot[ARM_N] * keep + (-0.45 * tuck + 0.9 * dash) * air
    if (out.armPZ === 0) rot[ARM_P] = rot[ARM_P] * keep + (-0.3 * tuck + 0.9 * dash) * air
    // Feet come up toward the body rather than the body dropping.
    out.dip = out.dip * keep
  }
  // Everything below lowers the hips; the knees then bend to match, so the feet stay planted.
  const dipBefore = out.dip
  const guard = clamp01(m.guard)
  if (guard > 0) {
    // Blade up and across in front of the chest, off hand braced on it, knees a touch soft.
    const keep = 1 - guard
    rot[ARM_P] = rot[ARM_P] * keep + -1.35 * guard
    out.armPZ = out.armPZ * keep + -0.55 * guard
    rot[ARM_N] = rot[ARM_N] * keep + -1.1 * guard
    out.dip += 0.04 * guard
  }
  if (m.strike) strikePose(m.strike, m.strike01, m.strikeImpact, out, body ?? scratchBody)
  // Landing: the hips drop and the knees take the weight.
  if (land > 0) out.dip += 0.12 * land
  if (air <= 0) plantFeet(out, out.dip - dipBefore)
  return out
}

/**
 * Bend the legs so the hips can drop by `crouch` (model units) with the feet still on the ground:
 * thighs swing forward by a and the knees fold back by the same a, so the shins stay upright and
 * the feet stay flat (there is no ankle joint to tilt them). Deep enough crouches run out of thigh;
 * past about 80° the rest is not absorbed.
 */
export function plantFeet(out: RigPose, crouch: number): void {
  if (crouch <= 0) return
  const a = Math.min(1.4, Math.acos(Math.max(-1, 1 - crouch / THIGH_LENGTH)))
  const rot = out.rot
  rot[THIGH_P] -= a
  rot[THIGH_N] -= a
  rot[SHIN_P] += a
  rot[SHIN_N] += a
}

/**
 * Turn for a roll or flip about a level axis through the body's middle, in the figure's own
 * (unrotated) frame. dirX/dirZ: the way the body travels (unit, local). angle: radians.
 * Writes the offset that keeps the pivot at `pivotY` above the feet.
 */
export function rollOffset(
  dirX: number,
  dirZ: number,
  angle: number,
  pivotY: number,
  out: { axisX: number; axisZ: number; x: number; y: number; z: number },
): void {
  // Spin axis is level and square to the travel direction, so the head goes the way you move.
  const ax = dirZ
  const az = -dirX
  const s = Math.sin(angle)
  const c = Math.cos(angle)
  out.axisX = ax
  out.axisZ = az
  out.x = az * pivotY * s
  out.y = pivotY * (1 - c)
  out.z = -ax * pivotY * s
}

// Throwaway target for strike body parts when the caller does not want them.
const scratchBody = makeStrikeBody()
