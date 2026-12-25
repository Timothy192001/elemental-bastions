// The citizens' skeleton (pure): a pose in plain numbers (where hands and feet are, how the trunk leans) solved into bone
// turns. Elbows and knees come from two-bone solving, so they always bend the way a body does. Left is +x, forward +z.

/** Joints at rest: standing straight, arms hanging. A true 1.75 m figure, seven and a half heads tall. */
export const JOINT = {
  pelvis: [0, 0.96, 0], spine: [0, 1.08, -0.01], chest: [0, 1.24, -0.012], neck: [0, 1.47, -0.012], head: [0, 1.545, 0.002],
  armL: [0.188, 1.42, -0.01], foreL: [0.188, 1.14, -0.01], handL: [0.188, 0.89, -0.01],
  armR: [-0.188, 1.42, -0.01], foreR: [-0.188, 1.14, -0.01], handR: [-0.188, 0.89, -0.01],
  thighL: [0.092, 0.92, 0], shinL: [0.092, 0.49, 0], footL: [0.092, 0.085, 0],
  thighR: [-0.092, 0.92, 0], shinR: [-0.092, 0.49, 0], footR: [-0.092, 0.085, 0],
  skirtF: [0, 1.0, 0.03], skirtB: [0, 1.0, -0.03], skirtL: [0.05, 1.0, 0], skirtR: [-0.05, 1.0, 0],
  cloakUp: [0, 1.42, -0.09], cloakLow: [0, 0.95, -0.17],
  propR: [0, 0, 0], propL: [0, 0, 0],
} as const satisfies Record<string, readonly [number, number, number]>

export type BoneName = keyof typeof JOINT
export const BONES = Object.keys(JOINT) as BoneName[]
export const BONE = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<BoneName, number>

const UPPER = 0.28, FORE = 0.25, THIGH = 0.43, SHIN = 0.405
/** From the wrist to the middle of a closed fist. */
export const GRIP = 0.085

/**
 * A pose, as one list of numbers so that any two can be blended. Hands are wrist places, or grip places as far as `grip`
 * is 1; `follow` 1 carries the hand along with the trunk's lean, 0 leaves it where it is in front of the body.
 */
export const P = {
  px: 0, py: 1, pz: 2, pPitch: 3, pYaw: 4, pRoll: 5,
  sPitch: 6, sYaw: 7, sRoll: 8, hPitch: 9, hYaw: 10, hRoll: 11,
  // per arm: place, follow, elbow's side, wrist, the axis of what is held, grip
  aL: 12, aR: 24,
  // per foot: ankle place, pitch, yaw
  fL: 36, fR: 41,
} as const
export const ARM = { x: 0, y: 1, z: 2, follow: 3, ex: 4, ey: 5, ez: 6, wrist: 7, ax: 8, ay: 9, az: 10, grip: 11 } as const
export const FOOT = { x: 0, y: 1, z: 2, pitch: 3, yaw: 4 } as const
export const POSE_SIZE = 46
export type Pose = Float64Array

export const newPose = (): Pose => new Float64Array(POSE_SIZE)

// Little matrices, columns first in the name: m[0..2] x axis, m[3..5] y axis, m[6..8] z axis.
type M3 = Float64Array
const m3 = (): M3 => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1])

/** out = a * (yaw, then pitch, then roll). */
function turn(out: M3, a: M3, pitch: number, yaw: number, roll: number): void {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll)
  // Ry * Rx * Rz
  const r0 = cy * cz + sy * sx * sz, r1 = cx * sz, r2 = -sy * cz + cy * sx * sz
  const r3 = -cy * sz + sy * sx * cz, r4 = cx * cz, r5 = sy * sz + cy * sx * cz
  const r6 = sy * cx, r7 = -sx, r8 = cy * cx
  mul(out, a, r0, r1, r2, r3, r4, r5, r6, r7, r8)
}

function mul(out: M3, a: M3, r0: number, r1: number, r2: number, r3: number, r4: number, r5: number, r6: number, r7: number, r8: number): void {
  const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8]
  out[0] = a0 * r0 + a3 * r1 + a6 * r2
  out[1] = a1 * r0 + a4 * r1 + a7 * r2
  out[2] = a2 * r0 + a5 * r1 + a8 * r2
  out[3] = a0 * r3 + a3 * r4 + a6 * r5
  out[4] = a1 * r3 + a4 * r4 + a7 * r5
  out[5] = a2 * r3 + a5 * r4 + a8 * r5
  out[6] = a0 * r6 + a3 * r7 + a6 * r8
  out[7] = a1 * r6 + a4 * r7 + a7 * r8
  out[8] = a2 * r6 + a5 * r7 + a8 * r8
}

