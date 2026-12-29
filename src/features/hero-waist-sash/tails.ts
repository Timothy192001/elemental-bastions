// The sash as a shape: a knot at the hip and two tails of folded cloth, written into fixed arrays each frame. Pure. The
// chain it follows (its swing, the wind and the stream of a run) is the one `astra-ref-ribbon-speed` works out already.
import { COLS, KNOT_RINGS, KNOT_ROUND, ROWS, SASH, TAILS } from './rules.ts'

/** m between two points of the chain, and how many links it has (`LENGTH`, `LINKS` in astra-ref-ribbon-speed). */
export interface Chain { points: Float64Array; link: number }

/** Where the joints are in `Tails.joints`, three numbers each. */
export const JOINT = { pelvis: 0, spine: 3, head: 6, hipL: 9, kneeL: 12, ankleL: 15, hipR: 18, kneeR: 21, ankleR: 24 } as const

/** m: the knot, half as long and half as thick */
const KNOT = [0.031, 0.026] as const
const TAIL_CORNERS = ROWS * COLS
const KNOT_AT = TAIL_CORNERS * TAILS.length
export const CORNERS = KNOT_AT + KNOT_ROUND * KNOT_RINGS

const unit = (v: number): number => (v > 0 ? Math.min(1, v) : 0)
const ease = (v: number): number => { const u = unit(v); return u * u * (3 - 2 * u) }

export class Tails {
  /** World places of the joints of `JOINT`, filled in before each `step`. */
  readonly joints = new Float64Array(27)
  readonly position = new Float32Array(CORNERS * 3)
  readonly normal = new Float32Array(CORNERS * 3)
  readonly color = new Float32Array(CORNERS * 3)
  readonly uv = new Float32Array(CORNERS * 2)
  readonly index: Uint16Array

  /** both tails' middle lines, one after the other: from the knot, before and after the legs, and what the legs push */
  private readonly rel = new Float64Array(ROWS * TAILS.length * 3)
  private readonly push = new Float64Array(ROWS * TAILS.length * 3)
  private readonly line = new Float64Array(ROWS * 3)
  /** left, up, back of the hips, and the knot */
  private readonly axes = new Float64Array(12)
  /** worked out once: half width, fold and turn per corner of a tail */
  private readonly across = new Float64Array(KNOT_AT)
  private readonly fold = new Float64Array(KNOT_AT)
  private readonly drop = new Float64Array(KNOT_AT)
  private readonly turn = new Float64Array(ROWS * TAILS.length * 2)
  /** the knot in the hips' own axes: place and facing */
  private readonly knot = new Float64Array(KNOT_ROUND * KNOT_RINGS * 6)
  private fresh = true

  constructor() {
    const index: number[] = []
    for (let t = 0; t < TAILS.length; t++) {
      const T = TAILS[t]
      for (let r = 0; r < ROWS; r++) {
        const s = r / (ROWS - 1)
        const half = SASH.narrow + (SASH.wide - SASH.narrow) * ease(s / SASH.opens)
        const deep = SASH.shallow + (SASH.deep - SASH.shallow) * (1 - ease(s / 0.7))
        const angle = T.twist * s * s
        this.turn[(t * ROWS + r) * 2] = Math.cos(angle)
        this.turn[(t * ROWS + r) * 2 + 1] = Math.sin(angle)
        for (let c = 0; c < COLS; c++) {
          const i = t * TAIL_CORNERS + r * COLS + c
          const x = (c / (COLS - 1)) * 2 - 1
          const wave = Math.cos(x * Math.PI * SASH.folds + T.phase + s * 1.4)
          this.across[i] = x * half
          this.fold[i] = wave * deep
          this.drop[i] = r === ROWS - 1 ? x * T.slant : 0
          // light that does not get into the folds, nor under the knot
          const shade = (0.62 + 0.38 * ease(s / 0.22)) * (1 - 0.34 * (1 - 0.45 * s) * unit(-wave))
          this.color.fill(shade, i * 3, i * 3 + 3)
          this.uv[i * 2] = c / (COLS - 1)
          this.uv[i * 2 + 1] = s
          if (r < ROWS - 1 && c < COLS - 1) index.push(i, i + COLS, i + 1, i + 1, i + COLS, i + COLS + 1)
        }
      }
    }
    // The knot: a flattened ball, its cloth wound round it on the slant.
    for (let r = 0; r < KNOT_RINGS; r++) for (let c = 0; c < KNOT_ROUND; c++) {
      const n = r * KNOT_ROUND + c, i = KNOT_AT + n, k = n * 6
      const b = (r / (KNOT_RINGS - 1)) * Math.PI, a = (c / KNOT_ROUND) * Math.PI * 2
      const wrap = Math.cos(3 * b + 2 * a)
      const x = Math.cos(b), y = Math.sin(b) * Math.cos(a), z = Math.sin(b) * Math.sin(a)
      const size = 1 + 0.07 * wrap * Math.sin(b)
      this.knot[k] = x * KNOT[0] * size
      this.knot[k + 1] = y * KNOT[1] * size
      this.knot[k + 2] = z * KNOT[1] * size
      const nx = x / KNOT[0], ny = y / KNOT[1], nz = z / KNOT[1], l = Math.sqrt(nx * nx + ny * ny + nz * nz)
      this.knot[k + 3] = nx / l
      this.knot[k + 4] = ny / l
      this.knot[k + 5] = nz / l
      this.color.fill(0.78 + 0.22 * wrap, i * 3, i * 3 + 3)
      this.uv[i * 2] = 0.3 + 0.4 * (c / KNOT_ROUND)
      this.uv[i * 2 + 1] = 0.1 + 0.2 * (r / KNOT_RINGS)
      const next = KNOT_AT + r * KNOT_ROUND + ((c + 1) % KNOT_ROUND)
      if (r < KNOT_RINGS - 1) index.push(i, next, i + KNOT_ROUND, next, next + KNOT_ROUND, i + KNOT_ROUND)
    }
    this.index = Uint16Array.from(index)
  }

