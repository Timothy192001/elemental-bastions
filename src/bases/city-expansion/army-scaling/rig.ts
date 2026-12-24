// The soldiers' skeleton and clips, solved once at load into rows of joint matrices the graphics card reads.
// Arms and legs are two-bone solved from where hands and feet go, so elbows and knees always fold the right
// way and never lock straight. Pure maths (three's vectors only). Metres; +y up, +z ahead, +x the left side.
import { Matrix4, Vector3 } from 'three'
import { clamp } from '../../core/index.ts'

export const BONE = {
  pelvis: 0, chest: 1, head: 2,
  upperL: 3, foreL: 4, handL: 5, upperR: 6, foreR: 7, handR: 8,
  thighL: 9, shinL: 10, footL: 11, thighR: 12, shinR: 13, footR: 14,
  weapon: 15, shield: 16, cape: 17,
} as const
export const BONES = 18

/** Joints of the bind pose: standing straight, arms hanging. The right side is mirrored. */
export const BODY = {
  pelvis: 0.98, chest: 1.12, neck: 1.54, cape: 1.47,
  shoulder: { x: 0.21, y: 1.455 }, elbow: 1.165, wrist: 0.91,
  /** From the wrist to the middle of the fist. */
  grip: 0.085,
  hip: { x: 0.095, y: 0.93 }, knee: 0.5, ankle: 0.09,
} as const
const UPPER = BODY.shoulder.y - BODY.elbow
const FORE = BODY.elbow - BODY.wrist
const THIGH = BODY.hip.y - BODY.knee
const SHIN = BODY.knee - BODY.ankle

export const CLIPS = ['attention', 'march', 'drill', 'lookout', 'patrol', 'lead', 'stride'] as const
export type ClipId = (typeof CLIPS)[number]
/** Frames a clip is baked at; every clip is a loop. */
export const FRAMES = 24
/** Metres one march or walk cycle covers, so boots stay where they are put. */
export const STRIDE = 1.15
/** Seconds one loop of a standing clip takes. */
export const CLIP_SECONDS: Readonly<Record<ClipId, number>> = {
  attention: 4.6, march: 1, drill: 2.3, lookout: 7.5, patrol: 1, lead: 5.4, stride: 1,
}
export const clipRow = (clip: ClipId): number => CLIPS.indexOf(clip) * FRAMES
/** The row after the last clip moves nothing: for poles and other still things. */
export const STILL_ROW = CLIPS.length * FRAMES
export const ROWS = STILL_ROW + 1

type V = [number, number, number]
interface Pose {
  pelvis: V
  /** Pitch (forward), yaw (left), roll, in radians. */
  pelvisTurn: V
  chestTurn: V
  headTurn: V
  /** Middle of each fist, and which way each elbow points. */
  handL: V
  handR: V
  elbowL: V
  elbowR: V
  /** Ankles, with the foot's pitch (toe down is positive) and yaw. */
  footL: V
  footR: V
  pitchL: number
  pitchR: number
  /** The weapon's long axis, held by one hand. */
  weapon: { hand: 'L' | 'R'; axis: V }
  /** The shield's face, held by the left hand. */
  shield: V
  cape: number
}

const TAU = Math.PI * 2
const sin = (t: number): number => Math.sin(t * TAU)
const cos = (t: number): number => Math.cos(t * TAU)
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const mixV = (a: V, b: V, k: number): V => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]

function standing(): Pose {
  return {
    pelvis: [0, 0.965, 0], pelvisTurn: [0, 0, 0], chestTurn: [0, 0, 0], headTurn: [0, 0, 0],
    handL: [0.31, 1.0, 0.2], handR: [-0.37, 1.13, 0.2], elbowL: [0.5, -0.45, -0.8], elbowR: [-0.5, -0.45, -0.8],
    footL: [0.115, BODY.ankle, 0.01], footR: [-0.115, BODY.ankle, -0.01], pitchL: 0, pitchR: 0,
    weapon: { hand: 'R', axis: [0, 1, 0] }, shield: [0.12, 0, 1], cape: 0,
  }
}

