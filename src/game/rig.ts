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
