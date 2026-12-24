// How a townsman's body is held, as plain numbers, and how it moves from one hold to the next (pure: no three.js).
//
// A person looks along +z in their own frame, so their left is +x and their right is -x. Hands and feet are put where they
// belong and the elbows and knees follow (two-bone IK): a hammer lands on the bar, and a standing foot stays where it is.

/** The skeleton. `HAND_*` carry the hands and whatever is in them. */
export const JOINT = {
  pelvis: 0, chest: 1, head: 2,
  armL: 3, foreL: 4, handL: 5, armR: 6, foreR: 7, handR: 8,
  thighL: 9, shinL: 10, footL: 11, thighR: 12, shinR: 13, footR: 14,
} as const
export const JOINTS = 15

/** Measures of the body as it was modelled: upright, arms hanging (m). */
export const BODY = {
  hipY: 0.92, hipX: 0.095, thigh: 0.43, shin: 0.41, ankleY: 0.08,
  waistY: 1.05, neckY: 1.49, shoulderY: 1.42, shoulderX: 0.19, upper: 0.285, fore: 0.29,
} as const

/** Where each number of a pose is. */
export const AT = { hip: 0, hipRot: 3, chest: 6, head: 9, L: 12, R: 15, tL: 18, tR: 21, fL: 24, fR: 29, eL: 34, eR: 35 } as const
export const POSE_SIZE = 36
export type Pose = Float32Array

type V3 = readonly [number, number, number]
export interface PoseParts {
  /** The pelvis: how far from upright standing (m), and its turn (pitch, yaw, roll). */
  hip?: V3
  hipRot?: V3
  /** The chest on the pelvis and the head on the chest (pitch, yaw, roll). */
  chest?: V3
  head?: V3
  /** Where the hands are, in the person's frame. */
  L?: V3
  R?: V3
  /** The way a tool, or the fingers of an open hand, point. Nothing: on along the forearm. */
  tL?: V3
  tR?: V3
  /** The ankles (x, y, z), the foot's yaw, its pitch (+ = toes down). */
  fL?: readonly [number, number, number, number, number]
  fR?: readonly [number, number, number, number, number]
  /** How far the elbow is lifted out to the side, 0-1. */
  eL?: number
  eR?: number
}

const PARTS = Object.keys(AT) as (keyof typeof AT)[]

/** A pose from `base` with some of it changed. */
export function pose(base: Pose | null, parts: PoseParts): Pose {
  const p = base ? new Float32Array(base) : new Float32Array(POSE_SIZE)
  for (const key of PARTS) {
    const v = parts[key]
    if (v === undefined) continue
    if (typeof v === 'number') p[AT[key]] = v
    else p.set(v, AT[key])
  }
  return p
}

/** The same pose seen in a mirror. */
export function mirror(src: Pose): Pose {
  const p = new Float32Array(src)
  p[0] = -src[0]
  for (const at of [AT.hipRot, AT.chest, AT.head]) {
    p[at + 1] = -src[at + 1]
    p[at + 2] = -src[at + 2]
  }
  const swap = (a: number, b: number, n: number, turned: readonly number[]): void => {
    for (let i = 0; i < n; i++) {
      const s = turned.includes(i) ? -1 : 1
      p[a + i] = s * src[b + i]
      p[b + i] = s * src[a + i]
    }
  }
  swap(AT.L, AT.R, 3, [0])
  swap(AT.tL, AT.tR, 3, [0])
  swap(AT.fL, AT.fR, 5, [0, 3])
  swap(AT.eL, AT.eR, 1, [])
  return p
}

export const STAND: Pose = pose(null, {
  L: [0.24, 0.86, 0.06], R: [-0.24, 0.86, 0.06],
  fL: [0.11, BODY.ankleY, 0, 0.14, 0], fR: [-0.11, BODY.ankleY, 0, -0.14, 0],
})

// ---------- moving from pose to pose ----------

/** `flow` settles at both ends; `strike` gathers speed and stops dead; `snap` leaps off and settles; `even` is steady. */
export type Ease = 'flow' | 'strike' | 'snap' | 'even'

export function ease(kind: Ease, t: number): number {
  switch (kind) {
    case 'flow': return t * t * (3 - 2 * t)
    case 'strike': return t * t * t
    case 'snap': return 1 - (1 - t) ** 3
    case 'even': return t
  }
}

/** A hold, when it is reached (s), and how the body gets there. */
export interface Key { at: number; pose: Pose; ease: Ease }
/** Something that lands: a hammer, a fist, a foot. */
export interface Hit { at: number; limb: 'L' | 'R' | 'both' | 'foot'; power: number }
/** Keys in order of time, the first at 0; after the last one the body returns to the first by `length`. */
export interface Track { length: number; keys: readonly Key[]; hits: readonly Hit[] }

