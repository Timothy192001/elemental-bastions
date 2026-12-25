// What the free camera has to know of the place it looks at (pure): how far it may go, and what it must not fly into.
import type { TourBlock, TourSite } from '../../bases/city-expansion/base-photo-tour/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'

export const SITE = {
  /** metres from the middle: the walls are at 40, the quarter outside the gate ends at 86 */
  city: 62,
  siege: 60,
  /** how high the camera may look */
  sky: 26,
  /** the walls' own height, where nothing says it */
  wall: 9,
  /** Solids that do not say how high they are: a thing this narrow is a post or a bench, one this wide a house. */
  narrow: 1.6,
  low: 2.4,
  house: 9.5,
} as const

const corners = (c: BaseCollider): { x: number; z: number }[] =>
  c.kind === 'poly'
    ? c.points.map(([x, z]) => ({ x, z }))
    : [{ x: c.minX, z: c.minZ }, { x: c.maxX, z: c.minZ }, { x: c.maxX, z: c.maxZ }, { x: c.minX, z: c.maxZ }]

/** The walker's solids as something to keep a camera out of. */
export function blocksOf(solids: readonly BaseCollider[]): TourBlock[] {
  return solids.map((c) => {
    const area = corners(c)
    const xs = area.map((p) => p.x)
    const zs = area.map((p) => p.z)
    const least = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
    const guess = least < SITE.narrow ? SITE.low : SITE.house
    return { area, top: c.height !== undefined && Number.isFinite(c.height) ? c.height : guess }
  })
}

export interface Place {
  faction: FactionId
  /** Written on the pictures and in their file names. */
  name: string
  radius: number
  blocks: readonly TourBlock[]
  floorY?: number
  groundAt?: (x: number, z: number) => number
}

/** The photo tour's idea of a city. Nobody flies its tour here, so its doors and streets are all the middle. */
export function photoSite({ faction, name, radius, blocks, floorY = 0, groundAt }: Place): TourSite {
  const mid = { x: 0, z: 0 }
  return {
    faction, name, floorY, radius, blocks, groundAt,
    center: mid, market: mid, forge: mid,
    wallTop: SITE.wall,
    gate: { ...mid, yaw: 0, clear: SITE.wall, open: false },
    landmark: { ...mid, radius: 8, top: SITE.sky, name },
  }
}

/** Behind somebody who stands at `x, y, z` and looks along `yaw`, over their shoulder: where a picture starts. */
export function behind(at: { x: number; y: number; z: number; yaw: number }): { from: [number, number, number]; to: [number, number, number] } {
  const s = Math.sin(at.yaw)
  const c = Math.cos(at.yaw)
  return { from: [at.x - s * 5.2 + c * 1.6, at.y + 3, at.z - c * 5.2 - s * 1.6], to: [at.x + s * 2, at.y + 1.5, at.z + c * 2] }
}
