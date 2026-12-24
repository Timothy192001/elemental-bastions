// How the watch stands, walks, salutes and drills: poses worked out once at load into rows of joint matrices the graphics
// card reads. Hands and feet are placed and elbows and knees follow, so no limb locks straight. Pure maths (three's vectors only).
// Metres; +y up, +z ahead, +x the soldier's left.
import { Matrix4, Vector3 } from 'three'
import { clamp } from '../../core/index.ts'
import { WATCH, type SoldierAction } from './cityWatch.ts'
import type { SoldierKind } from './gatehouseGuards.ts'

export const JOINT = {
  pelvis: 0, chest: 1, head: 2,
  armL: 3, foreL: 4, armR: 5, foreR: 6,
  thighL: 7, shinL: 8, footL: 9, thighR: 10, shinR: 11, footR: 12,
  /** What the left and the right hand hold, with its grip at 0,0,0. */
  heldL: 13, heldR: 14, cloak: 15,
} as const
export const JOINTS = 16

/** The bind pose: standing straight, arms hanging. */
export const FIGURE = {
  pelvis: 0.97, chest: 1.12, neck: 1.53, shoulder: { x: 0.205, y: 1.44 }, elbow: 1.155, fist: 0.83,
  hip: { x: 0.095, y: 0.92 }, knee: 0.5, ankle: 0.09,
} as const
const UPPER = FIGURE.shoulder.y - FIGURE.elbow
const FORE = FIGURE.elbow - FIGURE.fist
const THIGH = FIGURE.hip.y - FIGURE.knee
const SHIN = FIGURE.knee - FIGURE.ankle

export const FRAMES = 24
const KINDS: readonly SoldierKind[] = ['spear', 'guard', 'torch', 'banner', 'officer']
const ACTIONS: readonly SoldierAction[] = ['stand', 'salute', 'walk', 'walk-salute', 'brace', 'thrust']
/** Only the gate guards level their arms. */
const has = (k: SoldierKind, a: SoldierAction): boolean => k === 'guard' || (a !== 'brace' && a !== 'thrust')
const CLIPS = KINDS.flatMap((k) => ACTIONS.filter((a) => has(k, a)).map((a) => [k, a] as const))
const ROW = new Map(CLIPS.map(([k, a], i) => [`${k}/${a}`, i * FRAMES]))
export const ROWS = CLIPS.length * FRAMES

export const clipRow = (kind: SoldierKind, action: SoldierAction): number => ROW.get(`${kind}/${action}`) ?? ROW.get(`${kind}/stand`)!

type V = [number, number, number]
interface Pose {
  pelvis: V
  /** Pitch forward, yaw left, roll. */
  hips: V
  chest: V
  head: V
  handL: V
  handR: V
  /** Which way each elbow points. */
  elbowL: V
  elbowR: V
  footL: V
  footR: V
  pitchL: number
  pitchR: number
  /** The long axis of what each hand holds, and which way it faces. */
  heldL: { up: V; face: V }
  heldR: { up: V; face: V }
  cloak: number
}

const TAU = Math.PI * 2
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const mixV = (a: V, b: V, k: number): V => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]
const ease = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** One foot of a walk: still on the ground for a little over half the cycle, then swung through. */
const ON_GROUND = 0.58
function footOf(t: number): { z: number; y: number; pitch: number } {
  const u = ((t % 1) + 1) % 1
  const reach = (WATCH.stride * ON_GROUND) / 2
  if (u < ON_GROUND) {
    const heel = 0.28 * (1 - ease(0, 0.13, u))
    const off = 0.7 * ease(ON_GROUND - 0.2, ON_GROUND, u)
    return { z: reach - WATCH.stride * u, y: Math.sin(off) * 0.12 + Math.sin(heel) * 0.05, pitch: off - heel }
  }
  const s = (u - ON_GROUND) / (1 - ON_GROUND)
  return {
    z: mix(-reach, reach, ease(0, 1, s)) - 0.05 * Math.sin(s * Math.PI) * (1 - s),
    y: mix(Math.sin(0.7) * 0.12, Math.sin(0.28) * 0.05, s) + Math.sin(s * Math.PI) * 0.07,
    pitch: mix(0.7, -0.28, ease(0, 0.85, s)),
  }
}