export interface Step {
  to: Pose
  /** Seconds to get there, and how long it is held then. */
  take: number
  hold?: number
  ease?: Ease
  /** What lands as the pose is reached. */
  hit?: Hit['limb']
  power?: number
}

export function track(first: Pose, steps: readonly Step[], back: number): Track {
  const keys: Key[] = [{ at: 0, pose: first, ease: 'flow' }]
  const hits: Hit[] = []
  let t = 0
  for (const s of steps) {
    t += s.take
    keys.push({ at: t, pose: s.to, ease: s.ease ?? 'flow' })
    if (s.hit) hits.push({ at: t, limb: s.hit, power: s.power ?? 1 })
    if (s.hold) keys.push({ at: (t += s.hold), pose: s.to, ease: 'even' })
  }
  return { length: t + back, keys, hits }
}

/** The pose at a time (which wraps round), written into `out`. */
export function sample(tr: Track, time: number, out: Pose): Pose {
  const t = ((time % tr.length) + tr.length) % tr.length
  const n = tr.keys.length
  let i = n - 1
  while (i > 0 && tr.keys[i].at > t) i--
  const a = tr.keys[i]
  const b = tr.keys[(i + 1) % n]
  const end = i + 1 < n ? b.at : tr.length
  const k = ease(b.ease, end > a.at ? (t - a.at) / (end - a.at) : 1)
  for (let j = 0; j < POSE_SIZE; j++) out[j] = a.pose[j] + (b.pose[j] - a.pose[j]) * k
  return out
}

/** Moves `into` toward `other` by `k`. */
export function blend(into: Pose, other: Pose, k: number): Pose {
  if (k > 0) for (let j = 0; j < POSE_SIZE; j++) into[j] += (other[j] - into[j]) * k
  return into
}

/** Whether something that happens at `at` in a loop of `length` falls in the `dt` seconds that end at `time`. */
export function passed(time: number, dt: number, at: number, length: number): boolean {
  if (dt <= 0) return false
  return Math.floor((time - at) / length) > Math.floor((time - dt - at) / length)
}

/** A quiet body is never quite still. */
export function breathe(p: Pose, time: number, seed: number): void {
  const b = Math.sin(time * 1.7 + seed * 9)
  p[AT.chest] -= 0.012 * b
  p[AT.L + 1] += 0.004 * b
  p[AT.R + 1] += 0.004 * b
  p[0] += 0.006 * Math.sin(time * 0.53 + seed * 5)
}

// ---------- walking ----------

export const GAIT = {
  /** A full cycle, two steps (m). */
  stride: 1.16,
  /** How much of a cycle a foot is on the ground. */
  stance: 0.6,
  lift: 0.11,
} as const

/** Legs, hips and arms of a walk after `dist` metres of it; `k` 0 stands, 1 walks. */
export function walk(p: Pose, dist: number, k: number, armL = 1, armR = 1): void {
  if (k <= 0) return
  const reach = (GAIT.stride * GAIT.stance) / 2
  for (const side of [1, -1]) {
    const at = side > 0 ? AT.fL : AT.fR
    const u = (((dist / GAIT.stride + (side > 0 ? 0 : 0.5)) % 1) + 1) % 1
    let z: number
    let y = BODY.ankleY
    let pitch: number
    if (u < GAIT.stance) {
      const s = u / GAIT.stance
      z = reach * (1 - 2 * s)
      // Heel first, then flat, then off the ball of the foot.
      pitch = s < 0.15 ? -0.3 * (1 - s / 0.15) : s > 0.7 ? 0.6 * ((s - 0.7) / 0.3) ** 2 : 0
      y += s > 0.7 ? 0.05 * ((s - 0.7) / 0.3) ** 2 : 0
    } else {
      const s = (u - GAIT.stance) / (1 - GAIT.stance)
      z = reach * (2 * ease('flow', s) - 1)
      y += GAIT.lift * Math.sin(Math.PI * s) ** 1.5 + 0.05 * (1 - s) ** 2
      pitch = 0.6 * (1 - s) - 0.3 * s
    }
    p[at] += (side * 0.085 - p[at]) * k
    p[at + 1] += (y - p[at + 1]) * k
    p[at + 2] += (z - p[at + 2]) * k
    p[at + 3] += (side * 0.08 - p[at + 3]) * k
    p[at + 4] += (pitch - p[at + 4]) * k
  }
  const c = Math.cos((dist / GAIT.stride) * 2 * Math.PI)
  p[1] += k * (-0.035 + 0.014 * Math.cos((dist / GAIT.stride) * 4 * Math.PI + 2.4))
  p[AT.hipRot] += 0.04 * k
  p[AT.hipRot + 1] -= 0.08 * c * k
  p[AT.chest + 1] += 0.17 * c * k
  // Each arm goes with the other leg.
  p[AT.L + 2] += k * armL * (-0.17 * c + 0.03)
  p[AT.L + 1] += k * armL * (0.02 + 0.03 * Math.abs(c))
  p[AT.R + 2] += k * armR * (0.17 * c + 0.03)
  p[AT.R + 1] += k * armR * (0.02 + 0.03 * Math.abs(c))
}

