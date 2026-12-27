/**
 * The legs of the 100-clip motion library: two-bone leg IK (`solveLeg`) and `Legs`, which keeps a figure's feet where
 * they stand in the world while the game moves the figure over the ground. The clips say when a foot carries weight;
 * this file makes sure it then does not slide, sink or hover, whatever speed, turn or slope the game asks for. Pure,
 * tested in motion-legs.test.ts.
 *
 * Figure space: x = its left, y = up, z = the way it faces.
 */
import { BONE, FINGER_START, restPoint, type RigRest } from './motion-rig.ts'
import { clamp, clamp01, quatAxis, quatBetween, quatCopy, quatInvMul, quatMul, quatNormalize, quatTurn, ramp, smooth, springTo, wrap, type Nums, type Spring } from './motion-math.ts'
import { makeJoints, makePose, placeJoints, ROOT_TURN, type Joints, type Pose } from './motion-pose.ts'
import { FPS, framePose, travels, type PoseClip } from './motion-clip.ts'
import type { MotionPlace } from './motion-types.ts'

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
const V = new Float32Array(3)
// Hinge axis and the old and new lines, in doubles until we write the rotation.
const H = new Float64Array(9)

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
  H[0] = nx
  H[1] = ny
  H[2] = nz
  H[3] = ux
  H[4] = uy
  H[5] = uz
  H[6] = wx
  H[7] = wy
  H[8] = wz
  alignHinge()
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
  for (let part = 0; part < 2; part++) {
    const i = (part ? b.calf : b.thigh) * 4
    const cx = part ? ax - kx : kx
    const cy = part ? ay - ky : ky
    const cz = part ? az - kz : kz
    H[3] = part ? sx : tx
    H[4] = part ? sy : ty
    H[5] = part ? sz : tz
    H[6] = cx
    H[7] = cy
    H[8] = cz
    alignHinge()
    // what is left is a turn about the bone's own line
    const cl = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1
    const lx = cx / cl
    const ly = cy / cl
    const lz = cz / cl
    const vx = V[0]
    const vy = V[1]
    const vz = V[2]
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

/** Rotate the hinge onto the new line. Q holds the turn, V the resulting axis. */
function alignHinge(): void {
  // Called three times per solve. Node 22 can box all six components
  // at the quatBetween call even after warmup. Keep the common path here.
  const ax = H[3]
  const ay = H[4]
  const az = H[5]
  const bx = H[6]
  const by = H[7]
  const bz = H[8]
  const l = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)) || 1e-9
  const d = (ax * bx + ay * by + az * bz) / l
  if (d < -0.99999) {
    // Opposite lines need the same perpendicular axis as any other turn.
    quatBetween(Q, 0, ax, ay, az, bx, by, bz)
  } else {
    Q[0] = (ay * bz - az * by) / l
    Q[1] = (az * bx - ax * bz) / l
    Q[2] = (ax * by - ay * bx) / l
    Q[3] = 1 + d
    quatNormalize(Q, 0)
  }
  const x = H[0]
  const y = H[1]
  const z = H[2]
  const tx = 2 * (Q[1] * z - Q[2] * y)
  const ty = 2 * (Q[2] * x - Q[0] * z)
  const tz = 2 * (Q[0] * y - Q[1] * x)
  V[0] = x + Q[3] * tx + Q[1] * tz - Q[2] * ty
  V[1] = y + Q[3] * ty + Q[2] * tx - Q[0] * tz
  V[2] = z + Q[3] * tz + Q[0] * ty - Q[1] * tx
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

// ---------------------------------------------------------------------------------------------- what a clip's feet do

export const FOOT = {
  /** a sole this high above the floor still stands (m), and one this high surely does not */
  low: 0.03,
  high: 0.055,
  /** in a gait a standing foot moves over the ground at most this much of the gait's speed, plus this (m/s) */
  slip: 0.35,
  slipMin: 0.35,
  /** in any other clip a low foot that moves this fast is on its way somewhere, one slower than the first drags (m/s) */
  skim: [0.6, 1.3],
  /** a clip whose lowest sole never comes nearer the floor than this is in the air throughout (m) */
  air: 0.07,
  /** from the ankle to the heel, and from the ball to the tip of the toes (m, level) */
  heel: 0.045,
  toe: 0.07,
}

/** Where a clip's feet are, frame by frame, and when they carry weight: worked out once, read without walking the bones. */
export interface FootPath {
  frames: number
  seconds: number
  loop: boolean
  /** per frame: left ankle, left ball, right ankle, right ball (x, y, z in the figure's space, metres, travel taken out) */
  at: Float32Array
  /** per frame and foot: which way it points (radians, by its own left, so toes hanging past straight down do not turn it) */
  face: Float32Array
  /** per frame and foot: how surely it stands, 0..1 */
  down: Float32Array
  /** per frame: how deep the lowest sole is under the floor (m, never below 0): the body is held up by that much */
  sink: Float32Array
  /** a gait: how the ground must pass under it (m/s: the figure's own way, to its left and forward) */
  vx: number
  vz: number
  speed: number
  /** the shares of the clip at which the left and the right foot come down, -1 for a foot that never does */
  lands: [number, number]
  /** ... and for how much of the clip each of them then stands */
  stands: [number, number]
}

/** Sole points of a rig in its foot and toe bones' own spaces: heel and ball under the foot, the tip under the toes. */
interface Soles {
  heel: Float32Array
  ball: Float32Array
  toe: Float32Array
  /** the foot's own left (a direction) */
  left: Float32Array
}
const SOLES = new WeakMap<RigRest, Soles>()
function solesOf(rest: RigRest): Soles {
  let s = SOLES.get(rest)
  if (s) return s
  s = { heel: new Float32Array(6), ball: new Float32Array(6), toe: new Float32Array(6), left: new Float32Array(6) }
  const j = makeJoints()
  const p = makePose()
  p.rot.set(rest.turn)
  placeJoints(j, p, rest, FINGER_START)
  const inv = new Float32Array(4)
  for (let i = 0; i < 2; i++) {
    const b = LEG_BONES[i]
    const a = restPoint(rest, b.foot)
    const c = restPoint(rest, b.ball)
    const put = (o: Float32Array, bone: number, x: number, y: number, z: number) => {
      const t = bone * 4
      inv[0] = -j.turn[t]
      inv[1] = -j.turn[t + 1]
      inv[2] = -j.turn[t + 2]
      inv[3] = j.turn[t + 3]
      quatTurn(o, i * 3, inv, 0, x, y, z)
    }
    put(s.heel, b.foot, 0, -a[1], -FOOT.heel)
    put(s.ball, b.foot, c[0] - a[0], -a[1], c[2] - a[2])
    put(s.toe, b.ball, 0, -c[1], FOOT.toe)
    // (square to the way the foot points at rest: its toes turn out a little)
    const l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1
    put(s.left, b.foot, (c[2] - a[2]) / l, 0, -(c[0] - a[0]) / l)
  }
  SOLES.set(rest, s)
  return s
}

