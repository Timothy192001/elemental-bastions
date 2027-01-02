// A wrist brought to a place: the game's own `solveArm` (src/game/motion-fallback.ts) worked out in fixed arrays, for that one
// leaves some 2 KB of garbage a call and a held throw asks for both arms in every frame.
import { quatInvMul, quatNormalize } from '../../game/motion-math.ts'
import type { Joints, Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'

const ARMS = [[BONE.clavL, BONE.armL, BONE.foreL, BONE.handL], [BONE.clavR, BONE.armR, BONE.foreR, BONE.handR]] as const
/** three directions a stretch of bone: along it, the elbow's hinge, across both; now and as they are to be */
const now = new Float64Array(9)
const to = new Float64Array(9)
const hinge = new Float64Array(6)
const turned = new Float32Array(8)

/** `m[3..8]` from `m[0..2]` (made one long) and the hinge `h[i..]`, squared up to it. */
function frame(m: Float64Array, h: Float64Array, i: number): void {
  const l = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]) || 1
  m[0] /= l
  m[1] /= l
  m[2] /= l
  const d = h[i] * m[0] + h[i + 1] * m[1] + h[i + 2] * m[2]
  m[3] = h[i] - m[0] * d
  m[4] = h[i + 1] - m[1] * d
  m[5] = h[i + 2] - m[2] * d
  const n = Math.sqrt(m[3] * m[3] + m[4] * m[4] + m[5] * m[5]) || 1
  m[3] /= n
  m[4] /= n
  m[5] /= n
  m[6] = m[1] * m[5] - m[2] * m[4]
  m[7] = m[2] * m[3] - m[0] * m[5]
  m[8] = m[0] * m[4] - m[1] * m[3]
}

/** turned[o..] = (the turn from the directions `now` to the directions `to`) * joints.turn[bone] */
function turn(o: number, turns: Float32Array, bone: number): void {
  // the matrix to * transposed(now), row by row
  const a = to[0] * now[0] + to[3] * now[3] + to[6] * now[6]
  const b = to[0] * now[1] + to[3] * now[4] + to[6] * now[7]
  const c = to[0] * now[2] + to[3] * now[5] + to[6] * now[8]
  const d = to[1] * now[0] + to[4] * now[3] + to[7] * now[6]
  const e = to[1] * now[1] + to[4] * now[4] + to[7] * now[7]
  const f = to[1] * now[2] + to[4] * now[5] + to[7] * now[8]
  const g = to[2] * now[0] + to[5] * now[3] + to[8] * now[6]
  const h = to[2] * now[1] + to[5] * now[4] + to[8] * now[7]
  const i = to[2] * now[2] + to[5] * now[5] + to[8] * now[8]
  let x: number, y: number, z: number, w: number
  if (a + e + i > 0) {
    const s = Math.sqrt(a + e + i + 1) * 2
    x = (h - f) / s
    y = (c - g) / s
    z = (d - b) / s
    w = s / 4
  } else if (a > e && a > i) {
    const s = Math.sqrt(1 + a - e - i) * 2
    x = s / 4
    y = (b + d) / s
    z = (c + g) / s
    w = (h - f) / s
  } else if (e > i) {
    const s = Math.sqrt(1 + e - a - i) * 2
    x = (b + d) / s
    y = s / 4
    z = (f + h) / s
    w = (c - g) / s
  } else {
    const s = Math.sqrt(1 + i - a - e) * 2
    x = (c + g) / s
    y = (f + h) / s
    z = s / 4
    w = (d - b) / s
  }
  const q = bone * 4
  const p = turns[q], r = turns[q + 1], s = turns[q + 2], t = turns[q + 3]
  turned[o] = w * p + x * t + y * s - z * r
  turned[o + 1] = w * r - x * s + y * t + z * p
  turned[o + 2] = w * s + x * r - y * p + z * t
  turned[o + 3] = w * t - x * p - y * r - z * s
}

/** `at`: the wrist's place (figure space, m) and the way the elbow points, six numbers. The hand stays as it is in the wrist.
 *  `j` holds the joints of `p` (placeJoints). */
export function reachFor(p: Pose, j: Joints, side: 0 | 1, at: Float64Array): void {
  const bones = ARMS[side]
  const up = bones[1]
  const fore = bones[2]
  const P = j.pos
  const T = j.turn
  const s = up * 3
  const e = fore * 3
  const h = bones[3] * 3
  const ax = P[e] - P[s], ay = P[e + 1] - P[s + 1], az = P[e + 2] - P[s + 2]
  const bx = P[h] - P[e], by = P[h + 1] - P[e + 1], bz = P[h + 2] - P[e + 2]
  const l1 = Math.sqrt(ax * ax + ay * ay + az * az) || 1e-6
  const l2 = Math.sqrt(bx * bx + by * by + bz * bz) || 1e-6
  // the hinge the elbow bends about now; the straighter the arm, the more it is the upper arm's own x
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
  const bent = Math.sqrt(nx * nx + ny * ny + nz * nz) / (l1 * l2)
  const u = bent < 0.1 ? 1 : bent > 0.45 ? 0 : (0.45 - bent) / 0.35
  const own = u * u * (3 - 2 * u)
  const k = (1 - own) / (bent * l1 * l2 || 1)
  const q = up * 4
  nx = nx * k + (1 - 2 * (T[q + 1] * T[q + 1] + T[q + 2] * T[q + 2])) * own
  ny = ny * k + 2 * (T[q] * T[q + 1] + T[q + 2] * T[q + 3]) * own
  nz = nz * k + 2 * (T[q] * T[q + 2] - T[q + 1] * T[q + 3]) * own
  hinge[0] = nx
  hinge[1] = ny
  hinge[2] = nz

  // where to: never folded shut, never quite straight
  let wx = at[0] - P[s], wy = at[1] - P[s + 1], wz = at[2] - P[s + 2]
  const far = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1e-6
  const d = Math.max(Math.abs(l1 - l2) + 0.12, Math.min((l1 + l2) * 0.985, far))
  wx /= far
  wy /= far
  wz /= far
  const dot = at[3] * wx + at[4] * wy + at[5] * wz
  let ox = at[3] - wx * dot, oy = at[4] - wy * dot, oz = at[5] - wz * dot
  const ol = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1
  ox /= ol
  oy /= ol
  oz /= ol
  const along = Math.max(-l1, Math.min(l1, (l1 * l1 - l2 * l2 + d * d) / (2 * d)))
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const cx = wx * along + ox * off, cy = wy * along + oy * off, cz = wz * along + oz * off
  const fx = wx * d - cx, fy = wy * d - cy, fz = wz * d - cz
  hinge[3] = cy * fz - cz * fy
  hinge[4] = cz * fx - cx * fz
  hinge[5] = cx * fy - cy * fx

  now[0] = ax
  now[1] = ay
  now[2] = az
  to[0] = cx
  to[1] = cy
  to[2] = cz
  frame(now, hinge, 0)
  frame(to, hinge, 3)
  turn(0, T, up)
  now[0] = bx
  now[1] = by
  now[2] = bz
  to[0] = fx
  to[1] = fy
  to[2] = fz
  frame(now, hinge, 0)
  frame(to, hinge, 3)
  turn(4, T, fore)
  quatInvMul(p.rot, up * 4, T, bones[0] * 4, turned, 0)
  quatInvMul(p.rot, fore * 4, turned, 0, turned, 4)
  quatNormalize(p.rot, up * 4)
  quatNormalize(p.rot, fore * 4)
}