type V3 = [number, number, number]
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
// Dozens of people are solved every frame: whatever makes a place or a direction writes it into a list handed to it.
const v3 = (): V3 => [0, 0, 0]
const cross = (out: V3, a: V3, b: V3): V3 => {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]
  return set(out, x, y, z)
}
const set = (out: V3, x: number, y: number, z: number): V3 => {
  out[0] = x
  out[1] = y
  out[2] = z
  return out
}
const unit = (out: V3, x: number, y: number, z: number): V3 => {
  const l = Math.sqrt(x * x + y * y + z * z) || 1
  return set(out, x / l, y / l, z / l)
}
const T = { t: v3(), w: v3(), axis: v3(), reach: v3(), fingers: v3(), pole: v3(), dir: v3(), out: v3(), hinge: v3(), x: v3(), y: v3(), z: v3() }
const setAxes = (m: M3, x: V3, y: V3, z: V3): void => {
  m[0] = x[0]; m[1] = x[1]; m[2] = x[2]; m[3] = y[0]; m[4] = y[1]; m[5] = y[2]; m[6] = z[0]; m[7] = z[1]; m[8] = z[2]
}
/** Loose cloth, trailing behind what moves it; one per citizen. */
export interface Cloth {
  front: number
  back: number
  left: number
  right: number
  cloak: number
  /** how far cloth goes along with the thighs: a short tunic nearly all the way, a long robe hangs off the knees */
  follow: number
}
export const newCloth = (long = false): Cloth => ({ front: 0, back: 0, left: 0, right: 0, cloak: 0.05, follow: long ? 0.56 : 0.92 })

/** Solves poses; keeps the last figure's joints for whoever asks (tests, sparks). */
export class RigSolver {
  readonly rot: M3[] = BONES.map(m3)
  readonly pos: V3[] = BONES.map((b) => [...JOINT[b]] as V3)

  /** `speed` (m/s) and `dt` move the loose cloth. */
  solve(p: Pose, cloth: Cloth, speed: number, dt: number): void {
    const { rot, pos } = this
    const root = IDENTITY
    turn(rot[BONE.pelvis], root, p[P.pPitch], p[P.pYaw], p[P.pRoll])
    set(pos[BONE.pelvis], p[P.px], JOINT.pelvis[1] + p[P.py], p[P.pz])
    this.chain('spine', 'pelvis', p[P.sPitch] * 0.4, p[P.sYaw] * 0.4, p[P.sRoll] * 0.4)
    this.chain('chest', 'spine', p[P.sPitch] * 0.6, p[P.sYaw] * 0.6, p[P.sRoll] * 0.6)
    this.chain('neck', 'chest', p[P.hPitch] * 0.4, p[P.hYaw] * 0.4, p[P.hRoll] * 0.4)
    this.chain('head', 'neck', p[P.hPitch] * 0.6, p[P.hYaw] * 0.6, p[P.hRoll] * 0.6)
    this.arm(p, P.aL, 'armL', 'foreL', 'handL', 'propL')
    this.arm(p, P.aR, 'armR', 'foreR', 'handR', 'propR')
    this.leg(p, P.fL, 'thighL', 'shinL', 'footL')
    this.leg(p, P.fR, 'thighR', 'shinR', 'footR')
    this.cloth(p, cloth, speed, dt)
  }

  /** Writes each bone as three rows of a 3 x 4 matrix (rest pose to this pose), 12 floats a bone. */
  write(out: Float32Array, offset: number): void {
    for (let b = 0; b < BONES.length; b++) {
      const m = this.rot[b], q = this.pos[b], r = JOINT[BONES[b]]
      for (let i = 0; i < 3; i++) {
        const o = offset + b * 12 + i * 4
        out[o] = m[i]
        out[o + 1] = m[3 + i]
        out[o + 2] = m[6 + i]
        out[o + 3] = q[i] - (m[i] * r[0] + m[3 + i] * r[1] + m[6 + i] * r[2])
      }
    }
  }