  /** The next `step` begins anew: another body, or the same one somewhere else. */
  reset(): void {
    this.fresh = true
  }

  step(dt: number, chain: Chain): void {
    this.hips()
    for (let t = 0; t < TAILS.length; t++) {
      this.lay(t, dt, chain)
      this.cloth(t)
    }
    this.tie()
    this.fresh = false
  }

  /** The hips' own axes and the knot, from the joints, so that it stays on the belt however the body leans. */
  private hips(): void {
    const j = this.joints, a = this.axes
    let lx = j[9] - j[18], ly = j[10] - j[19], lz = j[11] - j[20]
    let l = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1
    lx /= l; ly /= l; lz /= l
    let ux = j[3] - j[0], uy = j[4] - j[1], uz = j[5] - j[2]
    const d = ux * lx + uy * ly + uz * lz
    ux -= d * lx; uy -= d * ly; uz -= d * lz
    l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1
    ux /= l; uy /= l; uz /= l
    // (up x left: the back)
    const bx = uy * lz - uz * ly, by = uz * lx - ux * lz, bz = ux * ly - uy * lx
    a[0] = lx; a[1] = ly; a[2] = lz
    a[3] = ux; a[4] = uy; a[5] = uz
    // (up x left points behind for a figure whose left is +X, up +Y and forward +Z: it comes out as -Z)
    a[6] = bx; a[7] = by; a[8] = bz
    for (let k = 0; k < 3; k++) a[9 + k] = j[k] + a[k] * SASH.left + a[3 + k] * SASH.up + a[6 + k] * SASH.back
  }

  /** One tail's middle line: along the chain, round the legs, over the ground, and as long as it was cut. */
  private lay(t: number, dt: number, chain: Chain): void {
    const { rel, push, line, axes, joints: j, fresh } = this
    const T = TAILS[t], g = chain.points
    const seg = T.length / (ROWS - 1), last = g.length / 3 - 1
    const follow = fresh || !T.lag ? 1 : 1 - Math.exp(-dt / T.lag)
    const out = 1 - Math.exp(-dt / SASH.out), home = 1 - Math.exp(-dt / SASH.home)
    const floor = Math.min(j[16] - 0.06, j[25] - 0.06, j[1] - 0.1, j[7] - 0.12) + SASH.hem
    line[0] = axes[9]; line[1] = axes[10]; line[2] = axes[11]
    for (let r = 1; r < ROWS; r++) {
      const i = r * 3, k = (t * ROWS + r) * 3
      const s = r * seg, f = Math.min(last - 0.001, s / chain.link), n = Math.floor(f), u = f - n
      // a smooth curve through the chain's joints
      const p1 = n * 3, p2 = p1 + 3, p0 = n ? p1 - 3 : p1, p3 = n + 2 <= last ? p2 + 3 : p2
      const w0 = ((-0.5 * u + 1) * u - 0.5) * u, w1 = (1.5 * u - 2.5) * u * u + 1
      const w2 = ((-1.5 * u + 2) * u + 0.5) * u, w3 = (0.5 * u - 0.5) * u * u
      for (let c = 0; c < 3; c++) {
        const to = w0 * g[p0 + c] + w1 * g[p1 + c] + w2 * g[p2 + c] + w3 * g[p3 + c] - g[c] + axes[c] * T.splay * s
        rel[k + c] += (to - rel[k + c]) * follow
      }
      const x = axes[9] + rel[k], y = axes[10] + rel[k + 1], z = axes[11] + rel[k + 2]
      // out of the seat, both thighs and both shins; what is nearly in the middle goes out behind
      let px = 0, py = 0, pz = 0
      for (let b = 0; b < 5; b++) {
        const from = b === 0 ? 0 : b < 3 ? 9 + (b - 1) * 3 : 18 + (b - 3) * 3
        const radius = b === 0 ? SASH.seat : b === 1 || b === 3 ? SASH.thigh : SASH.shin
        const ax = j[from], ay = j[from + 1], az = j[from + 2]
        let ex = 0, ey = 0, ez = 0
        if (b) { ex = j[from + 3] - ax; ey = j[from + 4] - ay; ez = j[from + 5] - az }
        const qx = x + px - ax, qy = y + py - ay, qz = z + pz - az
        const e = ex * ex + ey * ey + ez * ez
        const h = e > 0 ? Math.max(0, Math.min(1, (qx * ex + qy * ey + qz * ez) / e)) : 0
        const dx = qx - h * ex, dy = qy - h * ey, dz = qz - h * ez
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (d >= radius) continue
        const bias = 0.8 * (radius - d)
        const mx = dx + axes[6] * bias, my = dy + axes[7] * bias, mz = dz + axes[8] * bias
        const m = radius / (Math.sqrt(mx * mx + my * my + mz * mz) || 1)
        px += mx * m - dx; py += my * m - dy; pz += mz * m - dz
      }
      const had = push[k] * push[k] + push[k + 1] * push[k + 1] + push[k + 2] * push[k + 2]
      const ease = fresh ? 1 : px * px + py * py + pz * pz > had ? out : home
      push[k] += (px - push[k]) * ease
      push[k + 1] += (py - push[k + 1]) * ease
      push[k + 2] += (pz - push[k + 2]) * ease
      let vx = x + push[k] - line[i - 3], vz = z + push[k + 2] - line[i - 1]
      const vy = Math.max(y + push[k + 1], floor) - line[i - 2]
      const v = Math.sqrt(vx * vx + vy * vy + vz * vz)
      if (v < 1e-6) { vx = 0; vz = 0 }
      const m = v < 1e-6 ? 0 : seg / v
      line[i] = line[i - 3] + vx * m
      line[i + 1] = line[i - 2] + (m ? vy * m : -seg)
      line[i + 2] = line[i - 1] + vz * m
    }
  }

