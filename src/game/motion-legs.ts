/**
 * The legs of the 100-clip motion library: two-bone leg IK (`solveLeg`) and `Legs`, which keeps a figure's feet where
 * they stand in the world while the game moves the figure over the ground. The clips say when a foot carries weight;
 * this file makes sure it then does not slide, sink or hover, whatever speed, turn or slope the game asks for. Pure,
 * tested in motion-legs.test.ts.
 *
 * Figure space: x = its left, y = up, z = the way it faces.
 */
import { BONE, FINGER_START, type RigRest } from './motion-rig.ts'
import { clamp01, quatBetween, quatCopy, quatInvMul, quatMul, quatNormalize, quatTurn, type Nums } from './motion-math.ts'
import type { Joints, Pose } from './motion-pose.ts'

/** The four bones of a leg, by side (0 = left, 1 = right). */
export const LEG_BONES = [
  { thigh: BONE.thighL, calf: BONE.calfL, foot: BONE.footL, ball: BONE.ballL },
  { thigh: BONE.thighR, calf: BONE.calfR, foot: BONE.footR, ball: BONE.ballR },
] as const

/** How a leg behaves near its limits: past what the clip itself stretches to, the last `soft` share of its length is only
 *  reached asymptotically, so the knee eases straight instead of snapping; it is never folded shorter than `fold` of its
 *  length (unless the clip does). */
export const REACH = { soft: 0.045, full: 0.999, fold: 0.2 }

const Q = new Float32Array(20)
const V = new Float32Array(12)

/**
 * Bring an ankle to a place: thigh and shin are turned so the joint lies on `target` (figure space, metres), the knee
 * staying in the plane the clip bends it in, or turned to point along `hint`. The foot keeps the way it points in the
 * figure's space, or takes `footTurn` (figure space). `joints` must hold the pose's joints (placeJoints) and is kept
 * true for this leg. Returns how far the ankle stops short of the target (m): the leg is soft at full stretch.
 */