/** Which way a foot points (figure space, radians): told by its own left, so it holds however far the toes hang. */
function facing(j: Joints, s: Soles, side: number): number {
  quatTurn(S, 9, j.turn, LEG_BONES[side].foot * 4, s.left[side * 3], s.left[side * 3 + 1], s.left[side * 3 + 2])
  return Math.atan2(-S[11], S[9])
}

const S = new Float32Array(12)
/** The three sole points of a leg as it stands in `j`: S[0..2] heel, S[3..5] ball, S[6..8] toe tip (figure space). */
function solePoints(j: Joints, s: Soles, side: number): void {
  const b = LEG_BONES[side]
  const i = side * 3
  const a = b.foot * 3
  const c = b.ball * 3
  quatTurn(S, 0, j.turn, b.foot * 4, s.heel[i], s.heel[i + 1], s.heel[i + 2])
  quatTurn(S, 3, j.turn, b.foot * 4, s.ball[i], s.ball[i + 1], s.ball[i + 2])
  quatTurn(S, 6, j.turn, b.ball * 4, s.toe[i], s.toe[i + 1], s.toe[i + 2])
  for (let k = 0; k < 3; k++) {
    S[k] += j.pos[a + k]
    S[3 + k] += j.pos[a + k]
    S[6 + k] += j.pos[c + k]
  }
}

