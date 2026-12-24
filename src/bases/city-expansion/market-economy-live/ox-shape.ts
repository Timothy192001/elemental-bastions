// The draught ox as a body (pure numbers): muscles as soft volumes that run into each other, a skin drawn over them, and
// which bone carries which bit of it. Metres; it stands on y = 0 and looks along +z, its withers at about 1.42.

export type V3 = [number, number, number]

/** The bones, each with its parent and where it sits in the standing animal. */
export const OX_BONES = [
  ['body', -1, [0, 1.05, -0.1]],
  ['neck', 0, [0, 1.2, 0.56]],
  ['head', 1, [0, 1.33, 1.06]],
  ['tail', 0, [0, 1.27, -0.93]],
  ['fl0', 0, [0.19, 1.02, 0.5]], ['fl1', 4, [0.18, 0.42, 0.47]], ['fl2', 5, [0.18, 0.13, 0.455]],
  ['fr0', 0, [-0.19, 1.02, 0.5]], ['fr1', 7, [-0.18, 0.42, 0.47]], ['fr2', 8, [-0.18, 0.13, 0.455]],
  ['hl0', 0, [0.17, 1.02, -0.62]], ['hl1', 10, [0.17, 0.52, -0.84]], ['hl2', 11, [0.17, 0.13, -0.77]],
  ['hr0', 0, [-0.17, 1.02, -0.62]], ['hr1', 13, [-0.17, 0.52, -0.84]], ['hr2', 14, [-0.17, 0.13, -0.77]],
] as const satisfies readonly (readonly [string, number, readonly [number, number, number]])[]

/** One volume: from `a` to `b`, `ra` and `rb` thick, `flat` times as wide as tall, blended over `k`, moved by `bone`. */
interface Muscle { a: V3; b: V3; ra: number; rb: number; flat: number; k: number; bone: number }
const M = (bone: number, a: V3, b: V3, ra: number, rb: number, k = 0.08, flat = 1): Muscle => ({ a, b, ra, rb, flat, k, bone })