export function poseOf(kind: SoldierKind, action: SoldierAction, t: number): Pose {
  const wave = Math.sin(t * TAU)
  const walking = action === 'walk' || action === 'walk-salute'
  const salute = action === 'salute' || action === 'walk-salute'
  const p: Pose = {
    pelvis: [0.006 * wave, 0.955, 0], hips: [0, 0, 0], chest: [-0.015 - 0.012 * wave, 0, 0], head: [0, 0.03 * wave, 0],
    handL: [0.3, 0.88, 0.09], handR: [-0.3, 0.88, 0.09], elbowL: [0.6, -0.2, -0.8], elbowR: [-0.6, -0.2, -0.8],
    footL: [0.13, FIGURE.ankle, 0.03], footR: [-0.13, FIGURE.ankle, -0.02], pitchL: 0, pitchR: 0,
    heldL: { up: [0, 1, 0], face: [0, 0, 1] }, heldR: { up: [0, 1, 0], face: [0, 0, 1] }, cloak: 0.03,
  }
  let swing = 0
  if (walking) {
    const [l, r] = [footOf(t), footOf(t + 0.5)]
    p.footL = [0.08, FIGURE.ankle + l.y, l.z]
    p.footR = [-0.08, FIGURE.ankle + r.y, r.z]
    p.pitchL = l.pitch
    p.pitchR = r.pitch
    swing = Math.cos(t * TAU)
    const over = Math.sin((t - 0.04) * TAU)
    p.pelvis = [0.024 * over, 0.925 - 0.02 * Math.cos((t - 0.04) * 2 * TAU), 0.01]
    p.hips = [0.03, -0.1 * swing, 0.03 * over]
    p.chest = [0.05, 0.1 * swing, -0.015 * over]
    p.head = [-0.03, -0.02 * swing, 0]
    p.cloak = 0.17 + 0.05 * Math.cos(t * 2 * TAU)
    // The arm goes ahead with the other side's leg.
    p.handL = [0.29, 0.89 + 0.03 * Math.abs(swing), 0.05 - 0.2 * swing]
    p.handR = [-0.29, 0.89 + 0.03 * Math.abs(swing), 0.05 + 0.2 * swing]
  }
  const bob = walking ? 0.014 * Math.cos((t - 0.1) * 2 * TAU) : 0

  switch (kind) {
    case 'spear':
      p.handL = [0.35, 1.08 + bob, 0.17 - 0.03 * swing]
      p.heldL.up = [-0.02, 1, walking ? -0.07 + 0.012 * swing : 0]
      break
    case 'guard':
      p.handR = [-0.36, 1.1 + bob, 0.2 + 0.02 * swing]
      p.heldR.up = [0.02, 1, walking ? -0.06 : 0]
      p.handL = walking ? [0.35, 1.06 + bob, 0.21] : [0.22, 1.0, 0.33]
      p.heldL.face = walking ? [0.75, 0, 1] : [0.12, 0, 1]
      p.elbowL = [0.9, -0.3, -0.3]
      break
    case 'torch':
      p.handR = [-0.33, 1.34 + bob, 0.32]
      p.elbowR = [-0.5, -0.9, 0]
      p.heldR.up = [-0.12, 1, 0.22]
      break
    case 'banner':
      p.handL = [0.1, 0.98 + bob, 0.27]
      p.heldL.up = [0, 1, walking ? 0.1 : 0.03]
      p.elbowL = [0.9, -0.5, -0.4]
      p.elbowR = [-0.9, -0.5, -0.4]
      break
    case 'officer':
      p.handL = [0.24, 1.02 + bob, 0.15 - 0.02 * swing]
      p.elbowL = [0.8, -0.2, -0.6]
      break
  }

  if (salute) {
    // The free fist over the heart; the bearer dips the banner, the guard brings the spear up before the face.
    p.head[0] -= 0.03
    if (kind === 'banner') p.heldL.up = [0, 1, 0.42]
    else if (kind === 'guard') {
      p.handR = [-0.09, 1.2 + bob, 0.37]
      p.elbowR = [-0.9, -0.5, -0.1]
      p.heldR.up = [0, 1, 0.02]
    } else if (kind === 'torch') {
      p.handL = [-0.02, 1.32 + bob, 0.19]
      p.elbowL = [0.9, -0.55, 0.1]
    } else {
      p.handR = [0.05, 1.32 + bob, 0.19]
      p.elbowR = [-0.9, -0.55, 0.1]
    }
    if (!walking) {
      p.footL = [0.075, FIGURE.ankle, 0.01]
      p.footR = [-0.075, FIGURE.ankle, 0.01]
      p.chest[0] -= 0.03
    }
  }
  if (kind === 'banner') {
    const [ux, uy, uz] = p.heldL.up
    const l = Math.hypot(ux, uy, uz)
    p.handR = [p.handL[0] + (ux / l) * 0.34, p.handL[1] + (uy / l) * 0.34, p.handL[2] + (uz / l) * 0.34]
  }

  if (action === 'brace' || action === 'thrust') {
    const go = action === 'thrust' ? ease(0.16, 0.3, t) * (1 - ease(0.5, 0.85, t)) : 0
    const wind = action === 'thrust' ? ease(0, 0.14, t) * (1 - ease(0.16, 0.26, t)) : 0
    p.pelvis = [0, mix(0.86, 0.81, go), mix(0, 0.14, go) - 0.04 * wind]
    p.hips = [0.04, mix(-0.4, -0.05, go), 0]
    p.chest = [mix(0.08, 0.15, go), mix(-0.28, 0.22, go) - 0.1 * wind, 0]
    p.head = [-0.06, mix(0.25, -0.2, go), 0]
    p.footL = [0.13, FIGURE.ankle + 0.05 * Math.sin(Math.PI * ease(0.16, 0.3, t)) * go, mix(0.3, 0.46, go)]
    p.footR = [-0.15, FIGURE.ankle, -0.28]
    p.pitchR = 0.15 * go
    p.handL = [0.13, 1.1, mix(0.4, 0.5, go)]
    p.heldL.face = [0.1, 0.02, 1]
    p.handR = mixV([-0.34, 1.12, -0.02 - 0.1 * wind], [-0.24, 1.24, 0.52], go)
    p.heldR.up = [0.03, mix(0.09, 0.02, go), 1]
    p.heldR.face = [0, 1, 0]
    p.elbowR = [-0.7, -0.1, -0.8]
    p.cloak = 0.1
  }
  return p
}