// ---------- from a pose to bones ----------

/** A solved body. `m`: for every joint three rows of (rotation | shift) that carry a point as it was modelled to where it is.
 *  `hand`: the left and the right hand's place, then the way each tool points. */
export interface Bones { m: Float32Array; hand: Float32Array }
export const makeBones = (): Bones => ({ m: new Float32Array(JOINTS * 12), hand: new Float32Array(12) })

const q = new Float64Array(9)
const hipM = new Float64Array(9)
const chestM = new Float64Array(9)
const headM = new Float64Array(9)

/** Ry(yaw) * Rx(pitch) * Rz(roll), row by row. */
function turn(out: Float64Array, pitch: number, yaw: number, roll: number): void {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)]
  out[0] = cy * cz + sy * sx * sz; out[1] = -cy * sz + sy * sx * cz; out[2] = sy * cx
  out[3] = cx * sz; out[4] = cx * cz; out[5] = -sx
  out[6] = -sy * cz + cy * sx * sz; out[7] = sy * sz + cy * sx * cz; out[8] = cy * cx
}

function times(out: Float64Array, a: Float64Array, b: Float64Array): void {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
}

/** Writes a joint that turns by `r` and carries the modelled point (bx, by, bz) to (x, y, z). */
function put(m: Float32Array, joint: number, r: Float64Array, bx: number, by: number, bz: number, x: number, y: number, z: number): void {
  const at = joint * 12
  const p = [x, y, z]
  for (let i = 0; i < 3; i++) {
    m[at + i * 4] = r[i * 3]
    m[at + i * 4 + 1] = r[i * 3 + 1]
    m[at + i * 4 + 2] = r[i * 3 + 2]
    m[at + i * 4 + 3] = p[i] - r[i * 3] * bx - r[i * 3 + 1] * by - r[i * 3 + 2] * bz
  }
}

/** A bone's turn: it hangs down along `d`, and bends about the axis `x` (both of length 1, square to each other). */
function boneTurn(dx: number, dy: number, dz: number, xx: number, xy: number, xz: number): void {
  // y = -d, z = x cross y
  q[0] = xx; q[3] = xy; q[6] = xz
  q[1] = -dx; q[4] = -dy; q[7] = -dz
  q[2] = xy * -dz - xz * -dy
  q[5] = xz * -dx - xx * -dz
  q[8] = xx * -dy - xy * -dx
}

const end = new Float64Array(9) // where the limb's end got to, its last bone's way, and the axis it bends about

/** Two bones from (ax, ay, az) toward (tx, ty, tz), the joint between them pushed toward the pole. */
function limb(
  m: Float32Array, upper: number, lower: number, bx: number, by: number, l1: number, l2: number,
  ax: number, ay: number, az: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, bend: number,
): void {
  let dx = tx - ax
  let dy = ty - ay
  let dz = tz - az
  const far = Math.hypot(dx, dy, dz) || 1e-6
  dx /= far; dy /= far; dz /= far
  const dist = Math.min((l1 + l2) * 0.995, Math.max(Math.abs(l1 - l2) + 0.05, far))
  const along = px * dx + py * dy + pz * dz
  px -= along * dx; py -= along * dy; pz -= along * dz
  const pl = Math.hypot(px, py, pz) || 1e-6
  px /= pl; py /= pl; pz /= pl
  const cos = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos))
  const ux = dx * cos + px * sin
  const uy = dy * cos + py * sin
  const uz = dz * cos + pz * sin
  const [ex, ey, ez] = [ax + dx * dist, ay + dy * dist, az + dz * dist]
  const [jx, jy, jz] = [ax + ux * l1, ay + uy * l1, az + uz * l1]
  const [vx, vy, vz] = [(ex - jx) / l2, (ey - jy) / l2, (ez - jz) / l2]
  // the hinge: pole cross d, the other way round for a joint that bends backward
  const xx = bend * (py * dz - pz * dy)
  const xy = bend * (pz * dx - px * dz)
  const xz = bend * (px * dy - py * dx)
  boneTurn(ux, uy, uz, xx, xy, xz)
  put(m, upper, q, bx, by, 0, ax, ay, az)
  boneTurn(vx, vy, vz, xx, xy, xz)
  put(m, lower, q, bx, by - l1, 0, jx, jy, jz)
  end[0] = ex; end[1] = ey; end[2] = ez
  end[3] = vx; end[4] = vy; end[5] = vz
  end[6] = xx; end[7] = xy; end[8] = xz
}