function muscles(shag: number): Muscle[] {
  const c = 0.006 + shag * 0.014
  const list: Muscle[] = [
    // the barrel, deep behind the elbows, tucked up to the flank
    M(0, [0, 0.98, 0.3], [0, 0.99, -0.42], 0.335, 0.34, 0.1, 0.94),
    M(0, [0, 0.87, 0.12], [0, 0.9, -0.32], 0.275 + c, 0.25 + c, 0.12, 0.96),
    // withers and the straight back, croup and pin bones
    M(0, [0, 1.24, 0.42], [0, 1.225, -0.62], 0.14, 0.13, 0.14, 1.15),
    M(0, [0, 1.14, -0.55], [0, 1.1, -0.76], 0.225, 0.19, 0.1, 1.05),
    M(0, [0.15, 1.22, -0.5], [0.09, 1.2, -0.87], 0.07, 0.06, 0.09),
    M(0, [-0.15, 1.22, -0.5], [-0.09, 1.2, -0.87], 0.07, 0.06, 0.09),
    // the brisket between the forelegs
    M(0, [0, 0.86, 0.5], [0, 0.93, 0.66], 0.2, 0.16, 0.12, 0.95),
    // neck, its crest, the loose skin of the throat
    M(1, [0, 1.14, 0.52], [0, 1.27, 0.98], 0.225, 0.135, 0.13, 0.82),
    M(1, [0, 1.31, 0.42], [0, 1.37, 0.92], 0.1, 0.07, 0.12, 0.9),
    M(1, [0, 0.86, 0.68], [0, 1.1, 1.0], 0.075 + c, 0.045 + c, 0.1, 0.5),
    // skull: broad poll and brow, cheeks, a long face, the wide muzzle and jaw
    M(2, [0, 1.36, 1.07], [0, 1.3, 1.17], 0.105, 0.105, 0.06, 1.16),
    M(2, [0, 1.25, 1.14], [0, 1.1, 1.36], 0.1, 0.07, 0.06, 0.95),
    M(2, [0, 1.17, 1.13], [0, 1.03, 1.35], 0.075, 0.048, 0.06, 0.9),
    M(2, [0, 1.055, 1.41], [0, 1.03, 1.435], 0.073, 0.07, 0.05, 1.12),
    M(2, [0, 0.985, 1.375], [0, 0.98, 1.4], 0.038, 0.036, 0.035, 1.25),
    M(2, [0.088, 1.285, 1.15], [0.075, 1.25, 1.2], 0.034, 0.03, 0.04),
    M(2, [-0.088, 1.285, 1.15], [-0.075, 1.25, 1.2], 0.034, 0.03, 0.04),
  ]
  for (const [s, f, h] of [[1, 4, 10], [-1, 7, 13]] as const) {
    list.push(
      // foreleg: shoulder blade, upper arm, forearm, knee, cannon, fetlock
      M(0, [s * 0.15, 1.24, 0.38], [s * 0.21, 0.98, 0.56], 0.1, 0.13, 0.11, 0.8),
      M(f, [s * 0.2, 0.96, 0.54], [s * 0.19, 0.76, 0.42], 0.135, 0.105, 0.1, 0.85),
      M(f, [s * 0.19, 0.76, 0.44], [s * 0.18, 0.44, 0.475], 0.098, 0.056, 0.06, 0.9),
      M(f + 1, [s * 0.18, 0.43, 0.48], [s * 0.18, 0.38, 0.478], 0.062, 0.05, 0.04, 0.95),
      M(f + 1, [s * 0.18, 0.38, 0.47], [s * 0.18, 0.15, 0.458], 0.041 + c * 0.5, 0.04 + c, 0.04),
      M(f + 2, [s * 0.18, 0.135, 0.455], [s * 0.18, 0.11, 0.465], 0.055 + c, 0.05 + c, 0.03),
      // hind leg: thigh, gaskin, hock with its point, cannon, fetlock
      M(h, [s * 0.17, 1.06, -0.6], [s * 0.2, 0.8, -0.56], 0.19, 0.145, 0.12, 0.74),
      M(h, [s * 0.17, 0.98, -0.78], [s * 0.18, 0.74, -0.74], 0.12, 0.09, 0.1, 0.8),
      M(h, [s * 0.2, 0.78, -0.6], [s * 0.17, 0.53, -0.81], 0.115, 0.05, 0.08, 0.8),
      M(h + 1, [s * 0.17, 0.57, -0.87], [s * 0.17, 0.46, -0.83], 0.034, 0.056, 0.05, 0.85),
      M(h + 1, [s * 0.17, 0.46, -0.83], [s * 0.17, 0.15, -0.775], 0.047 + c * 0.5, 0.041 + c, 0.04),
      M(h + 2, [s * 0.17, 0.135, -0.77], [s * 0.17, 0.11, -0.755], 0.055 + c, 0.05 + c, 0.03),
    )
  }
  return list
}

function to(m: Muscle, x: number, y: number, z: number): number {
  const ax = x / m.flat - m.a[0] / m.flat, ay = y - m.a[1], az = z - m.a[2]
  const bx = (m.b[0] - m.a[0]) / m.flat, by = m.b[1] - m.a[1], bz = m.b[2] - m.a[2]
  const t = Math.min(1, Math.max(0, (ax * bx + ay * by + az * bz) / (bx * bx + by * by + bz * bz)))
  return (Math.hypot(ax - bx * t, ay - by * t, az - bz * t) - (m.ra + (m.rb - m.ra) * t)) * Math.min(1, m.flat)
}