const median = (v: number[]): number => {
  if (!v.length) return 0
  v.sort((a, b) => a - b)
  const m = v.length >> 1
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

const PATHS = [new WeakMap<PoseClip, WeakMap<RigRest, FootPath>>(), new WeakMap<PoseClip, WeakMap<RigRest, FootPath>>()]

/**
 * Measure a clip's feet on a body. `gait`: the clip walks or runs on the spot, so its standing feet slide back under it
 * at the speed it is made for; otherwise a standing foot stands still, or drags a little.
 */
export function footPath(c: PoseClip, rest: RigRest, gait = false): FootPath {
  const paths = PATHS[gait ? 1 : 0]
  let by = paths.get(c)
  if (!by) paths.set(c, (by = new WeakMap()))
  const had = by.get(rest)
  if (had) return had
  const n = c.frames
  const soles = solesOf(rest)
  const j = makeJoints()
  const p = makePose()
  const o: FootPath = {
    frames: n, seconds: c.duration, loop: c.loop, at: new Float32Array(n * 12), face: new Float32Array(n * 2), down: new Float32Array(n * 2), sink: new Float32Array(n), vx: 0, vz: 0, speed: 0, lands: [-1, -1], stands: [0, 0],
  }
  // heights and world places (the clip's own travel put back) of heel and ball
  const low = new Float32Array(n * 2)
  const pts = new Float32Array(n * 8)
  for (let f = 0; f < n; f++) {
    framePose(p, c, f)
    placeJoints(j, p, rest, FINGER_START)
    const sn = Math.sin(c.root[f * 4 + 3])
    const cs = Math.cos(c.root[f * 4 + 3])
    for (let i = 0; i < 2; i++) {
      const b = LEG_BONES[i]
      for (let k = 0; k < 3; k++) {
        o.at[f * 12 + i * 6 + k] = j.pos[b.foot * 3 + k]
        o.at[f * 12 + i * 6 + 3 + k] = j.pos[b.ball * 3 + k]
      }
      o.face[f * 2 + i] = facing(j, soles, i)
      solePoints(j, soles, i)
      low[f * 2 + i] = Math.min(S[1], S[4], S[7]) + c.root[f * 4 + 1]
      for (let k = 0; k < 2; k++) {
        const x = S[k * 3]
        const z = S[k * 3 + 2]
        pts[f * 8 + i * 4 + k * 2] = x * cs + z * sn + c.root[f * 4]
        pts[f * 8 + i * 4 + k * 2 + 1] = -x * sn + z * cs + c.root[f * 4 + 2]
      }
    }
  }
  let base = Infinity
  for (let f = 0; f < n * 2; f++) base = Math.min(base, low[f])
  const flying = base > FOOT.air
  const floor = (f: number): number => Math.min(Math.max(0, base), low[f * 2], low[f * 2 + 1])
  for (let f = 0; f < n; f++) o.sink[f] = Math.max(0, -floor(f))
  // how the point that carries the weight moves from f to f + 1 (m/s)
  const slip = new Float32Array(n * 4)
  for (let f = 0; f < n - 1; f++)
    for (let i = 0; i < 2; i++) {
      const at = f * 8 + i * 4
      // heel or ball, whichever is lower over the two frames; the feet's tables hold the joints, near enough for that
      const h = o.at[f * 12 + i * 6 + 1] - rest.ankle + o.at[(f + 1) * 12 + i * 6 + 1] - rest.ankle
      const b = o.at[f * 12 + i * 6 + 4] - rest.ball + o.at[(f + 1) * 12 + i * 6 + 4] - rest.ball
      const k = h < b ? 0 : 2
      slip[f * 4 + i * 2] = (pts[at + 8 + k] - pts[at + k]) * FPS
      slip[f * 4 + i * 2 + 1] = (pts[at + 9 + k] - pts[at + 1 + k]) * FPS
    }
  const near = (f: number, i: number): number => (flying ? 0 : clamp01((FOOT.high - (low[f * 2 + i] - floor(f))) / (FOOT.high - FOOT.low)))
  if (gait && !travels(c)) {
    const xs: number[] = []
    const zs: number[] = []
    for (let f = 0; f < n - 1; f++)
      for (let i = 0; i < 2; i++)
        if (near(f, i) > 0.5 && near(f + 1, i) > 0.5) {
          xs.push(-slip[f * 4 + i * 2])
          zs.push(-slip[f * 4 + i * 2 + 1])
        }
    o.vx = median(xs)
    o.vz = median(zs)
  }
  if (gait && travels(c)) {
    const e = (n - 1) * 4
    o.vx = c.root[e] / (c.duration || 1)
    o.vz = c.root[e + 2] / (c.duration || 1)
  }
  o.speed = Math.hypot(o.vx, o.vz)
  const gx = travels(c) ? 0 : o.vx
  const gz = travels(c) ? 0 : o.vz
  const lim = FOOT.slipMin + FOOT.slip * o.speed
  for (let f = 0; f < n; f++)
    for (let i = 0; i < 2; i++) {
      let d = near(f, i)
      if (d > 0) {
        // moving with the ground on either side of this frame?
        const a = f > 0 ? f - 1 : c.loop ? n - 2 : 0
        const b = f < n - 1 ? f : c.loop ? 0 : n - 2
        const va = Math.hypot(slip[a * 4 + i * 2] + gx, slip[a * 4 + i * 2 + 1] + gz)
        const vb = Math.hypot(slip[b * 4 + i * 2] + gx, slip[b * 4 + i * 2 + 1] + gz)
        const v = Math.min(va, vb)
        d *= gait ? clamp01((lim * 1.8 - v) / (lim * 0.8)) : clamp01((FOOT.skim[1] - v) / (FOOT.skim[1] - FOOT.skim[0]))
      }
      o.down[f * 2 + i] = d
    }
  for (let i = 0; i < 2; i++) {
    // the landing after the longest time in the air (a foot that is dragged a little may seem to lift for a frame)
    let most = 0
    for (let f = 0; f < n - 1; f++) {
      const a = o.down[f * 2 + i]
      const b = o.down[(f + 1) * 2 + i]
      if (a >= 0.5 || b < 0.5) continue
      let off = 1
      while (off < n && (c.loop || f - off >= 0) && o.down[((f - off + n - 1) % (n - 1)) * 2 + i] < 0.5) off++
      if (off <= most) continue
      most = off
      o.lands[i] = (f + (0.5 - a) / (b - a)) / (n - 1)
    }
    let up = 0
    for (let f = 0; f < n - 1; f++) up += (o.down[f * 2 + i] >= 0.5 ? 0.5 : 0) + (o.down[(f + 1) * 2 + i] >= 0.5 ? 0.5 : 0)
    o.stands[i] = up / Math.max(1, n - 1)
  }
  by.set(rest, o)
  return o
}

/** The feet at `t` seconds: `o` takes 12 places, how surely left and right stand, how far the body must be held up, and
 *  which way left and right point. */
export function sampleFeet(o: Nums, p: FootPath, t: number): void {
  let x = 0
  if (p.seconds > 0) {
    x = p.loop ? t % p.seconds : clamp(t, 0, p.seconds)
    if (x < 0) x += p.seconds
    x *= FPS
  }
  const f = Math.min(p.frames - 1, Math.floor(x))
  const g = Math.min(p.frames - 1, f + 1)
  const u = x - f
  for (let k = 0; k < 12; k++) o[k] = p.at[f * 12 + k] + (p.at[g * 12 + k] - p.at[f * 12 + k]) * u
  for (let k = 0; k < 2; k++) o[12 + k] = p.down[f * 2 + k] + (p.down[g * 2 + k] - p.down[f * 2 + k]) * u
  o[14] = p.sink[f] + (p.sink[g] - p.sink[f]) * u
  for (let k = 0; k < 2; k++) o[15 + k] = p.face[f * 2 + k] + wrap(p.face[g * 2 + k] - p.face[f * 2 + k]) * u
}
export const FEET_SIZE = 17

/**
 * The second of a gait at stride phase `u` (0 = the left foot comes down, 0.5 = the right one does). `duty`: the share of
 * the stride each foot is to stand for. A run made with long leaps is given more ground and less air that way: the
 * standing part plays slower, the leap quicker, without a jolt where they meet.
 */
export function phaseTime(p: FootPath, u: number, duty = 0): number {
  const x = u - Math.floor(u)
  const right = x >= 0.5
  let s = x
  if (p.lands[0] >= 0) {
    const half = halfOf(p, right)
    const stand = p.stands[right ? 1 : 0]
    const y = right ? x - 0.5 : x
    s = right ? p.lands[0] + 1 - half : p.lands[0]
    const d = dutyOf(stand, half, duty)
    if (d === 0) s += half * y * 2
    else if (y <= d) s += (stand / d) * y
    else {
      const f = 0.5 - d
      const m = f * TURN_OVER
      const a = stand / d
      const b = (half - stand - a * m) / (f - m)
      const z = y - d
      const v = z < m ? z - m * eased(z / m) : z < f - m ? m / 2 : m / 2 + m * eased((z - f + m) / m)
      s += stand + b * z + (a - b) * v
    }
  }
  return (s - Math.floor(s)) * p.seconds
}
/** the share of a leap in which its pace eases in, and again out; a foot stands at most this much longer than as made */
const TURN_OVER = 0.42
const LONGER = 1.7
/** The share of the stride a foot stands for when `duty` is asked for; 0 = as the clip has it (it walks, or stands long enough). */
function dutyOf(stand: number, half: number, duty: number): number {
  if (stand < 0.05 || stand > 0.46) return 0
  const d = Math.min(0.46, duty, stand * LONGER)
  return d <= (stand * 0.5) / half ? 0 : d
}
/** the area under a smooth step from 0 to t */
const eased = (t: number): number => t * t * t * (1 - t / 2)
/** the share of the clip from this foot's landing to the other's */
function halfOf(p: FootPath, right: boolean): number {
  let h = p.lands[1] >= 0 ? p.lands[1] - p.lands[0] : 0.5
  h -= Math.floor(h)
  if (h < 0.25 || h > 0.75) h = 0.5
  return right ? 1 - h : h
}
/** How quickly a gait's standing part plays against the whole of it (1 = as made), for the same `duty`. */
export function standPace(p: FootPath, duty: number): number {
  if (p.lands[0] < 0) return 1
  let k = 0
  for (let i = 0; i < 2; i++) {
    const half = halfOf(p, i === 1)
    const stand = p.stands[i]
    const d = dutyOf(stand, half, duty)
    k += d === 0 ? half * 2 : stand / d
  }
  return k / 2
}

// ---------------------------------------------------------------------------------------------- keeping feet where they stand

/** What the feet are doing: off the ground · walking or running · standing at rest · a clip's own steps. */
export const AIR = 0
export const GAIT = 1
export const STAND = 2
export const CLIP = 3
export type LegsKind = 0 | 1 | 2 | 3

export const LEGS = {
  /** a foot is set down when the clips are this sure it stands and it is this low (m), and picked up below `off` */
  on: 0.55,
  /** ... and by a walking fighter this much surer (`LegsWant.firm`): the heel still comes in over the ground as it touches */
  late: 0.44,
  off: 0.35,
  low: 0.035,
  /** a running foot is let go when the body has pulled this far from it (m) or turned this far off it (radians) */
  stretch: 0.22,
  twist: 0.61,
  /** a running foot is only set down within this share of the leg's length, and let go past the second */
  reach: [0.975, 0.99],
  /** ... at a walk so much more, for a leg all but straight under the body still stands; wholly up to the second, not at
   *  all from the third (m/s) */
  walk: [0.03, 3.2, 4.6],
  /** ... at a slow walk the hips come down so far for it (m; wholly up to the second, not at all from the third, m/s): or
   *  a leg all but straight under the body lets go of a foot that stands, and drags it along to the clip's own place */
  spare: [0.02, 0.9, 1.45],
  /** Allow the hip spring to settle before releasing a runner near full extension (m). */
  runSpare: 0.008,
  /** how long a lifted foot takes to swing back onto the clip's own path: in a run, and home under a standing body; with
   *  both in the air the further one takes longer, so they come down one after the other (s) */
  back: 0.2,
  home: 0.095,
  second: 0.15,
  /** a foot on its way home is carried over the ground: so high (m, and more for every metre), at most the last */
  over: [0.03, 0.12, 0.09],
  /** ... and set down once it is this near (m) */
  near: 0.02,
  /** a slowly walking foot on its way is at least so high (m): all of it up to the first speed, nothing from the second
   *  (m/s; a fighter's, and the base hero's) */
  skim: { high: 0.045, firm: [0.8, 1.5], calm: [0.5, 0.8] },
  /** a walking or running foot set down still gives this much (s of its last speed, at most so many metres), or the knee stops dead */
  give: 0.018,
  giveMost: 0.005,
  /** ... a fighter's all of it on a leg this far stretched, none past the second (share of its length) */
  giveReach: [0.86, 0.95],
  /** steps in place: how far off a standing foot may be (m, radians), at first and once at rest; how long and high they are */
  stand: { off: 0.11, twist: 0.52, fine: 0.045, fineTwist: 0.2, calm: 0.7, time: 0.19, perMetre: 0.35, low: 0.03, high: 0.1 },
  /** the same while a move holds the body: the clip's own footing counts */
  clip: { off: 0.018, twist: 0.1, ease: 0.07, time: 0.13, perMetre: 0.2 },
  /** the figure is carried faster than this under a planted clip (m/s): its feet are not on the ground yet */
  carried: 2.2,
  /** hips lowered so that both legs reach: at most (m; running), how quickly down and up (s), and the share of a leg
   *  that counts */
  drop: { most: 0.17, run: 0.035, down: 0.09, up: 0.24, reach: 0.975, walk: 0.02 },
  /** at rest the hips follow the feet a little (share, at most m) and lean over the one that stands during a step (m) */
  follow: { share: 0.5, most: 0.06, step: 0.022, time: 0.26 },
  /** a running foot lower than this lies along the ground it is about to stand on (m) */
  level: 0.1,
  /** running over uneven ground the hips may come down this much further for the lower foot (m) */
  dip: 0.09,
  /** the steepest ground a foot lies flat on (rise per metre) */
  slope: 0.7,
} as const

/** What the clips ask of the legs this tick (filled in by the graph, read by `Legs.update`). */
export interface LegsWant {
  kind: LegsKind
  /** a fighter's walk: feet come down late and are held longest (`LEGS.late`, `LEGS.walk`) */
  firm: boolean
  /** how surely left and right stand by the clips, 0..1 */
  down: Float32Array
  /** stride warping: the feet's way along (ux, uz) becomes (tx, tz) for every metre of it (figure space) */
  ux: number
  uz: number
  tx: number
  tz: number
  /** STAND and CLIP: where the clip itself has the balls of its feet and which way they point (figure space: left x, z,
   *  yaw, right x, z, yaw). The feet go there by themselves, not by way of the blend. */
  goal: Float32Array
  /** how far each foot is meant to slide over the ground by the clip itself this tick (figure space: left x, z, right x, z) */
  own: Float32Array
  /** ... and to turn on its ball (radians: a whirl spins on one foot) */
  spin: Float32Array
  /** the speed the clip itself carries the figure at (m/s, figure space) */
  ownX: number
  ownZ: number
}
export function legsWant(): LegsWant {
  return { kind: STAND, firm: false, down: new Float32Array(2), ux: 0, uz: 0, tx: 0, tz: 0, goal: new Float32Array(6), own: new Float32Array(4), spin: new Float32Array(2), ownX: 0, ownZ: 0 }
}

class Foot {
  held = false
  /** the place (world) and yaw the foot is shown at: the ball of the foot, on which it turns and rolls; its speed (m/s) */
  x = 0
  z = 0
  yaw = 0
  vx = 0
  vz = 0
  /** how far that is from where it is wanted (figure space), and how fast that changes */
  readonly ox: Spring = { x: 0, v: 0 }
  readonly oz: Spring = { x: 0, v: 0 }
  readonly oa: Spring = { x: 0, v: 0 }
  /** ... and from where the pose has it */
  dx = 0
  dz = 0
  da = 0
  /** height added to the clip's own, and taken off it where a standing foot would hang in the air (m) */
  readonly oy: Spring = { x: 0, v: 0 }
  readonly hang: Spring = { x: 0, v: 0 }
  /** a step in place: how far along it is (0..1, -1 = none), how long it takes, how high it goes, where it began */
  p = -1
  time = 0.2
  high = 0.05
  sx = 0
  sz = 0
  sa = 0
  /** in the air with the other one, and further from home: the second to come down */
  late = false
  /** seconds since it was last let go, and how long it still has to be lifted because it was pulled off */
  since = 9
  hurry = 0
  /** what is left of its speed when it was set down (m/s, world) */
  gx = 0
  gz = 0
  /** the ground under it: height (m), and its rise along the world's x and z */
  gy = 0
  readonly rx: Spring = { x: 0, v: 0 }
  readonly rz: Spring = { x: 0, v: 0 }
  riseX = 0
  riseZ = 0
}

const G = new Float32Array(24)
const TARGET = [new Float32Array(3), new Float32Array(3)]
const TURN = [new Float32Array(4), new Float32Array(4)]

/** Walk the pelvis and both legs only (the rest of `j` is not touched). */
function placeLegs(j: Joints, p: Pose, rest: RigRest): void {
  quatCopy(j.turn, 0, ROOT_TURN, 0)
  joint(j, p, rest, BONE.pelvis, 0)
  for (let k = 0; k < 3; k++) j.pos[BONE.pelvis * 3 + k] += p.hips[k] * rest.leg
  for (let i = 0; i < 2; i++) {
    const b = LEG_BONES[i]
    joint(j, p, rest, b.thigh, BONE.pelvis)
    joint(j, p, rest, b.calf, b.thigh)
    joint(j, p, rest, b.foot, b.calf)
    joint(j, p, rest, b.ball, b.foot)
  }
}
function joint(j: Joints, p: Pose, rest: RigRest, b: number, up: number): void {
  quatTurn(j.pos, b * 3, j.turn, up * 4, rest.offset[b * 3], rest.offset[b * 3 + 1], rest.offset[b * 3 + 2])
  for (let k = 0; k < 3; k++) j.pos[b * 3 + k] += j.pos[up * 3 + k]
  quatMul(j.turn, b * 4, j.turn, up * 4, p.rot, b * 4)
}

/** What this tick's figure does, for the feet: its facing as cosine and sine, its speed (world) and turning, dt. */
interface Tick {
  dt: number
  h: number
  cs: number
  sn: number
  vx: number
  vz: number
  spin: number
  /** how fast it is carried beyond what the clip does itself (m/s) */
  carried: number
  /** a fighter's walk, not a run: 1 .. 0 (`LEGS.walk`) */
  walk: number
}

/** Use the sole vectors in place so each probe need not pass three floats. */
function turnSole(at: number, q: Float32Array, offset: number, point: Float32Array, side: number): void {
  const i = side * 3
  quatTurn(G, at, q, offset, point[i], point[i + 1], point[i + 2])
}

/** One figure's feet. `update` moves the legs (and the hips a little) of a finished pose so they stand where they should. */
export class Legs {
  readonly feet = [new Foot(), new Foot()]
  /** where the balls of both feet are shown (figure space: left x, y, z, right x, y, z), after `update` */
  readonly balls = new Float32Array(6)
  private readonly j = makeJoints()
  private readonly clearance = new Float32Array(2)
  private readonly soles: Soles
  private readonly drop: Spring = { x: 0, v: 0 }
  private readonly swayX: Spring = { x: 0, v: 0 }
  private readonly swayZ: Spring = { x: 0, v: 0 }
  private readonly now: Tick = { dt: 0, h: 0, cs: 1, sn: 0, vx: 0, vz: 0, spin: 0, carried: 0, walk: 0 }
  private fresh = true
  private home = false
  private px = 0
  private pz = 0
  private pyaw = 0
  /** seconds at rest without turning */
  private calm = 0
  private readonly rest: RigRest

  constructor(rest: RigRest) {
    this.rest = rest
    this.soles = solesOf(rest)
  }

  /** Forget where the feet stood (a new round, a figure put somewhere else). */
  reset(): void {
    this.fresh = true
    for (const s of [this.drop, this.swayX, this.swayZ]) s.x = s.v = 0
  }

  /** Is this foot standing on its spot? */
  stands(side: 0 | 1): boolean {
    return this.feet[side].held
  }

  update(pose: Pose, dt: number, place: MotionPlace, w: LegsWant): void {
    const { rest, j, now } = this
    const P = j.pos
    const h = Math.max(1e-4, dt)
    // hips at rest go along with the feet (last tick's: a spring's worth of lag does not show)
    pose.hips[0] += this.swayX.x / rest.leg
    pose.hips[2] += this.swayZ.x / rest.leg
    placeLegs(j, pose, rest)
    const dx = place.x - this.px
    const dz = place.z - this.pz
    if (dx * dx + dz * dz > 1.5 * 1.5) this.fresh = true // put somewhere else: nothing to hold on to
    const cs = Math.cos(place.yaw)
    const sn = Math.sin(place.yaw)
    now.dt = dt
    now.h = h
    now.cs = cs
    now.sn = sn
    now.vx = this.fresh ? 0 : dx / h
    now.vz = this.fresh ? 0 : dz / h
    now.spin = this.fresh ? 0 : wrap(place.yaw - this.pyaw) / h
    const carryX = now.vx * cs - now.vz * sn - w.ownX
    const carryZ = now.vx * sn + now.vz * cs - w.ownZ
    now.carried = Math.sqrt(carryX * carryX + carryZ * carryZ)
    const { vx, vz } = now
    const speed2 = vx * vx + vz * vz
    const firm = w.kind === GAIT && w.firm
    now.walk = firm ? ramp(speed2, LEGS.walk[2] * LEGS.walk[2], LEGS.walk[1] * LEGS.walk[1]) : 0
    const run = firm ? ramp(speed2, LEGS.walk[1] * LEGS.walk[1], 3.9 * 3.9) : 0
    // Lower the hips slightly in anticipation of landing. Near maximum stride stretch the
    // stance is too short to count on extra reach, so let the actual support foot set the drop.
    const reserve = LEGS.runSpare * run * ramp(w.tx * w.tx + w.tz * w.tz, 1.45 * 1.45, 1.3 * 1.3)
    const spare = firm ? Math.max(this.drop.x, reserve,
      LEGS.spare[0] * ramp(speed2, LEGS.spare[2] * LEGS.spare[2], LEGS.spare[1] * LEGS.spare[1])) : 0
    this.px = place.x
    this.pz = place.z
    this.pyaw = place.yaw
    this.calm = w.kind === STAND && Math.abs(now.spin) < 0.6 && speed2 < 0.4 * 0.4 ? this.calm + dt : 0
    // under a standing body or a planted move the feet go where the clip has them, not where the blend does
    const home = w.kind >= STAND
    const swap = home !== this.home
    this.home = home
    const hipX = P[BONE.pelvis * 3]
    const hipZ = P[BONE.pelvis * 3 + 2]

    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]
      const b = LEG_BONES[i]
      const a = b.foot * 3
      const c = b.ball * 3
      // ---- where the pose has the ball of this foot, its stride stretched to the real speed
      const along = (P[c] - hipX) * w.ux + (P[c + 2] - hipZ) * w.uz
      const bx = P[c] + along * (w.tx - w.ux)
      const bz = P[c + 2] + along * (w.tz - w.uz)
      const face = facing(j, this.soles, i)
      const sole = Math.min(P[a + 1] - rest.ankle, P[c + 1] - rest.ball)
      // ---- where it is wanted (world)
      const x = home ? w.goal[i * 3] : bx
      const z = home ? w.goal[i * 3 + 1] : bz
      const wx = x * cs + z * sn + place.x
      const wz = -x * sn + z * cs + place.z
      const wa = place.yaw + (home ? w.goal[i * 3 + 2] : face)
      const down = w.down[i]
      if (this.fresh) this.start(f, wx, wz, wa, w.kind !== AIR && down > LEGS.on && sole < LEGS.low, place)
      else if (swap) this.rebase(f, wx, wz, wa)
      f.since += dt
      f.hurry = Math.max(0, f.hurry - dt)
      // ---- set down, held, let go, or on a step of its own
      if (w.kind === AIR) {
        f.held = false
        f.p = -1
      } else if (f.held) this.hold(f, i, w, wx, wz, wa, sole, this.stretched(i, f, spare))
      else if (f.p < 0 && down > (LEGS.on + LEGS.late * now.walk) && f.hurry <= 0 && sole + f.oy.x < LEGS.low) {
        const off = Math.sqrt(f.ox.x * f.ox.x + f.oz.x * f.oz.x)
        const may = home
          ? off < LEGS.near && Math.abs(f.oa.x) < 0.25 && !(w.kind === CLIP && now.carried > LEGS.carried)
          : (off < 0.07 || f.since > 0.25) && this.stretched(i, f) < LEGS.reach[0] + LEGS.drop.walk * now.walk
        if (may) {
          // The previous sample may still be in flight, especially at 30 Hz. Land between
          // that position and this one so the body does not run out of reach a frame early.
          if (run > 0) {
            const land = 0.5 * run * ramp(this.clearance[i], 0, LEGS.low)
            f.x += (wx - f.x) * land
            f.z += (wz - f.z) * land
          }
          this.setDown(i, f, place, w.firm)
        }
      }
      if (f.p >= 0) {
        if (w.kind === GAIT || down < LEGS.off) f.p = -1 // the clips lift it themselves: go along
        else this.step(f, w, wx, wz, wa, place)
      }
      // ---- where it is shown now
      const lx = f.x
      const lz = f.z
      if (f.held || f.p >= 0) {
        // (hold and step have moved it)
        const ex = f.x - wx
        const ez = f.z - wz
        this.track(f.ox, ex * cs - ez * sn)
        this.track(f.oz, ex * sn + ez * cs)
        this.track(f.oa, wrap(f.yaw - wa))
      } else {
        const g = this.feet[1 - i]
        if (home && !g.held && g.p < 0 && Math.sqrt(f.ox.x * f.ox.x + f.oz.x * f.oz.x) > Math.sqrt(g.ox.x * g.ox.x + g.oz.x * g.oz.x) + 0.03) f.late = true
        const back = !home ? LEGS.back : f.late ? LEGS.second : LEGS.home
        springTo(f.ox, 0, back, dt)
        springTo(f.oz, 0, back, dt)
        springTo(f.oa, 0, back, dt)
        f.x = wx + f.ox.x * cs + f.oz.x * sn
        f.z = wz - f.ox.x * sn + f.oz.x * cs
        f.yaw = wa + f.oa.x
        // carried over the ground, not dragged along it
        const off = Math.sqrt(f.ox.x * f.ox.x + f.oz.x * f.oz.x)
        const O = LEGS.over
        // (a slow walk's foot is lifted too: mixed with the stance, its swing would skim over the ground and seem to slide)
        const S = LEGS.skim
        const pace = w.firm ? S.firm : S.calm
        // In a braking blend both clips can signal contact while a free
        // boot is still travelling forward. Clear the toe until it settles.
        const travel = f.vx * vx + f.vz * vz
        const slow = w.kind !== GAIT ? 0 : down < LEGS.on ? ramp(vx * vx + vz * vz, pace[1] * pace[1], pace[0] * pace[0])
          : w.firm ? ramp(travel, 1, 4) : 0
        const up = f.hurry > 0 ? 0.07 : slow > 0 ? Math.max(0, S.high - Math.max(0, sole)) * slow : home && down > LEGS.off && off > LEGS.near ? Math.min(O[2], O[0] + O[1] * off) * ramp(off, LEGS.near, 0.06) : 0
        springTo(f.oy, up, slow > 0 ? 0.07 : 0.1, dt)
      }
      if (!f.held && f.p < 0) {
        f.vx = (f.x - lx) / h
        f.vz = (f.z - lz) / h
      }
      // ---- against the pose, for the solver
      const fx = f.x - place.x
      const fz = f.z - place.z
      const sx = fx * cs - fz * sn
      const sz = fx * sn + fz * cs
      f.dx = sx - P[c]
      f.dz = sz - P[c + 2]
      f.da = wrap(f.yaw - place.yaw - face)
      // ---- the ground there
      const on = w.kind !== AIR
      const under = place.ground(f.x, f.z) - place.y
      f.gy = on ? under : 0
      // (a boot on its way down is laid along the slope before it touches, not after)
      const soon = w.kind === GAIT && !f.held && sole < LEGS.level
      if (soon) this.slope(f, f.x, f.z, place)
      const flat = on && (f.held || f.p > 0.4 || soon)
      springTo(f.rx, flat ? f.riseX : 0, 0.12, dt)
      springTo(f.rz, flat ? f.riseZ : 0, 0.12, dt)
      this.aim(i, f, w, sx, sz, under)
    }
    this.fresh = false
    this.hips(pose, w, hipX, hipZ, reserve)
    if (w.kind === GAIT) {
      const skim = (w.firm ? LEGS.skim.firm : LEGS.skim.calm)[1]
      this.reachDown(speed2 < skim * skim)
    }
    for (let i = 0; i < 2; i++) {
      const b = LEG_BONES[i]
      const a = b.foot * 3
      const t = TARGET[i]
      const off = Math.abs(t[0] - P[a]) + Math.abs(t[1] - P[a + 1]) + Math.abs(t[2] - P[a + 2])
      const q = TURN[i]
      const r = j.turn
      const k = b.foot * 4
      const turned = 1 - Math.abs(q[0] * r[k] + q[1] * r[k + 1] + q[2] * r[k + 2] + q[3] * r[k + 3])
      if (off > 2e-4 || turned > 1e-7) solveLeg(pose, j, rest, i as 0 | 1, t, null, q)
      for (let k = 0; k < 3; k++) this.balls[i * 3 + k] = P[b.ball * 3 + k]
    }
  }

  private start(f: Foot, x: number, z: number, a: number, held: boolean, place: MotionPlace): void {
    f.held = held
    f.x = x
    f.z = z
    f.yaw = a
    f.p = -1
    f.late = false
    f.since = 9
    f.hurry = f.gx = f.gz = f.vx = f.vz = 0
    for (const s of [f.ox, f.oz, f.oa, f.oy, f.hang, f.rx, f.rz]) s.x = s.v = 0
    if (held) this.slope(f, x, z, place)
    f.rx.x = f.riseX
    f.rz.x = f.riseZ
  }

  /** The place it is wanted at is told another way from now on: the same foot, measured from there. */
  private rebase(f: Foot, wx: number, wz: number, wa: number): void {
    const { dt, cs, sn, vx, vz, spin } = this.now
    const ex = f.x - (wx - vx * dt)
    const ez = f.z - (wz - vz * dt)
    const ux = (f.held ? 0 : f.vx) - vx
    const uz = (f.held ? 0 : f.vz) - vz
    f.ox.x = ex * cs - ez * sn
    f.oz.x = ex * sn + ez * cs
    f.ox.v = ux * cs - uz * sn
    f.oz.v = ux * sn + uz * cs
    f.oa.x = wrap(f.yaw - wa + spin * dt)
    f.oa.v = 0
  }

  /** A value set from outside, with the speed it moves at, so it can go on from there by itself. */
  private track(s: Spring, x: number): void {
    s.v = clamp((x - s.x) / this.now.h, -12, 12)
    s.x = x
  }

  /** How far this leg has to stretch for the place its foot is shown at (share of its length), less what the pose itself
   *  stretches it beyond that; hips that may come down by `spare` for it (m) count as that much nearer. */
  private stretched(i: number, f: Foot, spare = 0): number {
    const P = this.j.pos
    const o = LEG_BONES[i].thigh * 3
    const a = LEG_BONES[i].foot * 3
    const y = P[a + 1] - P[o + 1]
    const x = P[a] - P[o]
    const z = P[a + 2] - P[o + 2]
    const tx = P[a] + f.dx - P[o]
    const tz = P[a + 2] + f.dz - P[o + 2]
    const was = Math.sqrt(x * x + y * y + z * z)
    const is = Math.sqrt(tx * tx + y * y + tz * tz)
    if (is <= was) return 0
    if (spare === 0) return is / this.rest.leg
    const down = Math.max(0, Math.abs(y) - spare)
    return Math.sqrt(Math.max(0, is * is - y * y + down * down)) / this.rest.leg
  }

  /** How long the leg is that has its foot where it is shown (share of its length). */
  private reached(i: number, f: Foot): number {
    const P = this.j.pos
    const o = LEG_BONES[i].thigh * 3
    const a = LEG_BONES[i].foot * 3
    const x = P[a] + f.dx - P[o]
    const y = P[a + 1] - P[o + 1]
    const z = P[a + 2] + f.dz - P[o + 2]
    return Math.sqrt(x * x + y * y + z * z) / this.rest.leg
  }

  private slope(f: Foot, x: number, z: number, place: MotionPlace): void {
    const d = 0.1
    const y = place.ground(x, z)
    f.riseX = clamp((place.ground(x + d, z) - y) / d, -LEGS.slope, LEGS.slope)
    f.riseZ = clamp((place.ground(x, z + d) - y) / d, -LEGS.slope, LEGS.slope)
  }

  private setDown(i: number, f: Foot, place: MotionPlace, firm: boolean): void {
    f.held = true
    f.late = false
    // a little of its last speed is given away over the next moments: as much as the leg has left to reach with. A
    // sprinter's lands at full stretch, and would be dragged along by the body instead
    const v = Math.sqrt(f.vx * f.vx + f.vz * f.vz)
    const allowance = LEGS.giveMost * (1 - 0.95 * ramp(Math.sqrt(this.now.vx * this.now.vx + this.now.vz * this.now.vz), 5, 10))
    const k = v > 0 ? Math.min(1, allowance / LEGS.give / v) * (firm ? ramp(this.reached(i, f), LEGS.giveReach[1], LEGS.giveReach[0]) : 1) : 0
    f.gx = f.vx * k
    f.gz = f.vz * k
    this.slope(f, f.x, f.z, place)
  }

  private hold(f: Foot, i: number, w: LegsWant, wx: number, wz: number, wa: number, sole: number, stretched: number): void {
    const { dt, cs, sn, spin, carried } = this.now
    // what the clip slides it by itself, and the last of its landing (`LEGS.give`)
    if (w.kind === CLIP) {
      const ox = w.own[i * 2]
      const oz = w.own[i * 2 + 1]
      f.x += ox * cs + oz * sn
      f.z += -ox * sn + oz * cs
      f.yaw += w.spin[i]
    }
    if (f.gx !== 0 || f.gz !== 0) {
      const e = Math.exp(-dt / LEGS.give)
      f.x += f.gx * LEGS.give * (1 - e)
      f.z += f.gz * LEGS.give * (1 - e)
      f.gx *= e
      f.gz *= e
    }
    springTo(f.oy, 0, 0.1, dt)
    const dx = f.x - wx
    const dz = f.z - wz
    const off = Math.sqrt(dx * dx + dz * dz)
    const twist = Math.abs(wrap(f.yaw - wa))
    if (w.down[i] < LEGS.off || sole > (w.kind === GAIT ? LEGS.low : 0.13)) {
      this.letGo(f, 0)
      return
    }
    if (w.kind === GAIT) {
      if (off > LEGS.stretch || twist > LEGS.twist || stretched > LEGS.reach[1] + LEGS.walk[0] * this.now.walk) this.letGo(f, off > LEGS.stretch ? 0.09 : 0)
      return
    }
    if (w.kind === CLIP && carried > LEGS.carried) {
      this.letGo(f, 0)
      return
    }
    // standing: put right by a step, one foot at a time
    const S0 = LEGS.stand
    const turning = Math.abs(spin) > 0.6
    const u = w.kind === CLIP ? (turning ? 0 : 1) : ramp(this.calm, 0.12, S0.calm)
    const fine = w.kind === CLIP ? LEGS.clip.off : S0.fine
    const fineTwist = w.kind === CLIP ? LEGS.clip.twist : S0.fineTwist
    const need = Math.max(off / (S0.off + (fine - S0.off) * u), twist / (S0.twist + (fineTwist - S0.twist) * u))
    if (need <= 1) {
      // the last finger's breadth onto the clip's own footing is not worth a step
      if (w.kind === CLIP && !turning) {
        const k = 1 - Math.exp(-dt / LEGS.clip.ease)
        f.x += (wx - f.x) * k
        f.z += (wz - f.z) * k
        f.yaw += wrap(wa - f.yaw) * k
      }
      return
    }
    // (both at once only when the leg is out of reach, or the figure is thrown round)
    const g = this.feet[1 - i]
    if (!g.held && stretched < 1 && !(need > 3.2 && (g.p > 0.6 || Math.abs(spin) > 6))) return
    f.held = false
    f.p = 0
    f.sx = f.x
    f.sz = f.z
    f.sa = f.yaw
    f.vx = f.vz = 0
    const T = w.kind === CLIP ? LEGS.clip : S0
    f.time = (T.time + T.perMetre * Math.min(0.5, off)) / (1 + Math.abs(spin) * 0.1)
    f.high = clamp(S0.low + off * 0.14 + twist * 0.03, S0.low, S0.high)
  }

  private letGo(f: Foot, hurry: number): void {
    f.held = false
    f.since = 0
    f.hurry = hurry
    f.vx = f.vz = 0
  }

  /** A step in place: out of its old spot, over the ground and onto where the foot is wanted by then. */
  private step(f: Foot, w: LegsWant, wx: number, wz: number, wa: number, place: MotionPlace): void {
    const { dt, h, vx, vz, spin } = this.now
    f.p = Math.min(1, f.p + dt / f.time)
    const left = f.time * (1 - f.p)
    const turn = w.kind === STAND ? clamp(spin * left, -0.7, 0.7) : clamp(spin * left, -0.4, 0.4)
    const rx = wx - place.x
    const rz = wz - place.z
    const c = Math.cos(turn)
    const s = Math.sin(turn)
    const tx = place.x + rx * c + rz * s + clamp(vx * left, -0.3, 0.3)
    const tz = place.z - rx * s + rz * c + clamp(vz * left, -0.3, 0.3)
    // (up first, then over, then down: a foot that goes along the ground at either end seems to slide. In a move it is
    // wanted on its clip as soon as may be)
    const u = w.kind === STAND ? ramp(f.p, 0.12, 0.88) : smooth(f.p)
    const x = f.sx + (tx - f.sx) * u
    const z = f.sz + (tz - f.sz) * u
    f.vx = (x - f.x) / h
    f.vz = (z - f.z) / h
    f.x = x
    f.z = z
    f.yaw = f.sa + wrap(wa + turn - f.sa) * u
    const up = 4 * f.p * (1 - f.p)
    this.track(f.oy, f.high * up * up)
    if (f.p > 0.4) this.slope(f, tx, tz, place)
    if (f.p >= 1) {
      f.p = -1
      f.held = true
      f.gx = f.gz = 0
      f.oy.x = f.oy.v = 0
      this.slope(f, f.x, f.z, place)
    }
  }

  /** Where this foot's ankle must be when its ball is over (x, z), and how the foot must lie there: TARGET, TURN (figure
   *  space). */
  private aim(i: number, f: Foot, w: LegsWant, x: number, z: number, under: number): void {
    const { j, soles } = this
    const { cs, sn, dt } = this.now
    const P = j.pos
    const b = LEG_BONES[i]
    const a = b.foot * 3
    const c = b.ball * 3
    const t = TARGET[i]
    const q = TURN[i]
    // the foot turned about the ball: back to the yaw it stands at, then onto the slope
    quatAxis(G, 0, 0, 1, 0, f.da)
    const gx = f.rx.x * cs - f.rz.x * sn
    const gz = f.rx.x * sn + f.rz.x * cs
    if (Math.abs(gx) + Math.abs(gz) > 1e-4) {
      quatBetween(G, 4, 0, 1, 0, -gx, 1, -gz)
      quatMul(G, 0, G, 4, G, 0)
    }
    quatMul(q, 0, G, 0, j.turn, b.foot * 4)
    quatNormalize(q, 0)
    quatTurn(t, 0, G, 0, P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2])
    // how high its sole comes out over the ground there
    turnSole(8, q, 0, soles.heel, i)
    turnSole(11, q, 0, soles.ball, i)
    quatInvMul(G, 16, j.turn, b.foot * 4, j.turn, b.ball * 4)
    quatMul(G, 16, q, 0, G, 16)
    turnSole(20, G, 16, soles.toe, i)
    const y = P[c + 1] + f.oy.x
    // (heights against the sloping ground under each point)
    const heel = y + t[1] + G[9] - gx * (t[0] + G[8]) - gz * (t[2] + G[10])
    const ball = y + t[1] + G[12] - gx * (t[0] + G[11]) - gz * (t[2] + G[13])
    const toe = y + G[21] - gx * G[20] - gz * G[22]
    const low = Math.min(heel, ball, toe)
    const fix = Math.max(0, (w.kind === AIR ? under : 0) - low)
    // a foot that stands is brought down onto the ground when the blend leaves it hanging
    const hang = f.held && low > 0 ? Math.max(0, low - (w.kind === CLIP ? 0.012 : 0.002)) : 0
    springTo(f.hang, hang, 0.09, dt)
    const settle = Math.min(f.hang.x, Math.max(0, low))
    this.clearance[i] = Math.max(0, low - settle)
    t[0] += x
    t[1] += y + f.gy + fix - settle
    t[2] += z
  }

  /** The sprint clips have long suspended strides. Reach down with the nearer boot
   * before the final sole correction, so the entire trunk doesn't drop a handspan
   * between steps. Shorten only the free leg's reach as it extends. */
  private reachDown(slow: boolean): void {
    const P = this.j.pos
    for (let i = 0; i < 2; i++) {
      if (this.feet[i].held) continue
      // (what a foot was lifted by on purpose is not taken back)
      const low = this.clearance[i] - (slow ? Math.max(0, this.feet[i].oy.x) : 0)
      const down = Math.max(0, low - 0.012) * ramp(this.clearance[1 - i] - this.clearance[i], -0.25, 0)
      if (down < 1e-4) continue
      const t = TARGET[i]
      const hip = LEG_BONES[i].thigh * 3
      t[1] -= down
      const x = t[0] - P[hip]
      const z = t[2] - P[hip + 2]
      const reach = this.rest.leg * LEGS.drop.reach
      const y = P[hip + 1] - t[1]
      const span = Math.sqrt(Math.max(0.04, reach * reach - y * y))
      const k = Math.min(1, span / (Math.sqrt(x * x + z * z) || 1))
      const shorten = (1 - k) * ramp(down, 0, 0.14)
      t[0] -= x * shorten
      t[2] -= z * shorten
    }
  }

  /** Lower the hips so that both legs reach, and let them follow the feet at rest. */
  private hips(pose: Pose, w: LegsWant, hipX: number, hipZ: number, reserve: number): void {
    const { rest, j } = this
    const { dt } = this.now
    const P = j.pos
    let need = 0
    let dip = 0
    let fx = 0
    let fz = 0
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i]
      const b = LEG_BONES[i]
      const o = b.thigh * 3
      const t = TARGET[i]
      if (f.held) {
        dip = Math.max(dip, -f.gy)
        const a = b.foot * 3
        const x = P[a] - P[o]
        const y = P[a + 1] - P[o + 1]
        const z = P[a + 2] - P[o + 2]
        const was = Math.sqrt(x * x + y * y + z * z)
        const reach = Math.max(rest.leg * (LEGS.drop.reach + LEGS.drop.walk * this.now.walk), Math.min(was, rest.leg * 0.999))
        const tx = t[0] - P[o]
        const tz = t[2] - P[o + 2]
        const flat = Math.min(reach * 0.96, Math.sqrt(tx * tx + tz * tz))
        need = Math.max(need, P[o + 1] - t[1] - Math.sqrt(reach * reach - flat * flat))
      }
      if (w.kind === STAND) {
        fx += f.dx * 0.5
        fz += f.dz * 0.5
        if (f.p >= 0) {
          // over the other foot while this one is in the air
          const s = LEGS.follow.step * smooth(Math.min(f.p, 1 - f.p) * 4)
          const at = TARGET[1 - i]
          const x = at[0] - hipX
          const z = at[2] - hipZ
          const l = Math.sqrt(x * x + z * z) || 1
          fx += (x / l) * s
          fz += (z / l) * s
        }
      }
    }
    const F = LEGS.follow
    const k = w.kind === STAND ? F.share : 0
    const l = Math.sqrt(fx * fx + fz * fz) * k
    const cut = l > F.most ? F.most / l : 1
    springTo(this.swayX, fx * k * cut, F.time, dt)
    springTo(this.swayZ, fz * k * cut, F.time, dt)
    const D = LEGS.drop
    const to = clamp(need, reserve, w.kind === GAIT ? D.run + Math.min(LEGS.dip, dip) : D.most)
    springTo(this.drop, to, to > this.drop.x ? D.down : D.up, dt)
    const d = Math.max(0, this.drop.x)
    if (d < 1e-5) return
    pose.hips[1] -= d / rest.leg
    P[BONE.pelvis * 3 + 1] -= d
    for (let i = 0; i < 2; i++) {
      const b = LEG_BONES[i]
      P[b.thigh * 3 + 1] -= d
      P[b.calf * 3 + 1] -= d
      P[b.foot * 3 + 1] -= d
      P[b.ball * 3 + 1] -= d
    }
  }
}
