import type { SiegeField } from '../../bases/siege/field/index.ts'
import type { TrenchSegment } from '../siege-bf-trench-lines/plan.ts'

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// Bucket the capsule survey by square metre. The trench margin includes the
// timber lip. Only the road openings and the paths round the ends are passable.
export class Survey {
  private readonly first = new Int32Array(128 * 144).fill(-1)
  private readonly links: number[] = []
  private readonly walls: number[] = []
  private readonly south: number
  x = 0
  z = 0

  constructor(field: SiegeField, cuts: readonly TrenchSegment[]) {
    this.south = field.bounds.minZ
    for (const o of field.obstacles) this.add(o.a.x, o.a.z, o.b.x, o.b.z, o.radius + 0.47)
    for (const s of cuts) this.add(s.ax, s.az, s.bx, s.bz, s.kind === 'bay' ? 2 : 1.45)
  }

  private add(x: number, z: number, bx: number, bz: number, r: number): void {
    const dx = bx - x, dz = bz - z
    const i = this.walls.length
    this.walls.push(x, z, dx, dz, 1 / (dx * dx + dz * dz || 1), r)
    for (let b = Math.floor(Math.min(z, bz) - r); b <= Math.max(z, bz) + r; b++) {
      for (let a = Math.floor(Math.min(x, bx) - r); a <= Math.max(x, bx) + r; a++) {
        const k = (b - this.south) * 128 + a + 64
        const at = this.links.length
        this.links.push(i, this.first[k])
        this.first[k] = at
      }
    }
  }

  // Project along the obstacle normal. On a head-on approach choose a
  // consistent shoulder until clear so a file cannot get stuck at a pole.
  clear(direction: number): void {
    let x = clamp(this.x, -59.4, 59.4), z = Math.max(this.z, this.south + 0.5)
    const w = this.walls
    for (let pass = 0; pass < 3; pass++) {
      let changed = false
      const k = (Math.floor(z) - this.south) * 128 + Math.floor(x) + 64
      for (let j = this.first[k]; j >= 0; j = this.links[j + 1]) {
        const i = this.links[j], r = w[i + 5]
        const a = x - w[i], b = z - w[i + 1]
        const t = clamp((a * w[i + 2] + b * w[i + 3]) * w[i + 4], 0, 1)
        const dx = a - t * w[i + 2], dz = b - t * w[i + 3]
        const d2 = dx * dx + dz * dz
        if (d2 >= r * r) continue
        const d = Math.sqrt(d2)
        const nx = d ? dx / d : 1, nz = d ? dz / d : 0
        const slip = direction * (r - d) * 0.68
        x += nx * (r - d) - nz * slip
        z += nz * (r - d) + nx * slip
        changed = true
      }
      if (!changed) break
    }
    this.x = x
    this.z = z
  }
}