export class OxBody {
  readonly list: Muscle[]
  private readonly boxes: number[][]
  constructor(shag: number) {
    this.list = muscles(shag)
    this.boxes = this.list.map((m) => [0, 1, 2].flatMap((i) => { const r = Math.max(m.ra, m.rb) * (i ? 1 : Math.max(1, m.flat)) + 0.17; return [Math.min(m.a[i], m.b[i]) - r, Math.max(m.a[i], m.b[i]) + r] }))
  }
  /** Metres outside the skin; below 0 inside. */
  at(x: number, y: number, z: number): number {
    let d = 0.17
    for (let i = 0; i < this.list.length; i++) {
      const b = this.boxes[i]
      if (x < b[0] || x > b[1] || y < b[2] || y > b[3] || z < b[4] || z > b[5]) continue
      const m = this.list[i], e = to(m, x, y, z)
      const h = Math.max(0, 1 - Math.abs(d - e) / m.k)
      d = Math.min(d, e) - h * h * m.k * 0.25
    }
    return d
  }
  slope(x: number, y: number, z: number): V3 {
    const e = 0.006
    const g: V3 = [this.at(x + e, y, z) - this.at(x - e, y, z), this.at(x, y + e, z) - this.at(x, y - e, z), this.at(x, y, z + e) - this.at(x, y, z - e)]
    const l = Math.hypot(...g) || 1
    return [g[0] / l, g[1] / l, g[2] / l]
  }
  /** The skin along a ray from inside: where a strap lies. */
  out(from: V3, dir: V3, lift: number): V3 {
    let t = 0
    for (let i = 0; i < 60; i++) {
      const d = this.at(from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t)
      if (d > -0.001) break
      t += Math.max(0.002, -d * 0.6)
    }
    t += lift
    return [from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t]
  }
  /** The four bones that carry a point, and how much each does. */
  carriers(x: number, y: number, z: number): { bones: number[]; shares: number[] } {
    const near = new Map<number, number>()
    for (const m of this.list) {
      const d = Math.max(0, to(m, x, y, z))
      const w = Math.exp(-d / 0.032)
      if (w > (near.get(m.bone) ?? 0)) near.set(m.bone, w)
    }
    const best = [...near].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const sum = best.reduce((s, [, w]) => s + w, 0)
    while (best.length < 4) best.push([0, 0])
    return { bones: best.map(([b]) => b), shares: best.map(([, w]) => w / sum) }
  }
}

export interface Skin { readonly points: Float32Array; readonly normals: Float32Array; readonly index: Uint32Array }

/** Draws a skin over the volumes (surface nets on a grid of `cell` metres), then lays every corner right onto it. A piece
 *  of work that can be laid down at every `yield`, so that no frame has to wait for it. */
export function* skinOf(body: OxBody, cell: number): Generator<void, Skin> {
  const min = [-0.45, 0.05, -1.1], max = [0.45, 1.55, 1.6]
  const n = min.map((lo, i) => Math.ceil((max[i] - lo) / cell) + 1)
  const field = new Float32Array(n[0] * n[1] * n[2])
  const F = (i: number, j: number, k: number): number => (k * n[1] + j) * n[0] + i
  // (both halves are alike: half the work)
  const half = Math.ceil(n[0] / 2)
  const x0 = -((n[0] - 1) / 2) * cell
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < half; i++) {
      field[F(i, j, k)] = field[F(n[0] - 1 - i, j, k)] = body.at(x0 + i * cell, min[1] + j * cell, min[2] + k * cell)
    }
    yield
  }
  const cellAt = new Int32Array(field.length).fill(-1)
  const p: number[] = [], normals: number[] = [], index: number[] = []
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    if (i === 0 && j % 8 === 0) yield
    let cuts = 0, sx = 0, sy = 0, sz = 0
    const f = (a: number): number => field[F(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))]
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      if (a & bit) continue
      const u = f(a), w = f(a | bit)
      if (u < 0 === w < 0) continue
      const t = u / (u - w)
      sx += (a & 1) + (bit === 1 ? t : 0)
      sy += ((a >> 1) & 1) + (bit === 2 ? t : 0)
      sz += (a >> 2) + (bit === 4 ? t : 0)
      cuts++
    }
    if (!cuts) continue
    let q: V3 = [x0 + (i + sx / cuts) * cell, min[1] + (j + sy / cuts) * cell, min[2] + (k + sz / cuts) * cell]
    let g = body.slope(...q)
    for (let r = 0; r < 2; r++) {
      const d = Math.max(-cell, Math.min(cell, body.at(...q)))
      q = [q[0] - g[0] * d, q[1] - g[1] * d, q[2] - g[2] * d]
      g = body.slope(...q)
    }
    cellAt[F(i, j, k)] = p.length / 3
    p.push(...q)
    normals.push(...g)
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) index.push(a, c, b, a, d, c)
    else index.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const here = field[F(i, j, k)] < 0
    if (here !== field[F(i + 1, j, k)] < 0) quad(cellAt[F(i, j - 1, k - 1)], cellAt[F(i, j, k - 1)], cellAt[F(i, j, k)], cellAt[F(i, j - 1, k)], !here)
    if (here !== field[F(i, j + 1, k)] < 0) quad(cellAt[F(i - 1, j, k - 1)], cellAt[F(i - 1, j, k)], cellAt[F(i, j, k)], cellAt[F(i, j, k - 1)], !here)
    if (here !== field[F(i, j, k + 1)] < 0) quad(cellAt[F(i - 1, j - 1, k)], cellAt[F(i, j - 1, k)], cellAt[F(i, j, k)], cellAt[F(i - 1, j, k)], !here)
  }
  return { points: new Float32Array(p), normals: new Float32Array(normals), index: new Uint32Array(index) }
}