/** One foot of a walk: on the ground, moving back exactly as fast as the body goes ahead, then swung through. */
const STANCE = 0.55
function step(t: number, lift: number): { z: number; y: number; pitch: number } {
  const u = ((t % 1) + 1) % 1
  const reach = (STRIDE * STANCE) / 2
  if (u < STANCE) {
    const heel = 0.26 * (1 - smooth(0, 0.12, u))
    // The heel leaves the ground before the toe: the ankle rises over the ball of the foot.
    const off = smooth(STANCE - 0.2, STANCE, u) * 0.62
    return { z: reach - STRIDE * u, y: Math.sin(off) * 0.12 + Math.sin(heel) * 0.045, pitch: off - heel }
  }
  const s = (u - STANCE) / (1 - STANCE)
  const go = s * s * (3 - 2 * s)
  // Carries on backward for a moment before it swings, as a leg does.
  const z = mix(-reach, reach, go) - 0.05 * Math.sin(s * Math.PI) * (1 - s)
  return {
    z,
    y: mix(Math.sin(0.62) * 0.12, Math.sin(0.26) * 0.045, s) + Math.sin(s * Math.PI) * lift,
    pitch: mix(0.62, -0.26, smooth(0, 0.8, s)),
  }
}

function walk(t: number, lift: number): Pose {
  const p = standing()
  const l = step(t, lift)
  const r = step(t + 0.5, lift)
  p.footL = [0.085, BODY.ankle + l.y, l.z]
  p.footR = [-0.085, BODY.ankle + r.y, r.z]
  p.pitchL = l.pitch
  p.pitchR = r.pitch
  // Lowest as a heel lands, highest passing over the standing leg, shifted over that leg.
  p.pelvis = [0.022 * sin(t - 0.05), 0.94 - 0.022 * Math.cos((t - 0.05) * 2 * TAU), 0.015]
  const swing = cos(t)
  p.pelvisTurn = [0.03, -0.09 * swing, 0.03 * sin(t)]
  p.chestTurn = [0.045, 0.1 * swing, -0.015 * sin(t)]
  p.headTurn = [-0.03, 0, 0]
  p.cape = 0.2 + 0.05 * Math.cos(t * 2 * TAU)
  return p
}

