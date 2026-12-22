/**
 * Small quaternion / vector helpers for the motion library, on flat number arrays with offsets (no objects made per
 * frame, no three.js). Quaternions are x, y, z, w. Pure.
 */

export type Nums = Float32Array | number[]

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const mix = (a: number, b: number, u: number): number => a + (b - a) * u
/** 0..1 with soft ends. */
export const smooth = (u: number): number => {
  const t = clamp01(u)
  return t * t * (3 - 2 * t)
}
/** 0 below `a`, 1 above `b`, soft between. */
export const ramp = (x: number, a: number, b: number): number => smooth((x - a) / (b - a || 1e-6))
/** An angle brought to -PI..PI. */
export const wrap = (a: number): number => {
  const t = (a + Math.PI) % (Math.PI * 2)
  return (t < 0 ? t + Math.PI * 2 : t) - Math.PI
}

/** A critically damped spring toward `to`: reaches it in about `time` seconds without a kick or an overshoot. */
export interface Spring {
  x: number
  v: number
}
export function springTo(s: Spring, to: number, time: number, dt: number): number {
  if (time <= 1e-4) {
    s.x = to
    s.v = 0
    return to
  }
  const w = 4.6 / time
  const e = Math.exp(-w * dt)
  const d = s.x - to
  const k = (s.v + w * d) * dt
  s.x = to + (d + k) * e
  s.v = (s.v - w * k) * e
  return s.x
}

export function quatCopy(o: Nums, i: number, a: Nums, j: number): void {
  o[i] = a[j]
  o[i + 1] = a[j + 1]
  o[i + 2] = a[j + 2]
  o[i + 3] = a[j + 3]
}

/** o = a * b (apply b first, then a). `o` may be `a` or `b`. */
export function quatMul(o: Nums, i: number, a: Nums, j: number, b: Nums, k: number): void {
  const ax = a[j]
  const ay = a[j + 1]
  const az = a[j + 2]
  const aw = a[j + 3]
  const bx = b[k]
  const by = b[k + 1]
  const bz = b[k + 2]
  const bw = b[k + 3]
  o[i] = aw * bx + ax * bw + ay * bz - az * by
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz
}

/** o = inverse(a) * b (both unit length). */
export function quatInvMul(o: Nums, i: number, a: Nums, j: number, b: Nums, k: number): void {
  const ax = -a[j]
  const ay = -a[j + 1]
  const az = -a[j + 2]
  const aw = a[j + 3]
  const bx = b[k]
  const by = b[k + 1]
  const bz = b[k + 2]
  const bw = b[k + 3]
  o[i] = aw * bx + ax * bw + ay * bz - az * by
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz
}

/** o = a * inverse(b) (both unit length). */
export function quatMulInv(o: Nums, i: number, a: Nums, j: number, b: Nums, k: number): void {
  const ax = a[j]
  const ay = a[j + 1]
  const az = a[j + 2]
  const aw = a[j + 3]
  const bx = -b[k]
  const by = -b[k + 1]
  const bz = -b[k + 2]
  const bw = b[k + 3]
  o[i] = aw * bx + ax * bw + ay * bz - az * by
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz
}

export function quatNormalize(o: Nums, i: number): void {
  const l = Math.sqrt(o[i] * o[i] + o[i + 1] * o[i + 1] + o[i + 2] * o[i + 2] + o[i + 3] * o[i + 3])
  if (l < 1e-8) {
    o[i] = o[i + 1] = o[i + 2] = 0
    o[i + 3] = 1
    return
  }
  const k = 1 / l
  o[i] *= k
  o[i + 1] *= k
  o[i + 2] *= k
  o[i + 3] *= k
}

/** o = a turned `u` of the way to b, the short way round (normalised lerp: true enough between neighbouring poses). */
export function quatMix(o: Nums, i: number, a: Nums, j: number, b: Nums, k: number, u: number): void {
  const s = a[j] * b[k] + a[j + 1] * b[k + 1] + a[j + 2] * b[k + 2] + a[j + 3] * b[k + 3] < 0 ? -u : u
  const r = 1 - u
  o[i] = a[j] * r + b[k] * s
  o[i + 1] = a[j + 1] * r + b[k + 1] * s
  o[i + 2] = a[j + 2] * r + b[k + 2] * s
  o[i + 3] = a[j + 3] * r + b[k + 3] * s
  quatNormalize(o, i)
}

/** The turn about a unit axis by `a` radians. */
export function quatAxis(o: Nums, i: number, x: number, y: number, z: number, a: number): void {
  const s = Math.sin(a / 2)
  o[i] = x * s
  o[i + 1] = y * s
  o[i + 2] = z * s
  o[i + 3] = Math.cos(a / 2)
}

/** The shortest turn from direction a to direction b (they need not be unit length). */
export function quatBetween(o: Nums, i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const l = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1e-9
  const d = (ax * bx + ay * by + az * bz) / l
  if (d < -0.99999) {
    // opposite: any axis square to a
    const m = Math.abs(ax) > Math.abs(az)
    const nx = m ? -ay : 0
    const ny = m ? ax : -az
    const nz = m ? 0 : ay
    const k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
    o[i] = nx * k
    o[i + 1] = ny * k
    o[i + 2] = nz * k
    o[i + 3] = 0
    return
  }
  o[i] = (ay * bz - az * by) / l
  o[i + 1] = (az * bx - ax * bz) / l
  o[i + 2] = (ax * by - ay * bx) / l
  o[i + 3] = 1 + d
  quatNormalize(o, i)
}

/** How far a turn goes, 0..PI. */
export function quatAngle(a: Nums, i: number): number {
  return 2 * Math.atan2(Math.sqrt(a[i] * a[i] + a[i + 1] * a[i + 1] + a[i + 2] * a[i + 2]), Math.abs(a[i + 3]))
}

/** The angle between two turns, 0..PI. */
export function quatApart(a: Nums, i: number, b: Nums, j: number): number {
  const d = Math.abs(a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3])
  return 2 * Math.acos(Math.min(1, d))
}

/** o = v turned by q. `o` may be `v`. */
export function quatTurn(o: Nums, i: number, q: Nums, j: number, x: number, y: number, z: number): void {
  const qx = q[j]
  const qy = q[j + 1]
  const qz = q[j + 2]
  const qw = q[j + 3]
  const tx = 2 * (qy * z - qz * y)
  const ty = 2 * (qz * x - qx * z)
  const tz = 2 * (qx * y - qy * x)
  o[i] = x + qw * tx + qy * tz - qz * ty
  o[i + 1] = y + qw * ty + qz * tx - qx * tz
  o[i + 2] = z + qw * tz + qx * ty - qy * tx
}

/** The part of a turn that goes round the upright axis (radians, the game's yaw sense). */
export function quatYaw(q: Nums, i: number): number {
  return 2 * Math.atan2(q[i + 1], q[i + 3])
}
