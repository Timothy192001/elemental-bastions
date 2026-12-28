// Where the houses of a besieged base stand, and what of them is solid for the hero. Pure: world metres, the War Gate at -z
// (`stage3/ground.ts`), the wall's inner side at x = +-37 and z = 40.
import type { BaseLayout } from '../../bases/layout/index.ts'
import type { PrefabId } from '../../bases/city-details/modular-buildings/index.ts'

export interface Plot {
  prefab: PrefabId
  x: number
  z: number
  /** Which way the front looks: 0 is +z (away from the gate). Quarter turns only. */
  yaw: number
  scale: number
  floors: number
  variant: number
}
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Circle { x: number; z: number; r: number }

/** The yard inside the walls (`LAYOUT`), as the test holds it to. */
export const YARD = { x: 37, z: 40 } as const

export const TOWN = {
  /** What is left between a house's walls and the base's own. */
  back: 0.7,
  /** And to either side of the homes by the squares, at least. */
  beside: 0.6,
  /** Between the gate's half of the yard and the Citadel's (z). */
  middle: 4,
  /** A soldier is drawn no nearer to a house than this (m). */
  body: 0.45,
  /** Metres from the eye at which a house is drawn plainer, and as a mere shape, by quality. */
  ranges: { low: [0, 26], medium: [16, 44], high: [24, 60] } as Readonly<Record<'low' | 'medium' | 'high', readonly [number, number]>>,
  /** How often it is looked how far off they are (s). */
  look: 0.35,
  /** Solid rounds along a house's walls: how thick, how far apart. */
  round: { r: 0.75, gap: 1.1 },
} as const

/** What a house takes up at scale 1, its front at +z: the walls, and how far the front steps reach. (`meta.solids`; the test compares.) */
export const FOOT: Readonly<Partial<Record<PrefabId, { x: number; back: number; front: number }>>> = {
  'merchant-house': { x: 4.6, back: 5, front: 6 },
  'barracks-lodge': { x: 8.3, back: 4.3, front: 5.3 },
  'tavern-hall': { x: 6.2, back: 4.8, front: 8.1 },
}

/** The middle of the free ground by the side wall, and how long it is, between the squares toward the gate and those toward the Citadel: a base's
 *  stalls and dummies stand a little elsewhere in each. */
function between(layout: BaseLayout, s: 1 | -1): [z: number, room: number] {
  let from = -4
  let to = 13
  for (const { area } of layout.solids) {
    // (the layout is turned half round in a siege)
    if (Math.max(...area.map((p) => -p.x * s)) < 25) continue
    const zs = area.map((p) => -p.z)
    const [min, max] = [Math.min(...zs), Math.max(...zs)]
    if ((min + max) / 2 < TOWN.middle) from = Math.max(from, max)
    else to = Math.min(to, min)
  }
  return [(from + to) / 2, to - from]
}

/** The houses, by the base's own plan: the soldiers' lodge behind the Training Ground, the inn behind the Arena, homes beside
 *  the Citadel and between the squares. The same for every faction, so that the ground is learnt once. */
export function townPlots(layout: BaseLayout): Plot[] {
  const yard = layout.zones.find((z) => z.id === 'training-ground')!
  // (the layout is turned half round in a siege)
  const t = yard.centre.x > 0 ? -1 : 1
  const last = (p: PrefabId, scale: number): number => YARD.z - TOWN.back - FOOT[p]!.back * scale
  const side = (s: 1 | -1): Plot => {
    const [z, room] = between(layout, s)
    const scale = Math.min(0.8, (room - 2 * TOWN.beside) / (2 * FOOT['merchant-house']!.x))
    return { prefab: 'merchant-house', x: s * (YARD.x - TOWN.back - FOOT['merchant-house']!.back * scale), z, yaw: (-s * Math.PI) / 2, scale, floors: 3, variant: 0 }
  }
  const back = { yaw: Math.PI, floors: 2 } as const
  return [
    { prefab: 'barracks-lodge', x: t * 27.4, z: last('barracks-lodge', 1), scale: 1, variant: 0, ...back },
    { prefab: 'merchant-house', x: t * 13.6, z: last('merchant-house', 0.9), scale: 0.9, variant: 0, ...back, floors: 3 },
    { prefab: 'tavern-hall', x: -t * 31, z: last('tavern-hall', 0.84), scale: 0.84, variant: 0, ...back },
    { prefab: 'merchant-house', x: -t * 21.2, z: last('merchant-house', 0.8), scale: 0.8, variant: 0, ...back, floors: 3 },
    { prefab: 'merchant-house', x: -t * 12.6, z: last('merchant-house', 0.9), scale: 0.9, variant: 0, ...back, floors: 3 },
    side(1),
    side(-1),
  ]
}