export function solveLeg(pose: Pose, joints: Joints, rest: RigRest, side: 0 | 1, target: Nums, hint: Nums | null = null, footTurn: Nums | null = null): number {
  const b = LEG_BONES[side]
  const P = joints.pos
  const R = joints.turn
  const h = b.thigh * 3
  const k = b.calf * 3
  const a = b.foot * 3
  const hx = P[h]
  const hy = P[h + 1]
  const hz = P[h + 2]
  // thigh and shin as they are now
  const tx = P[k] - hx
  const ty = P[k + 1] - hy
  const tz = P[k + 2] - hz
  const sx = P[a] - P[k]
  const sy = P[a + 1] - P[k + 1]
  const sz = P[a + 2] - P[k + 2]
  const l1 = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-6
  const l2 = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1e-6
  // the hinge: the axis the knee bends about (a leg that is straight takes the foot's own left)
  let nx = ty * sz - tz * sy
  let ny = tz * sx - tx * sz
  let nz = tx * sy - ty * sx
  let n = Math.sqrt(nx * nx + ny * ny + nz * nz)
  const bent = n / (l1 * l2)
  if (bent < 0.1) {
    // near straight the cross product is noise, or a knee bent the wrong way by a degree: lean on the foot's own left
    const f = b.ball * 3
    const fx = P[f] - P[a]
    const fz = P[f + 2] - P[a + 2]
    const fl = Math.sqrt(fx * fx + fz * fz) || 1
    const lx = fz / fl
    const lz = -fx / fl
    const m = n || 1
    const back = clamp01(((-nx * lx - nz * lz) / m) * 2 - 0.4) * clamp01((0.1 - bent) / 0.04)
    const w = Math.max(back, 1 - bent / 0.03)
    if (w > 0) {
      nx = (nx / m) * (1 - w) + lx * w
      ny = (ny / m) * (1 - w)
      nz = (nz / m) * (1 - w) + lz * w
      n = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    }
  }
  nx /= n
  ny /= n
  nz /= n
  // where to: eased near full stretch, never folded flat
  let wx = target[0] - hx
  let wy = target[1] - hy
  let wz = target[2] - hz
  const far = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1e-6
  const ux = P[a] - hx
  const uy = P[a + 1] - hy
  const uz = P[a + 2] - hz
  const was = Math.sqrt(ux * ux + uy * uy + uz * uz)
  const L = (l1 + l2) * REACH.full
  const from = Math.max(L * (1 - REACH.soft), Math.min(was, L - 1e-4))
  let d = far
  if (d > from) d = Math.max(from + (L - from) * (1 - Math.exp(-(d - from) / (L - from))), Math.min(d, was))
  d = Math.max(d, Math.min(was, L * REACH.fold))
  wx /= far
  wy /= far
  wz /= far
  // the hinge goes along with the line from hip to ankle, the short way round
  quatBetween(Q, 0, ux, uy, uz, wx, wy, wz)
  quatTurn(V, 0, Q, 0, nx, ny, nz)
  let mx = V[0]
  let my = V[1]
  let mz = V[2]
  if (hint) {
    // the hinge whose knee points along the hint: line x hint
    const cx = wy * hint[2] - wz * hint[1]
    const cy = wz * hint[0] - wx * hint[2]
    const cz = wx * hint[1] - wy * hint[0]
    const c = Math.sqrt(cx * cx + cy * cy + cz * cz)
    if (c > 1e-3) {
      mx = -cx / c
      my = -cy / c
      mz = -cz / c
    }
  }
  // square to the line, unit length
  const s = mx * wx + my * wy + mz * wz
  mx -= wx * s
  my -= wy * s
  mz -= wz * s
  const ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1
  mx /= ml
  my /= ml
  mz /= ml
  // the way the knee sticks out: line x hinge
  const px = wy * mz - wz * my
  const py = wz * mx - wx * mz
  const pz = wx * my - wy * mx
  const along = Math.min(l1, Math.max(-l1, (l1 * l1 - l2 * l2 + d * d) / (2 * d)))
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const kx = wx * along + px * out
  const ky = wy * along + py * out
  const kz = wz * along + pz * out
  const ax = wx * d
  const ay = wy * d
  const az = wz * d
  // the foot keeps pointing the way it did
  if (footTurn) for (let i = 0; i < 4; i++) Q[16 + i] = footTurn[i]
  else quatCopy(Q, 16, R, b.foot * 4)
  // thigh, then shin: onto the new line, then round it until the hinge lies right
  swing(R, b.thigh * 4, tx, ty, tz, kx, ky, kz, nx, ny, nz, mx, my, mz)
  swing(R, b.calf * 4, sx, sy, sz, ax - kx, ay - ky, az - kz, nx, ny, nz, mx, my, mz)
  quatInvMul(pose.rot, b.thigh * 4, R, BONE.pelvis * 4, R, b.thigh * 4)
  quatInvMul(pose.rot, b.calf * 4, R, b.thigh * 4, R, b.calf * 4)
  quatInvMul(pose.rot, b.foot * 4, R, b.calf * 4, Q, 16)
  quatNormalize(pose.rot, b.thigh * 4)
  quatNormalize(pose.rot, b.calf * 4)
  quatNormalize(pose.rot, b.foot * 4)
  quatCopy(R, b.foot * 4, Q, 16)
  P[k] = hx + kx
  P[k + 1] = hy + ky
  P[k + 2] = hz + kz
  P[a] = hx + ax
  P[a + 1] = hy + ay
  P[a + 2] = hz + az
  placeBall(pose, joints, rest, side)
  return Math.max(0, far - d)
}

/** The ball joint after its foot has moved. */
export function placeBall(pose: Pose, joints: Joints, rest: RigRest, side: 0 | 1): void {
  const b = LEG_BONES[side]
  const P = joints.pos
  const o = b.ball * 3
  const a = b.foot * 3
  quatTurn(P, o, joints.turn, b.foot * 4, rest.offset[o], rest.offset[o + 1], rest.offset[o + 2])
  P[o] += P[a]
  P[o + 1] += P[a + 1]
  P[o + 2] += P[a + 2]
  quatMul(joints.turn, b.ball * 4, joints.turn, b.foot * 4, pose.rot, b.ball * 4)
}

/** Turn a bone (figure-space turn at R[i]) so its line a goes to line c and its hinge n to hinge m. */
function swing(R: Float32Array, i: number, ax: number, ay: number, az: number, cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, mx: number, my: number, mz: number): void {
  quatBetween(Q, 0, ax, ay, az, cx, cy, cz)
  quatTurn(V, 3, Q, 0, nx, ny, nz)
  // what is left is a turn about the bone's own line
  const cl = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1
  const lx = cx / cl
  const ly = cy / cl
  const lz = cz / cl
  const vx = V[3]
  const vy = V[4]
  const vz = V[5]
  const cos = vx * mx + vy * my + vz * mz
  const sin = lx * (vy * mz - vz * my) + ly * (vz * mx - vx * mz) + lz * (vx * my - vy * mx)
  const half = Math.atan2(sin, cos) / 2
  const sh = Math.sin(half)
  Q[4] = lx * sh
  Q[5] = ly * sh
  Q[6] = lz * sh
  Q[7] = Math.cos(half)
  quatMul(Q, 0, Q, 4, Q, 0)
  quatMul(R, i, Q, 0, R, i)
  quatNormalize(R, i)
}

/** Joints below this index are the body proper (placeJoints' `upTo`). */
export const BODY_ONLY = FINGER_START