export function poseAt(clip: ClipId, t: number): Pose {
  const breath = sin(t)
  switch (clip) {
    case 'attention': {
      const p = standing()
      p.pelvis = [0.004 * sin(t), 0.965 + 0.002 * breath, 0]
      p.chestTurn = [-0.02 - 0.012 * breath, 0, 0]
      p.headTurn = [0.01 * breath, 0.05 * sin(t), 0]
      p.handL = [0.31, 1.0 + 0.004 * breath, 0.2]
      return p
    }
    case 'march': {
      const p = walk(t, 0.1)
      const up = -0.012 * Math.cos(t * 2 * TAU)
      p.handR = [-0.36, 1.19 + up, 0.17 + 0.012 * cos(t)]
      p.weapon.axis = [0.01 * sin(t), 1, -0.06 + 0.012 * sin(t)]
      p.handL = [0.33, 1.02 + up, 0.17 - 0.03 * cos(t)]
      p.shield = [0.25, 0, 1]
      return p
    }
    case 'drill': {
      // Guard, a step and a thrust from the hip, held, and back to guard.
      const go = smooth(0.18, 0.32, t) * (1 - smooth(0.48, 0.78, t))
      const wind = smooth(0.02, 0.16, t) * (1 - smooth(0.18, 0.26, t))
      const p = standing()
      p.pelvis = [0, mix(0.88, 0.8, go), mix(-0.04, 0.17, go) - 0.04 * wind]
      p.pelvisTurn = [mix(0.02, 0.1, go), mix(-0.4, 0.06, go), 0]
      p.chestTurn = [mix(0.06, 0.16, go), mix(-0.25, 0.3, go) - 0.12 * wind, 0]
      p.headTurn = [-0.08, mix(0.5, -0.3, go), 0]
      const lift = Math.sin(Math.PI * smooth(0.18, 0.31, t)) * 0.07 + Math.sin(Math.PI * smooth(0.5, 0.74, t)) * 0.06
      p.footL = [0.12, BODY.ankle + lift, mix(0.2, 0.52, go)]
      p.footR = [-0.15, BODY.ankle + 0.03 * go, -0.28]
      p.pitchR = 0.24 * go
      p.handR = mixV([-0.35, 0.97, -0.06 - 0.09 * wind], [-0.2, 1.24, 0.54], go)
      p.weapon.axis = [mix(0.04, 0.02, go), mix(0.1, 0.03, go), 1]
      p.elbowR = [-0.55, -0.1, -0.9]
      p.handL = mixV([0.17, 1.2, 0.36], [0.3, 1.16, 0.5], go)
      p.elbowL = [0.75, -0.6, -0.2]
      p.shield = [mix(0.1, 0.5, go), 0.04, 1]
      p.cape = 0.12 * go
      return p
    }
    case 'lookout': {
      const p = standing()
      const look = smooth(0.08, 0.24, t) - 2 * smooth(0.45, 0.62, t) + smooth(0.86, 0.99, t)
      p.pelvis = [0.03 * sin(t), 0.955, 0]
      p.pelvisTurn = [0, 0.1 * look, 0.02 * sin(t)]
      p.chestTurn = [0.03 - 0.01 * Math.sin(t * 3 * TAU), 0.18 * look, 0]
      p.headTurn = [0.07, 0.48 * look, 0]
      p.footL = [0.15, BODY.ankle, 0.09]
      p.footR = [-0.13, BODY.ankle, -0.05]
      p.weapon = { hand: 'L', axis: [-0.25, 1, 0.25] }
      p.handL = [0.3 + 0.03 * look, 1.0, 0.24 - 0.02 * look]
      p.handR = [-0.25 + 0.03 * look, 1.04, 0.17 + 0.03 * look]
      p.elbowR = [-0.8, -0.3, -0.6]
      return p
    }
    case 'patrol': {
      const p = walk(t, 0.06)
      p.weapon = { hand: 'L', axis: [-0.12, 0.45, 1] }
      p.handL = [0.29, 0.96, 0.12 - 0.05 * cos(t)]
      p.handR = [-0.27, 0.99, 0.08 + 0.15 * cos(t)]
      p.elbowR = [-0.35, -0.3, -0.9]
      p.headTurn = [0, 0.16 * sin(t), 0]
      return p
    }
    case 'lead': {
      // Left hand on the pommel, right arm easy at the side.
      const p = standing()
      p.pelvis = [0.012 * sin(t), 0.962, 0]
      p.chestTurn = [-0.02 - 0.012 * Math.sin(t * 2 * TAU), 0.03 * sin(t), 0]
      p.headTurn = [0, 0.14 * sin(t), 0]
      p.footL = [0.15, BODY.ankle, 0.04]
      p.footR = [-0.14, BODY.ankle, -0.02]
      p.handL = [0.25, 1.03, 0.19]
      p.elbowL = [0.75, -0.25, -0.75]
      p.handR = [-0.31, 0.89, 0.13]
      p.elbowR = [-0.45, -0.1, -0.9]
      p.cape = 0.03 + 0.02 * sin(t)
      return p
    }
    case 'stride': {
      const p = walk(t, 0.07)
      p.handL = [0.27, 1.03, 0.17 - 0.02 * cos(t)]
      p.elbowL = [0.75, -0.25, -0.75]
      p.handR = [-0.29, 0.93, 0.09 + 0.19 * cos(t)]
      p.elbowR = [-0.35, -0.2, -0.95]
      return p
    }
  }
}