// ---- the walk ----

export const GAIT = {
  /** Metres a whole round of the four feet covers, and the share of it that a foot stands. */
  round: 1.12, stand: 0.64,
  lift: { fore: 0.11, hind: 0.085 },
  /** When each foot comes down: left hind, left fore, right hind, right fore. */
  beat: { hl: 0, fl: 0.25, hr: 0.5, fr: 0.75 },
} as const

export interface LegAngles { readonly upper: number; readonly lower: number; readonly foot: number }

/** Bends one leg so that its fetlock is `dz` ahead of and `dy` above where it stands. `drop`: how far the body hangs lower. */
export function bendLeg(which: 'fore' | 'hind', dz: number, dy: number, curl: number): LegAngles {
  const at = which === 'fore' ? 4 : 10
  const [A, B, C] = [OX_BONES[at][2], OX_BONES[at + 1][2], OX_BONES[at + 2][2]]
  const ang = (y: number, z: number): number => Math.atan2(z, -y)
  const u = Math.hypot(B[1] - A[1], B[2] - A[2]), l = Math.hypot(C[1] - B[1], C[2] - B[2])
  const ty = C[1] - A[1] + dy, tz = C[2] - A[2] + dz
  const d = Math.min(Math.hypot(ty, tz), (u + l) * 0.9995)
  const a = Math.acos(Math.min(1, Math.max(-1, (u * u + d * d - l * l) / (2 * u * d))))
  const aim = ang(ty, tz)
  // the knee folds forward, the hock backward
  const up = aim + (which === 'fore' ? a : -a)
  const ky = -Math.cos(up) * u, kz = Math.sin(up) * u
  const ey = -Math.cos(aim) * d, ez = Math.sin(aim) * d
  const low = ang(ey - ky, ez - kz)
  const upper = ang(B[1] - A[1], B[2] - A[2]) - up
  const lower = ang(C[1] - B[1], C[2] - B[2]) - low - upper
  return { upper, lower, foot: -(upper + lower) + curl }
}

/** Where a foot is at `phase` (0-1, 0: it comes down) with the animal walking at full stride `k` 0-1. */
export function footAt(which: 'fore' | 'hind', phase: number, k: number): { dz: number; dy: number; curl: number } {
  const reach = (GAIT.round * GAIT.stand) / 2
  const f = phase - Math.floor(phase)
  if (f < GAIT.stand) return { dz: reach * (1 - (2 * f) / GAIT.stand) * k, dy: 0, curl: 0 }
  const t = (f - GAIT.stand) / (1 - GAIT.stand)
  const s = t * t * (3 - 2 * t)
  return { dz: reach * (2 * s - 1) * k, dy: GAIT.lift[which] * Math.sin(t * Math.PI) ** 1.2 * k, curl: Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.75 * k }
}