/** `lookYaw` / `lookPitch` turn the head further, toward whoever it notices. */
export function solve(p: Pose, out: Bones, lookYaw = 0, lookPitch = 0): Bones {
  const { m, hand } = out
  const B = BODY
  turn(hipM, p[AT.hipRot], p[AT.hipRot + 1], p[AT.hipRot + 2])
  const hx = p[0]
  const hy = B.hipY + p[1]
  const hz = p[2]
  put(m, JOINT.pelvis, hipM, 0, B.hipY, 0, hx, hy, hz)
  turn(q, p[AT.chest], p[AT.chest + 1], p[AT.chest + 2])
  times(chestM, hipM, q)
  const w = B.waistY - B.hipY
  const [cx, cy, cz] = [hx + hipM[1] * w, hy + hipM[4] * w, hz + hipM[7] * w]
  put(m, JOINT.chest, chestM, 0, B.waistY, 0, cx, cy, cz)
  turn(q, p[AT.head] + lookPitch, p[AT.head + 1] + lookYaw, p[AT.head + 2])
  times(headM, chestM, q)
  const nk = B.neckY - B.waistY
  put(m, JOINT.head, headM, 0, B.neckY, 0, cx + chestM[1] * nk, cy + chestM[4] * nk, cz + chestM[7] * nk)

  for (const side of [1, -1]) {
    const left = side > 0
    const sx = side * B.shoulderX
    const sy = B.shoulderY - B.waistY
    const at = left ? AT.L : AT.R
    const lift = p[left ? AT.eL : AT.eR]
    limb(m, left ? JOINT.armL : JOINT.armR, left ? JOINT.foreL : JOINT.foreR, sx, B.shoulderY, B.upper, B.fore,
      cx + chestM[0] * sx + chestM[1] * sy, cy + chestM[3] * sx + chestM[4] * sy, cz + chestM[6] * sx + chestM[7] * sy,
      p[at], p[at + 1], p[at + 2],
      side * (0.35 + 0.65 * lift), -0.75 + 0.85 * lift, -0.55 + 0.35 * lift, -1)
    const h = left ? 0 : 3
    hand[h] = end[0]; hand[h + 1] = end[1]; hand[h + 2] = end[2]
    // The hand: its y is the tool (or the fingers), its z is where the forearm pushes (or the palm looks).
    const tool = left ? AT.tL : AT.tR
    let [yx, yy, yz] = [p[tool], p[tool + 1], p[tool + 2]]
    const yl = Math.hypot(yx, yy, yz)
    if (yl > 0.05) { yx /= yl; yy /= yl; yz /= yl } else { yx = end[3]; yy = end[4]; yz = end[5] }
    let [zx, zy, zz] = [end[3], end[4], end[5]]
    let on = zx * yx + zy * yy + zz * yz
    // Along the forearm there is no push: the palm then looks ahead.
    const ahead = Math.min(1, Math.max(0, (Math.abs(on) - 0.85) / 0.1))
    zx += (0 - zx) * ahead; zy += (0 - zy) * ahead; zz += (1 - zz) * ahead
    on = zx * yx + zy * yy + zz * yz
    zx -= on * yx; zy -= on * yy; zz -= on * yz
    let zl = Math.hypot(zx, zy, zz)
    if (zl < 0.02) { zx = end[6]; zy = end[7]; zz = end[8]; zl = 1 }
    zx /= zl; zy /= zl; zz /= zl
    q[0] = yy * zz - yz * zy; q[3] = yz * zx - yx * zz; q[6] = yx * zy - yy * zx
    q[1] = yx; q[4] = yy; q[7] = yz
    q[2] = zx; q[5] = zy; q[8] = zz
    put(m, left ? JOINT.handL : JOINT.handR, q, 0, 0, 0, end[0], end[1], end[2])
    const t = left ? 6 : 9
    hand[t] = yx; hand[t + 1] = yy; hand[t + 2] = yz

    const lx = side * B.hipX
    const f = left ? AT.fL : AT.fR
    const yaw = p[f + 3]
    limb(m, left ? JOINT.thighL : JOINT.thighR, left ? JOINT.shinL : JOINT.shinR, lx, B.hipY, B.thigh, B.shin,
      hx + hipM[0] * lx, hy + hipM[3] * lx, hz + hipM[6] * lx, p[f], p[f + 1], p[f + 2], Math.sin(yaw), 0.05, Math.cos(yaw), 1)
    turn(q, p[f + 4], yaw, 0)
    put(m, left ? JOINT.footL : JOINT.footR, q, lx, B.ankleY, 0, end[0], end[1], end[2])
  }
  return out
}