const v = (a: V): Vector3 => new Vector3(a[0], a[1], a[2])
const turned = (at: Vector3, r: V, bind: Vector3): Matrix4 => {
  const m = new Matrix4().makeRotationY(r[1])
    .multiply(new Matrix4().makeRotationX(r[0]))
    .multiply(new Matrix4().makeRotationZ(r[2]))
  return m.setPosition(at).multiply(new Matrix4().makeTranslation(-bind.x, -bind.y, -bind.z))
}

/** A bone whose length runs along `dir` (down in the bind pose), with `front` as near its +z as it goes. */
function along(at: Vector3, dir: Vector3, front: Vector3, bind: Vector3): Matrix4 {
  const y = dir.clone().normalize().negate()
  const z = front.clone().addScaledVector(y, -front.dot(y)).normalize()
  const x = new Vector3().crossVectors(y, z)
  return new Matrix4().makeBasis(x, y, z).setPosition(at)
    .multiply(new Matrix4().makeTranslation(-bind.x, -bind.y, -bind.z))
}

/** The middle joint of a two-part limb from `a` to `c`; `c` is pulled in where it is out of reach. */
export function solveLimb(a: Vector3, c: Vector3, l1: number, l2: number, pole: Vector3): Vector3 {
  const d = c.clone().sub(a)
  // Never past 98.8% of full length: at least 17 degrees of fold stay in every elbow and knee.
  const len = clamp(d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.988)
  d.normalize()
  c.copy(a).addScaledVector(d, len)
  const back = (l1 * l1 - l2 * l2 + len * len) / (2 * len)
  const out = Math.sqrt(Math.max(0, l1 * l1 - back * back))
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize()
  return a.clone().addScaledVector(d, back).addScaledVector(side, out)
}

export interface Solved {
  /** One matrix a bone, from the bind pose to the pose. */
  bones: Matrix4[]
  joints: Record<'shoulderL' | 'elbowL' | 'wristL' | 'shoulderR' | 'elbowR' | 'wristR' | 'hipL' | 'kneeL' | 'ankleL' | 'hipR' | 'kneeR' | 'ankleR', Vector3>
}

