// Pure way-finding for fortress maps (Tim, 11 Dec: the bases are solid now, so bots must walk round walls and in
// through the gates). A 2 m grid marks where the colliders block; a breadth-first distance field from a goal
// tells any cell which neighbour is a step nearer. A bot that cannot see its goal walks to the furthest cell down
// that field it can see. Fields are made on demand per goal (snapped to 4 m) and the last few are kept.

export interface PathCircle {
  x: number
  z: number
  r: number
}

export const FORT_PATH = {
  cell: 2,
  /** a cell is blocked when a circle reaches within this of its middle (the fighter's own size plus a little) */
  pad: 0.7,
  /** goals are snapped to this (m) so bots heading for one spot share a field */
  snap: 4,
  /** fields kept */
  keep: 12,
  /** cells looked ahead down a field for the furthest one in sight */
  ahead: 14,
} as const

const FAR = 0xffff

export class FortPaths {
  readonly n: number
  private readonly half: number
  private readonly blocked: Uint8Array
  private readonly fields = new Map<number, Uint16Array>()
  private readonly queue: Int32Array
  /** fields built so far (for the test hook) */
  made = 0

  constructor(half: number, circles: readonly PathCircle[]) {
    const C = FORT_PATH.cell
    this.half = half
    this.n = Math.ceil((half * 2) / C)
    this.blocked = new Uint8Array(this.n * this.n)
    this.queue = new Int32Array(this.n * this.n)
    this.mark(circles)
  }

  /** Re-mark the blocked cells (a gate opened) and drop every field. */
  rebuild(circles: readonly PathCircle[]): void {
    this.blocked.fill(0)
    this.fields.clear()
    this.mark(circles)
  }

  private mark(circles: readonly PathCircle[]): void {
    const C = FORT_PATH.cell
    for (const c of circles) {
      const r = c.r + FORT_PATH.pad
      const i0 = this.ix(c.x - r)
      const i1 = this.ix(c.x + r)
      const j0 = this.ix(c.z - r)
      const j1 = this.ix(c.z + r)
      for (let i = i0; i <= i1; i++) {
        const cx = -this.half + (i + 0.5) * C
        for (let j = j0; j <= j1; j++) {
          const cz = -this.half + (j + 0.5) * C
          if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < r * r) this.blocked[i * this.n + j] = 1
        }
      }
    }
  }

  private ix(v: number): number {
    return Math.max(0, Math.min(this.n - 1, Math.floor((v + this.half) / FORT_PATH.cell)))
  }

  private mid(i: number): number {
    return -this.half + (i + 0.5) * FORT_PATH.cell
  }

  isBlocked(x: number, z: number): boolean {
    return this.blocked[this.ix(x) * this.n + this.ix(z)] === 1
  }

  /** True when the straight line from a to b crosses no blocked cell. */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const len = Math.hypot(bx - ax, bz - az)
    const steps = Math.ceil(len / (FORT_PATH.cell * 0.5))
    for (let k = 1; k < steps; k++) {
      const t = k / steps
      if (this.isBlocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false
    }
    return true
  }

  /** The nearest open cell to (x, z) (a goal or a fighter inside a blocked cell), as a cell index. */
  private openCell(x: number, z: number): number {
    const i0 = this.ix(x)
    const j0 = this.ix(z)
    for (let r = 0; r < 12; r++) {
      for (let i = i0 - r; i <= i0 + r; i++) {
        for (let j = j0 - r; j <= j0 + r; j++) {
          if (i < 0 || j < 0 || i >= this.n || j >= this.n) continue
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue
          if (!this.blocked[i * this.n + j]) return i * this.n + j
        }
      }
    }
    return i0 * this.n + j0
  }

  /** The distance field (in cells, 8-way) to the goal, built once and kept. */
  field(gx: number, gz: number): Uint16Array {
    const S = FORT_PATH.snap
    const sx = Math.round(gx / S)
    const sz = Math.round(gz / S)
    const key = (sx + 1000) * 4000 + (sz + 1000)
    const have = this.fields.get(key)
    if (have) {
      // most recently used last
      this.fields.delete(key)
      this.fields.set(key, have)
      return have
    }
    const n = this.n
    const f = new Uint16Array(n * n).fill(FAR)
    const q = this.queue
    let head = 0
    let tail = 0
    const start = this.openCell(sx * S, sz * S)
    f[start] = 0
    q[tail++] = start
    while (head < tail) {
      const c = q[head++]
      const i = (c / n) | 0
      const j = c - i * n
      const d = f[c] + 1
      for (let di = -1; di <= 1; di++) {
        const ii = i + di
        if (ii < 0 || ii >= n) continue
        for (let dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue
          const jj = j + dj
          if (jj < 0 || jj >= n) continue
          const k = ii * n + jj
          if (f[k] !== FAR || this.blocked[k]) continue
          // no cutting a blocked corner diagonally
          if (di && dj && (this.blocked[ii * n + j] || this.blocked[i * n + jj])) continue
          f[k] = d
          q[tail++] = k
        }
      }
    }
    this.made++
    this.fields.set(key, f)
    if (this.fields.size > FORT_PATH.keep) this.fields.delete(this.fields.keys().next().value as number)
    return f
  }

  /**
   * Where to walk next from (x, z) toward (gx, gz): the goal itself when it is in sight, else the furthest cell
   * in sight a few steps down the goal's field. Null when no way is known (walk straight).
   */
  next(x: number, z: number, gx: number, gz: number): { x: number; z: number } | null {
    if (this.clear(x, z, gx, gz)) return null
    const f = this.field(gx, gz)
    const n = this.n
    let c = this.blocked[this.ix(x) * n + this.ix(z)] ? this.openCell(x, z) : this.ix(x) * n + this.ix(z)
    if (f[c] === FAR) return null
    let best = c
    for (let step = 0; step < FORT_PATH.ahead; step++) {
      const i = (c / n) | 0
      const j = c - i * n
      let down = c
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const ii = i + di
          const jj = j + dj
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
          const k = ii * n + jj
          if (f[k] < f[down]) down = k
        }
      }
      if (down === c) break
      c = down
      const ci = (c / n) | 0
      if (this.clear(x, z, this.mid(ci), this.mid(c - ci * n))) best = c
      else if (step > 1) break
    }
    const bi = (best / n) | 0
    return { x: this.mid(bi), z: this.mid(best - bi * n) }
  }
}