const vec = (a: V): Vector3 => new Vector3(...a)

function turned(at: Vector3, r: V, bind: Vector3): Matrix4 {
  return new Matrix4().makeRotationY(r[1])
    .multiply(new Matrix4().makeRotationX(r[0]))
    .multiply(new Matrix4().makeRotationZ(r[2]))
    .setPosition(at)
    .multiply(new Matrix4().makeTranslation(-bind.x, -bind.y, -bind.z))
}

/** A joint whose +y runs along `up`, with +z as near `face` as it goes. */
function along(at: Vector3, up: Vector3, face: Vector3, bind: Vector3): Matrix4 {
  const y = up.clone().normalize()
  const z = face.clone().addScaledVector(y, -face.dot(y)).normalize()
  return new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z).setPosition(at)
    .multiply(new Matrix4().makeTranslation(-bind.x, -bind.y, -bind.z))
}

/** Where the elbow or knee between `from` and `to` lies; `to` comes nearer where the limb is too short. */
function bendOf(from: Vector3, to: Vector3, a: number, b: number, toward: Vector3): Vector3 {
  const d = to.clone().sub(from)
  const l = clamp(d.length(), Math.abs(a - b) + 0.02, (a + b) * 0.985)
  d.normalize()
  to.copy(from).addScaledVector(d, l)
  const k = (a * a - b * b + l * l) / (2 * l)
  const side = toward.clone().addScaledVector(d, -toward.dot(d)).normalize()
  return from.clone().addScaledVector(d, k).addScaledVector(side, Math.sqrt(Math.max(0, a * a - k * k)))
}

