// Seeded noise that wraps at the edge of the picture, so every texture made from it tiles. Pure.
import { makeRng } from '../../core/index.ts'

export function smooth(a: number, b: number, x: number): number {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a)
  return t * t * (3 - 2 * t)
}

/** The stone a point lies on, and how far it is from that stone's edge. */
export interface CellHit {
  i: number
  j: number
  /** Metres to the edge shared with the next stone. */
  edge: number
  /** The point from the stone's middle, metres. */
  dx: number
  dy: number
}

export class Noise {
  private perm = new Uint8Array(512)
  private vals = new Float32Array(256)

  constructor(seed: number) {
    const rng = makeRng(seed)
    for (let i = 0; i < 256; i++) {
      this.perm[i] = i
      this.vals[i] = rng()
    }
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const t = this.perm[i]
      this.perm[i] = this.perm[j]
      this.perm[j] = t
    }
    this.perm.copyWithin(256, 0, 256)
  }

  /** 0..1, one number per whole-number cell; `k` picks another set. */
  cell(i: number, j: number, k = 0): number {
    const p = this.perm
    return this.vals[p[p[p[k & 255] + (i & 255)] + (j & 255)]]
  }

  /** Smooth noise 0..1 over u, v in 0..1, with `fu` x `fv` (whole, up to 256) features across the picture. */
  at(u: number, v: number, fu: number, fv: number, k = 0): number {
    const x = u * fu
    const y = v * fv
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    let fx = x - xi
    let fy = y - yi
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    const x0 = ((xi % fu) + fu) % fu
    const y0 = ((yi % fv) + fv) % fv
    const x1 = x0 + 1 === fu ? 0 : x0 + 1
    const y1 = y0 + 1 === fv ? 0 : y0 + 1
    const a = this.cell(x0, y0, k)
    const b = this.cell(x1, y0, k)
    const c = this.cell(x0, y1, k)
    const d = this.cell(x1, y1, k)
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy
  }

  /** Layered noise 0..1; `fu * 2^(octaves - 1)` must stay within 256. */
  fbm(u: number, v: number, fu: number, fv: number, octaves: number, k = 0): number {
    let sum = 0
    let amp = 0.5
    let total = 0
    for (let o = 0; o < octaves; o++) {
      sum += this.at(u, v, fu << o, fv << o, k + o * 7) * amp
      total += amp
      amp *= 0.5
    }
    return sum / total
  }

  /** Fitted stones: `n` across and `m` up a square `size` metres wide. `brick` shifts every other row by half (m even). */
  stones(u: number, v: number, n: number, m: number, size: number, jitter: number, brick: boolean, out: CellHit): void {
    const sx = size / n
    const sy = size / m
    const x = u * size
    const y = v * size
    const ci = Math.floor(x / sx)
    const cj = Math.floor(y / sy)
    let d1 = Infinity
    let d2 = Infinity
    let ax = 0
    let ay = 0
    let bx = 0
    let by = 0
    for (let dj = -2; dj <= 2; dj++) {
      const j = cj + dj
      const wj = ((j % m) + m) % m
      const off = brick && wj % 2 === 1 ? 0.5 : 0
      for (let di = -2; di <= 2; di++) {
        const i = ci + di
        const wi = ((i % n) + n) % n
        const px = (i + 0.5 + off + (this.cell(wi, wj, 91) - 0.5) * jitter) * sx - x
        const py = (j + 0.5 + (this.cell(wi, wj, 92) - 0.5) * jitter) * sy - y
        const d = px * px + py * py
        if (d < d1) {
          d2 = d1
          bx = ax
          by = ay
          d1 = d
          ax = px
          ay = py
          out.i = wi
          out.j = wj
        } else if (d < d2) {
          d2 = d
          bx = px
          by = py
        }
      }
    }
    out.edge = (d2 - d1) / (2 * Math.max(1e-6, Math.hypot(bx - ax, by - ay)))
    out.dx = -ax
    out.dy = -ay
  }
}