export function solvePose(p: Pose): Solved {
  const B = BODY
  const bones: Matrix4[] = Array.from({ length: BONES }, () => new Matrix4())
  const at = (x: number, y: number, z = 0): Vector3 => new Vector3(x, y, z)
  bones[BONE.pelvis] = turned(v(p.pelvis), p.pelvisTurn, at(0, B.pelvis))
  // The chest turns on its own, over the hips.
  const chestAt = at(0, B.chest).applyMatrix4(bones[BONE.pelvis])
  bones[BONE.chest] = turned(chestAt, p.chestTurn, at(0, B.chest))
  const chest = bones[BONE.chest]
  bones[BONE.head] = turned(at(0, B.neck).applyMatrix4(chest), [
    p.chestTurn[0] * 0.3 + p.headTurn[0], p.chestTurn[1] + p.headTurn[1], p.headTurn[2],
  ], at(0, B.neck))
  bones[BONE.cape] = turned(at(0, B.cape, -0.1).applyMatrix4(chest), [p.cape, p.chestTurn[1], 0], at(0, B.cape, -0.1))

  const arm = (s: 1 | -1, grip: V, pole: V, axis: Vector3 | null): Vector3[] => {
    const shoulder = at(s * B.shoulder.x, B.shoulder.y).applyMatrix4(chest)
    const fist = v(grip)
    const dir = fist.clone().sub(shoulder).normalize()
    let wrist = fist.clone()
    let elbow = shoulder.clone()
    for (let i = 0; i < 6; i++) {
      wrist = fist.clone().addScaledVector(dir, -B.grip)
      elbow = solveLimb(shoulder, wrist, UPPER, FORE, v(pole))
      dir.copy(wrist).sub(elbow).normalize()
    }
    const front = v(pole).negate()
    const [u, f, h] = s > 0 ? [BONE.upperL, BONE.foreL, BONE.handL] : [BONE.upperR, BONE.foreR, BONE.handR]
    bones[u] = along(shoulder, elbow.clone().sub(shoulder), front, at(s * B.shoulder.x, B.shoulder.y))
    bones[f] = along(elbow, dir, front, at(s * B.shoulder.x, B.elbow))
    bones[h] = along(wrist, dir, axis ?? front, at(s * B.shoulder.x, B.wrist))
    return [shoulder, elbow, wrist, wrist.clone().addScaledVector(dir, B.grip)]
  }
  const axis = v(p.weapon.axis).normalize()
  const L = arm(1, p.handL, p.elbowL, p.weapon.hand === 'L' ? axis : null)
  const R = arm(-1, p.handR, p.elbowR, p.weapon.hand === 'R' ? axis : null)
  const held = p.weapon.hand === 'L' ? L[3] : R[3]
  bones[BONE.weapon] = along(held, axis.clone().negate(), Math.abs(axis.y) > 0.8 ? at(0, 0, 1) : at(0, 1, 0), at(0, 0))
  const face = v(p.shield).normalize()
  bones[BONE.shield] = along(L[3], at(0, -1), face, at(0, 0))

  const leg = (s: 1 | -1, foot: V, pitch: number): Vector3[] => {
    const hip = at(s * B.hip.x, B.hip.y).applyMatrix4(bones[BONE.pelvis])
    const ankle = v(foot)
    const pole = at(s * 0.16, 0, 1)
    const knee = solveLimb(hip, ankle, THIGH, SHIN, pole)
    const [t, c, f] = s > 0 ? [BONE.thighL, BONE.shinL, BONE.footL] : [BONE.thighR, BONE.shinR, BONE.footR]
    bones[t] = along(hip, knee.clone().sub(hip), pole, at(s * B.hip.x, B.hip.y))
    bones[c] = along(knee, ankle.clone().sub(knee), pole, at(s * B.hip.x, B.knee))
    bones[f] = turned(ankle, [pitch, s * 0.12, 0], at(s * B.hip.x, B.ankle))
    return [hip, knee, ankle]
  }
  const legL = leg(1, p.footL, p.pitchL)
  const legR = leg(-1, p.footR, p.pitchR)
  return {
    bones,
    joints: {
      shoulderL: L[0], elbowL: L[1], wristL: L[2], shoulderR: R[0], elbowR: R[1], wristR: R[2],
      hipL: legL[0], kneeL: legL[1], ankleL: legL[2], hipR: legR[0], kneeR: legR[1], ankleR: legR[2],
    },
  }
}

/** How far a joint is folded, in degrees: 0 is a dead straight limb. */
export function foldOf(a: Vector3, mid: Vector3, c: Vector3): number {
  return (mid.clone().sub(a).angleTo(c.clone().sub(mid)) * 180) / Math.PI
}

let baked: Float32Array<ArrayBuffer> | null = null

/** Every clip's joint matrices: one row a frame, three RGBA texels a bone (the matrix's upper three rows). */
export function bakeClips(): Float32Array<ArrayBuffer> {
  if (baked) return baked
  const out = new Float32Array(ROWS * BONES * 12)
  CLIPS.forEach((clip, c) => {
    for (let f = 0; f < FRAMES; f++) {
      const { bones } = solvePose(poseAt(clip, f / FRAMES))
      bones.forEach((m, b) => {
        const e = m.elements
        const o = ((c * FRAMES + f) * BONES + b) * 12
        for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) out[o + r * 4 + k] = e[k * 4 + r]
      })
    }
  })
  for (let b = 0; b < BONES; b++) for (let r = 0; r < 3; r++) out[(STILL_ROW * BONES + b) * 12 + r * 5] = 1
  baked = out
  return out
}
