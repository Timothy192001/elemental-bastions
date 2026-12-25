// Soft shade on the ground round everything that stands on it (pure): one byte a texel over the whole floor, from what
// the walker collides with. The strongest wins and nothing adds up, so a wall made of many boxes stays even.
import { inside, type Shape } from '../../bases/walker/index.ts'

export interface Area { minX: number; minZ: number; maxX: number; maxZ: number }

/** The yard and the quarter outside the gate. */
export const FLOOR: Readonly<Area> = { minX: -42, minZ: -42, maxX: 42, maxZ: 90 }

export const CONTACT = {
  /** metres the shade reaches: a share of the thing's height, within these */
  share: 0.55, least: 0.3, most: 1.7,
  /** the dark line right at the foot: how much of the whole, and how wide (m) */
  foot: 0.42, seam: 0.16,
} as const

/** 0..1 for a point `d` metres from something that shades `reach` metres. */
export function shadeAt(d: number, reach: number): number {
  if (d <= 0) return 1
  if (d >= reach) return 0
  const f = 1 - d / reach
  return (1 - CONTACT.foot) * f * f + CONTACT.foot * f * Math.exp(-d / CONTACT.seam)
}

function distance(s: Shape, x: number, z: number): number {
  if (inside(s, x, z)) return 0
  let best = Infinity
  for (let i = 0, j = s.pts.length - 1; i < s.pts.length; j = i++) {
    const [ax, az] = s.pts[j]
    const ex = s.pts[i][0] - ax
    const ez = s.pts[i][1] - az
    const l2 = ex * ex + ez * ez
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0
    const dx = x - ax - ex * u
    const dz = z - az - ez * u
    best = Math.min(best, dx * dx + dz * dz)
  }
  return Math.sqrt(best)
}

/** Fills `out` (`w` x `h`, x across, z down). Its rim stays clear, for what lies further out reads the rim. */
export function contactMap(shapes: readonly Shape[], w: number, h: number, out: Uint8Array, area: Area = FLOOR): void {
  out.fill(0)
  const px = w / (area.maxX - area.minX)
  const pz = h / (area.maxZ - area.minZ)
  for (const s of shapes) {
    const reach = Math.max(CONTACT.least, Math.min(CONTACT.most, s.height * CONTACT.share))
    const x0 = Math.max(1, Math.floor((s.minX - reach - area.minX) * px))
    const x1 = Math.min(w - 2, Math.ceil((s.maxX + reach - area.minX) * px))
    const z0 = Math.max(1, Math.floor((s.minZ - reach - area.minZ) * pz))
    const z1 = Math.min(h - 2, Math.ceil((s.maxZ + reach - area.minZ) * pz))
    for (let iz = z0; iz <= z1; iz++) {
      const z = (iz + 0.5) / pz + area.minZ
      for (let ix = x0; ix <= x1; ix++) {
        const at = iz * w + ix
        if (out[at] === 255) continue
        const v = Math.round(255 * shadeAt(distance(s, (ix + 0.5) / px + area.minX, z), reach))
        if (v > out[at]) out[at] = v
      }
    }
  }
}

/** What shades the floor: everything solid but the leaves of the War Gate, which swing away. */
export function standing(shapes: readonly Shape[], gate: Area): Shape[] {
  return shapes.filter((s) => {
    const x = (s.minX + s.maxX) / 2
    const z = (s.minZ + s.maxZ) / 2
    return !(x > gate.minX && x < gate.maxX && z > gate.minZ - 3 && z < gate.maxZ + 3)
  })
}