/** What a house takes up in the world, steps and all. */
export function footprint(p: Plot): Box {
  const f = FOOT[p.prefab]!
  const c = Math.round(Math.cos(p.yaw))
  const s = Math.round(Math.sin(p.yaw))
  const xs: number[] = []
  const zs: number[] = []
  for (const x of [-f.x, f.x]) for (const z of [-f.back, f.front]) {
    xs.push(p.x + (x * c + z * s) * p.scale)
    zs.push(p.z + (z * c - x * s) * p.scale)
  }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

/** Solid rounds along the sides of a house that can be reached. The gap behind it and one between two houses are shut too:
 *  nobody gets lost in a slit the camera cannot follow into. */
export function townCircles(plots: readonly Plot[]): Circle[] {
  const out: Circle[] = []
  const { r, gap } = TOWN.round
  const line = (ax: number, az: number, bx: number, bz: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / gap))
    for (let i = 0; i <= n; i++) out.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, r })
  }
  const boxes = plots.map(footprint)
  for (const b of boxes) {
    const minX = b.minX < -YARD.x + 2 ? -YARD.x : b.minX + r
    const maxX = b.maxX > YARD.x - 2 ? YARD.x : b.maxX - r
    const maxZ = b.maxZ > YARD.z - 2 ? YARD.z : b.maxZ - r
    const minZ = b.minZ + r
    line(minX, minZ, maxX, minZ)
    if (maxX < YARD.x) line(maxX, minZ, maxX, maxZ)
    if (minX > -YARD.x) line(minX, minZ, minX, maxZ)
    if (maxZ < YARD.z) line(minX, maxZ, maxX, maxZ)
  }
  // between neighbours of the back row
  const row = boxes.filter((b) => b.maxZ > YARD.z - 2).sort((a, b) => a.minX - b.minX)
  for (let i = 1; i < row.length; i++) {
    const [a, b] = [row[i - 1], row[i]]
    const wide = b.minX - a.maxX
    if (wide > 0 && wide < 3) line(a.maxX, Math.max(a.minZ, b.minZ) + 1.5, b.minX, Math.max(a.minZ, b.minZ) + 1.5)
  }
  return out
}

/** Whoever would stand in a house is seen beside it: moves `p` out through the nearest side that is open to the yard. `boxes`:
 *  the houses' footprints. False when there is nothing to do. Leaves nothing behind. */
export function besideHouses(boxes: readonly Box[], p: { x: number; z: number }): boolean {
  const r = TOWN.body
  for (const b of boxes) {
    const l = p.x - b.minX + r
    const e = b.maxX + r - p.x
    const n = p.z - b.minZ + r
    const f = b.maxZ + r - p.z
    if (l <= 0 || e <= 0 || n <= 0 || f <= 0) continue
    // (a side that stands against the wall is no way out, nor is one to the next house of the back row)
    const row = b.maxZ > YARD.z - 2
    const west = row || b.minX < -YARD.x + 2 ? Infinity : l
    const east = row || b.maxX > YARD.x - 2 ? Infinity : e
    const south = row ? Infinity : f
    const m = Math.min(west, east, n, south)
    if (m === n) p.z -= n
    else if (m === west) p.x -= l
    else if (m === east) p.x += e
    else p.z += f
    return true
  }
  return false
}
