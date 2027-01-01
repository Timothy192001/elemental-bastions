// A tail that lies against the body lies flat on it. Its width always came from the hips' left, so one that is blown forward
// along a thigh stood on edge there, half of it inside the robe. Pure.
import { ROWS, TAILS } from '../hero-waist-sash/rules.ts'
import { LIE } from './rules.ts'

/** What it reads and turns in `hero-waist-sash`'s `Tails`: a tail's middle line, how far the body has pushed each row of
 *  both tails, and the hips' left, up and back with the knot's place. */
export interface Laid { line: Float64Array; push: Float64Array; axes: Float64Array }

/** Which way each tail faces: outward from the body, eased. */
export class Lie {
  private readonly faces = new Float64Array(TAILS.length * 3)
  private readonly left = new Float64Array(3)
  private fresh = true

  reset(): void {
    this.fresh = true
  }

  /** Before tail `t` is made into cloth: lays it on the robe and turns its width along the body. `back` undoes the turn. */
  turn(t: number, dt: number, of: Laid): void {
    const { line, push, axes } = of
    const { faces, left } = this
    let px = 0, py = 0, pz = 0
    for (let r = 1; r < ROWS; r++) {
      const k = (t * ROWS + r) * 3
      px += push[k]
      py += push[k + 1]
      pz += push[k + 2]
    }
    const p = Math.sqrt(px * px + py * py + pz * pz)
    const share = p / (ROWS - 1) / LIE.flat
    const u = share < 1 ? share : 1
    const flat = u * u * (3 - 2 * u)
    const m = p > 1e-9 ? 1 / p : 0
    px *= m
    py *= m
    pz *= m
    const f = t * 3
    const ease = this.fresh ? 1 : 1 - Math.exp(-dt / LIE.turn)
    faces[f] += (axes[6] + (px - axes[6]) * flat - faces[f]) * ease
    faces[f + 1] += (axes[7] + (py - axes[7]) * flat - faces[f + 1]) * ease
    faces[f + 2] += (axes[8] + (pz - axes[8]) * flat - faces[f + 2]) * ease
    if (t === TAILS.length - 1) this.fresh = false
    const over = LIE.over * flat
    for (let r = 1; r < ROWS; r++) {
      const s = r < 6 ? r / 6 : 1, i = r * 3
      line[i] += px * over * s
      line[i + 1] += py * over * s
      line[i + 2] += pz * over * s
    }
    left[0] = axes[0]
    left[1] = axes[1]
    left[2] = axes[2]
    const e = (ROWS - 1) * 3
    const tx = line[e] - line[0], ty = line[e + 1] - line[1], tz = line[e + 2] - line[2]
    // along x outward: across the tail, in the body's surface
    const x = ty * faces[f + 2] - tz * faces[f + 1], y = tz * faces[f] - tx * faces[f + 2], z = tx * faces[f + 1] - ty * faces[f]
    const l = Math.sqrt(x * x + y * y + z * z)
    if (l < 1e-3) return
    axes[0] = x / l
    axes[1] = y / l
    axes[2] = z / l
  }

  /** The hips' left as it was: the knot is tied by it. */
  back(of: Laid): void {
    of.axes[0] = this.left[0]
    of.axes[1] = this.left[1]
    of.axes[2] = this.left[2]
  }
}