export interface SolvedPose {
  joints: Matrix4[]
  /** How far each elbow and knee is folded, in radians. */
  folds: number[]
}

export function solve(p: Pose): SolvedPose {
  const F = FIGURE
  const joints = Array.from({ length: JOINTS }, () => new Matrix4())
  const folds: number[] = []
  const at = (x: number, y: number, z = 0): Vector3 => new Vector3(x, y, z)
  joints[JOINT.pelvis] = turned(vec(p.pelvis), p.hips, at(0, F.pelvis))
  joints[JOINT.chest] = turned(at(0, F.chest).applyMatrix4(joints[JOINT.pelvis]), p.chest, at(0, F.chest))
  const chest = joints[JOINT.chest]
  joints[JOINT.head] = turned(at(0, F.neck).applyMatrix4(chest), p.head, at(0, F.neck))
  joints[JOINT.cloak] = turned(at(0, 1.46, -0.1).applyMatrix4(chest), [p.cloak, p.chest[1], 0], at(0, 1.46, -0.1))

  for (const s of [1, -1] as const) {
    const left = s > 0
    const shoulder = at(s * F.shoulder.x, F.shoulder.y).applyMatrix4(chest)
    const fist = vec(left ? p.handL : p.handR)
    const out = vec(left ? p.elbowL : p.elbowR)
    const elbow = bendOf(shoulder, fist, UPPER, FORE, out)
    const front = out.clone().negate()
    joints[left ? JOINT.armL : JOINT.armR] = along(shoulder, shoulder.clone().sub(elbow), front, at(s * F.shoulder.x, F.shoulder.y))
    joints[left ? JOINT.foreL : JOINT.foreR] = along(elbow, elbow.clone().sub(fist), front, at(s * F.shoulder.x, F.elbow))
    const held = left ? p.heldL : p.heldR
    joints[left ? JOINT.heldL : JOINT.heldR] = along(fist, vec(held.up), vec(held.face), at(0, 0))

    const hip = at(s * F.hip.x, F.hip.y).applyMatrix4(joints[JOINT.pelvis])
    const ankle = vec(left ? p.footL : p.footR)
    const ahead = at(s * 0.14, 0, 1)
    const knee = bendOf(hip, ankle, THIGH, SHIN, ahead)
    joints[left ? JOINT.thighL : JOINT.thighR] = along(hip, hip.clone().sub(knee), ahead, at(s * F.hip.x, F.hip.y))
    joints[left ? JOINT.shinL : JOINT.shinR] = along(knee, knee.clone().sub(ankle), ahead, at(s * F.hip.x, F.knee))
    joints[left ? JOINT.footL : JOINT.footR] = turned(ankle, [left ? p.pitchL : p.pitchR, s * 0.14, 0], at(s * F.hip.x, F.ankle))
    for (const [a, m, b] of [[shoulder, elbow, fist], [hip, knee, ankle]]) folds.push(m.clone().sub(a).angleTo(b.clone().sub(m)))
  }
  return { joints, folds }
}

/** Above a torch's grip: where its flame sits. */
export const FLAME_AT = 0.5

let baked: { data: Float32Array<ArrayBuffer>; flames: Float32Array } | null = null

/** Every clip, a row a frame: three RGBA texels a joint, the upper rows of its matrix. `flames` holds each row's torch top. */
export function bakePoses(): { data: Float32Array<ArrayBuffer>; flames: Float32Array } {
  if (baked) return baked
  const data = new Float32Array(ROWS * JOINTS * 12)
  const flames = new Float32Array(ROWS * 3)
  const top = new Vector3()
  CLIPS.forEach(([kind, action], c) => {
    for (let f = 0; f < FRAMES; f++) {
      const row = c * FRAMES + f
      const { joints } = solve(poseOf(kind, action, f / FRAMES))
      joints.forEach((m, j) => {
        for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) data[(row * JOINTS + j) * 12 + r * 4 + k] = m.elements[k * 4 + r]
      })
      top.set(0, FLAME_AT, 0).applyMatrix4(joints[JOINT.heldR]).toArray(flames, row * 3)
    }
  })
  baked = { data, flames }
  return baked
}