  /** Where a point given at the bone's own joint (rest directions) is now, in the figure's space. */
  point(bone: BoneName, x: number, y: number, z: number, out: V3 = v3()): V3 {
    const o = this.pos[BONE[bone]], m = this.rot[BONE[bone]]
    return set(out, o[0] + m[0] * x + m[3] * y + m[6] * z, o[1] + m[1] * x + m[4] * y + m[7] * z, o[2] + m[2] * x + m[5] * y + m[8] * z)
  }

  /** The inside angle at an elbow or knee, degrees (180 is dead straight). */
  jointAngle(a: BoneName, b: BoneName, c: BoneName): number {
    const [i, j, k] = [this.pos[BONE[a]], this.pos[BONE[b]], this.pos[BONE[c]]]
    const u = unit(v3(), i[0] - j[0], i[1] - j[1], i[2] - j[2]), v = unit(v3(), k[0] - j[0], k[1] - j[1], k[2] - j[2])
    return (Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180) / Math.PI
  }

  private chain(bone: BoneName, parent: BoneName, pitch: number, yaw: number, roll: number): void {
    turn(this.rot[BONE[bone]], this.rot[BONE[parent]], pitch, yaw, roll)
    this.hang(bone, parent)
  }

  private hang(bone: BoneName, parent: BoneName): void {
    const a = JOINT[parent], b = JOINT[bone]
    this.point(parent, b[0] - a[0], b[1] - a[1], b[2] - a[2], this.pos[BONE[bone]])
  }

  private arm(p: Pose, o: number, up: BoneName, lo: BoneName, hand: BoneName, prop: BoneName): void {
    this.hang(up, 'chest')
    const s = this.pos[BONE[up]], c = JOINT.chest
    const t = set(T.t, p[o], p[o + 1], p[o + 2]), f = p[o + ARM.follow]
    if (f > 0) {
      const w = this.point('chest', t[0] - c[0], t[1] - c[1], t[2] - c[2], T.w)
      for (let i = 0; i < 3; i++) t[i] += (w[i] - t[i]) * f
    }
    const grip = p[o + ARM.grip]
    const axis = unit(T.axis, p[o + ARM.ax], p[o + ARM.ay], p[o + ARM.az] + 1e-6)
    // Fingers point the way the arm reaches, square to what is held.
    const reach = unit(T.reach, t[0] - s[0], t[1] - s[1], t[2] - s[2])
    const along = dot(reach, axis)
    const fingers = unit(T.fingers, reach[0] - axis[0] * along, reach[1] - axis[1] * along, reach[2] - axis[2] * along)
    for (let i = 0; i < 3; i++) t[i] -= fingers[i] * GRIP * grip
    this.limb(up, lo, hand, t, set(T.pole, p[o + ARM.ex], p[o + ARM.ey], p[o + ARM.ez]), UPPER, FORE, 1)
    const h = this.rot[BONE[hand]]
    turn(h, this.rot[BONE[lo]], p[o + ARM.wrist], 0, 0)
    if (grip > 0.001) {
      // The fist closes round the axis, thumb towards its far end.
      const z = unit(T.z, h[6] + (axis[0] - h[6]) * grip, h[7] + (axis[1] - h[7]) * grip, h[8] + (axis[2] - h[8]) * grip)
      const y = set(T.y, h[3] - (fingers[0] + h[3]) * grip, h[4] - (fingers[1] + h[4]) * grip, h[5] - (fingers[2] + h[5]) * grip)
      const k = dot(y, z)
      unit(y, y[0] - z[0] * k, y[1] - z[1] * k, y[2] - z[2] * k)
      setAxes(h, cross(T.x, y, z), y, z)
    }
    // What is held stands along the fist, its own front the way the fingers point.
    const py = set(T.y, h[6], h[7], h[8]), pz = set(T.z, -h[3], -h[4], -h[5])
    setAxes(this.rot[BONE[prop]], cross(T.x, py, pz), py, pz)
    this.point(hand, 0, -GRIP, 0, this.pos[BONE[prop]])
  }

  private leg(p: Pose, o: number, up: BoneName, lo: BoneName, foot: BoneName): void {
    this.hang(up, 'pelvis')
    const yaw = p[o + FOOT.yaw]
    this.limb(up, lo, foot, set(T.t, p[o], p[o + 1], p[o + 2]), set(T.pole, Math.sin(yaw), 0, Math.cos(yaw)), THIGH, SHIN, -1)
    turn(this.rot[BONE[foot]], IDENTITY, p[o + FOOT.pitch], yaw, 0)
  }