  /** Folded cloth along that line: corners first, then the way each one faces. */
  private cloth(t: number): void {
    const { line, axes, position: p, normal: n, across, fold, drop, turn } = this
    const at = t * TAIL_CORNERS
    let wx = axes[0], wy = axes[1], wz = axes[2]
    for (let r = 0; r < ROWS; r++) {
      const a = Math.max(0, r - 1) * 3, b = Math.min(ROWS - 1, r + 1) * 3, i = r * 3
      let tx = line[b] - line[a], ty = line[b + 1] - line[a + 1], tz = line[b + 2] - line[a + 2]
      let l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1
      tx /= l; ty /= l; tz /= l
      // The width is carried down the line, always square to it.
      const d = wx * tx + wy * ty + wz * tz
      wx -= d * tx; wy -= d * ty; wz -= d * tz
      l = Math.sqrt(wx * wx + wy * wy + wz * wz)
      if (l < 1e-4) { wx = axes[6]; wy = axes[7]; wz = axes[8]; l = 1 }
      wx /= l; wy /= l; wz /= l
      const nx = wy * tz - wz * ty, ny = wz * tx - wx * tz, nz = wx * ty - wy * tx
      const c = turn[(t * ROWS + r) * 2], s = turn[(t * ROWS + r) * 2 + 1]
      const ux = wx * c + nx * s, uy = wy * c + ny * s, uz = wz * c + nz * s
      const fx = nx * c - wx * s, fy = ny * c - wy * s, fz = nz * c - wz * s
      for (let k = 0; k < COLS; k++) {
        const m = at + r * COLS + k, o = m * 3
        const w = across[m], f = fold[m], e = drop[m]
        p[o] = line[i] + ux * w + fx * f + tx * e
        p[o + 1] = line[i + 1] + uy * w + fy * f + ty * e
        p[o + 2] = line[i + 2] + uz * w + fz * f + tz * e
      }
    }
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
      const o = (at + r * COLS + k) * 3
      const a = r ? o - COLS * 3 : o, b = r < ROWS - 1 ? o + COLS * 3 : o
      const c = k ? o - 3 : o, d = k < COLS - 1 ? o + 3 : o
      const ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2]
      const bx = p[d] - p[c], by = p[d + 1] - p[c + 1], bz = p[d + 2] - p[c + 2]
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx
      const l = Math.sqrt(x * x + y * y + z * z) || 1
      n[o] = x / l
      n[o + 1] = y / l
      n[o + 2] = z / l
    }
  }

  private tie(): void {
    const { knot, axes: a, position: p, normal: n } = this
    for (let i = 0; i < KNOT_ROUND * KNOT_RINGS; i++) {
      const k = i * 6, o = (KNOT_AT + i) * 3
      for (let c = 0; c < 3; c++) {
        p[o + c] = a[9 + c] + knot[k] * a[c] + knot[k + 1] * a[3 + c] + knot[k + 2] * a[6 + c]
        n[o + c] = knot[k + 3] * a[c] + knot[k + 4] * a[3 + c] + knot[k + 5] * a[6 + c]
      }
    }
  }
}