  /** Two bones from where `up` hangs towards `t`, the joint to the side of `pole`; `tip` is put where the end really is. */
  private limb(up: BoneName, lo: BoneName, tip: BoneName, t: V3, pole: V3, a: number, b: number, side: 1 | -1): void {
    const s = this.pos[BONE[up]], x = t[0] - s[0], y = t[1] - s[1], z = t[2] - s[2]
    const dir = unit(T.dir, x, y, z)
    // Arms never quite straighten; a standing leg nearly does.
    const d = Math.max(Math.abs(a - b) + 0.09, Math.min((a + b) * (side === 1 ? 0.975 : 0.998), Math.sqrt(x * x + y * y + z * z)))
    const q = dot(pole, dir)
    const out = unit(T.out, pole[0] - dir[0] * q, pole[1] - dir[1] * q, pole[2] - dir[2] * q)
    if (!Number.isFinite(out[0])) set(out, 0, 0, -side)
    const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along))
    const mid = set(this.pos[BONE[lo]], s[0] + dir[0] * along + out[0] * off, s[1] + dir[1] * along + out[1] * off, s[2] + dir[2] * along + out[2] * off)
    const end = set(this.pos[BONE[tip]], s[0] + dir[0] * d, s[1] + dir[1] * d, s[2] + dir[2] * d)
    const hinge = side === 1 ? cross(T.hinge, dir, out) : cross(T.hinge, out, dir)
    unit(hinge, hinge[0], hinge[1], hinge[2])
    this.bone(up, hinge, s, mid)
    this.bone(lo, hinge, mid, end)
  }

  private bone(name: BoneName, hinge: V3, from: V3, to: V3): void {
    const y = unit(T.y, from[0] - to[0], from[1] - to[1], from[2] - to[2])
    setAxes(this.rot[BONE[name]], hinge, y, cross(T.z, hinge, y))
  }

  private cloth(p: Pose, c: Cloth, speed: number, dt: number): void {
    const l = this.rot[BONE.thighL], r = this.rot[BONE.thighR]
    const lf = Math.atan2(-l[5], l[4]), lo = Math.atan2(-l[3], l[4]), rf = Math.atan2(-r[5], r[4]), ro = Math.atan2(-r[3], r[4])
    const k = 1 - Math.exp(-dt * 14)
    const ease = (now: number, want: number, fast: boolean): number => now + (want - now) * (fast ? Math.max(k, dt > 0 ? 0.6 : 1) : k)
    // A leg pushes its cloth out at once; let go, the cloth falls back softly.
    const front = Math.max(lf, rf, 0) * c.follow, back = Math.min(lf, rf, 0) * 0.92
    const left = Math.max(lo, 0) * 0.9 + 0.01, right = Math.min(ro, 0) * 0.9 - 0.01
    c.front = ease(c.front, front, front > c.front)
    c.back = ease(c.back, back, back < c.back)
    c.left = ease(c.left, left, left > c.left)
    c.right = ease(c.right, right, right < c.right)
    c.cloak += (0.05 + Math.min(0.3, speed * 0.14) - Math.min(0, c.back) * 0.35 - c.cloak) * (1 - Math.exp(-dt * 5))
    const pelvis = this.rot[BONE.pelvis]
    const lay = (bone: BoneName, fwd: number, side: number): void => {
      turn(this.rot[BONE[bone]], pelvis, -fwd - p[P.pPitch], 0, side)
      this.hang(bone, 'pelvis')
    }
    lay('skirtF', c.front, 0)
    lay('skirtB', c.back, 0)
    lay('skirtL', (c.front + c.back) * 0.45, c.left)
    lay('skirtR', (c.front + c.back) * 0.45, c.right)
    // The cloak hangs from the shoulders and swings out below the hips; a bowed back does not lift it.
    const lean = p[P.pPitch] + p[P.sPitch]
    this.chain('cloakUp', 'chest', c.cloak * 0.35 - Math.max(0, lean) * 0.55, 0, 0)
    this.chain('cloakLow', 'cloakUp', c.cloak * 1.2 - Math.max(0, lean) * 0.4, 0, 0)
  }
}

const IDENTITY = m3()
