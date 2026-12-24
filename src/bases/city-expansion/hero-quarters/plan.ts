// Where everything in the Hero Quarters stands, as plain numbers. Pure: no DOM, no Three.
//
// Metres round the plot's middle, the entrance at +z; yaw 0 looks along +z. The plot is 20 x 22 m at every city level:
// what grows is what stands on it, never where the doors, stands and paths are.
import { distanceToPolygon, polygonsOverlap, rectPolygon, type BaseLayout, type Point, type Polygon, type Rect } from '../../layout/index.ts'
import type { BaseCollider, InteractionPoint } from '../../walker/index.ts'
import { LEVEL_SPECS, standsOf, type CityLevel, type Stand } from './rules.ts'
import type { FactionId } from '../../core/index.ts'

export interface Place extends Point {
  yaw: number
}

export const PLOT = {
  width: 20,
  depth: 22,
  /** Half the way in. */
  gateHalf: 2,
  fence: 0.5,
  hall: { minX: -9.4, maxX: 9.4, minZ: -10.5, maxZ: -3.2, wall: 0.45, eaves: 3.7, ridge: 6.1 },
  /** The hall's open front: pillars with ways between. */
  pillars: [-9.1, -5.6, -2.1, 2.1, 5.6, 9.1],
  pillarZ: -3.45,
  /** Inside this the roof is taken away, so that the camera sees the hero. */
  roomFrom: -2.7,
  monument: { x: 0, z: 4 },
} as const

export const FENCE_HEIGHT: Readonly<Record<CityLevel, number>> = { 1: 1.05, 2: 1.3, 3: 1.6, 4: 1.9, 5: 2.2 }
/** The gate's posts. */
export const GATE_HEIGHT: Readonly<Record<CityLevel, number>> = { 1: 2.5, 2: 2.7, 3: 3.6, 4: 4.2, 5: 5 }
/** Where the crest hangs over the way in, between the gate's two beams. */
export const gateSign = (level: CityLevel): { y: number; z: number } => ({ y: GATE_HEIGHT[level] - (level < 3 ? 0.48 : 0.79), z: PLOT.depth / 2 - PLOT.fence / 2 + 0.13 })
/** Half the monument's lowest step (an octagon). */
export const MONUMENT_RADIUS: Readonly<Record<CityLevel, number>> = { 1: 0.95, 2: 1.25, 3: 1.55, 4: 1.85, 5: 2.15 }

const WEST = -Math.PI / 2
const EAST = Math.PI / 2

export interface PlacedStand extends Place {
  stand: Stand
  /** Where the hero stands to use it. */
  use: Point
}

/** The stands: clothes along the back wall, weapons on the left, arm guards on the right. */
export function standPlaces(faction: FactionId): PlacedStand[] {
  let robe = 0
  let weapon = 0
  return standsOf(faction).map((stand) => {
    if (stand.kind === 'robe' || stand.kind === 'armor') {
      const x = -6.5 + 2.6 * robe++
      return { stand, x, z: -9.25, yaw: 0, use: { x, z: -7.75 } }
    }
    if (stand.kind === 'weapon') {
      const z = -6.3 + 1.9 * weapon++
      return { stand, x: -8.65, z, yaw: EAST, use: { x: -7.35, z } }
    }
    return { stand, x: 8.55, z: -6.5, yaw: WEST, use: { x: 7.3, z: -6.5 } }
  })
}

/** Plinths in the order they are filled: nearest the monument first, left and right in turn. */
const PLINTHS: readonly Place[] = [4, 0.2, 7.8].flatMap((z) => [{ x: -5.6, z, yaw: EAST }, { x: 5.6, z, yaw: WEST }])
export const PLINTH = { half: 0.5, height: 1.05 } as const
export const plinthPlaces = (level: CityLevel): readonly Place[] => PLINTHS.slice(0, LEVEL_SPECS[level].plinths)

/** Streak banners down both sides, from the hall toward the gate. */
export function bannerPlaces(level: CityLevel): Place[] {
  const a = LEVEL_SPECS[level].banners / 2
  return Array.from({ length: a }, (_, i) => -1.4 + (a === 1 ? 5.4 : (i * 10.8) / (a - 1))).flatMap((z) => [{ x: -8.8, z, yaw: EAST }, { x: 8.8, z, yaw: WEST }])
}

const LAMPS: readonly Point[] = [[3.1, 9.2], [3.1, -1.6], [7.5, 10]].flatMap(([x, z]) => [{ x: -x, z }, { x, z }])
/** Lamps along the path, from level 2. */
export const lampPlaces = (level: CityLevel): readonly Point[] => (level < 2 ? [] : level < 4 ? LAMPS.slice(0, 4) : LAMPS)

export const BED: Rect = { minX: 7.4, maxX: 9, minZ: -5.4, maxZ: -3.95 }

export interface LocalSolid {
  area: Polygon
  height: number
}
const around = (p: Point, half: number, halfZ = half): Polygon => rectPolygon({ minX: p.x - half, maxX: p.x + half, minZ: p.z - halfZ, maxZ: p.z + halfZ })
const octagon = (p: Point, r: number): Polygon => Array.from({ length: 8 }, (_, i) => {
  const a = Math.PI / 8 + (i * Math.PI) / 4
  return { x: p.x + (Math.cos(a) * r) / Math.cos(Math.PI / 8), z: p.z + (Math.sin(a) * r) / Math.cos(Math.PI / 8) }
})

/** What stops a walker, on the plot. */
export function solids(faction: FactionId, level: CityLevel): LocalSolid[] {
  const { width, depth, fence, gateHalf, hall } = PLOT
  const [w, d] = [width / 2, depth / 2]
  const wall = (minX: number, maxX: number, minZ: number, maxZ: number, height: number): LocalSolid => ({ area: rectPolygon({ minX, maxX, minZ, maxZ }), height })
  const f = FENCE_HEIGHT[level]
  return [
    wall(-w, -gateHalf, d - fence, d, f),
    wall(gateHalf, w, d - fence, d, f),
    wall(-w, -w + fence, hall.maxZ, d, f),
    wall(w - fence, w, hall.maxZ, d, f),
    wall(-w, w, -d, hall.minZ + hall.wall, hall.eaves),
    wall(-w, hall.minX + hall.wall, -d, hall.maxZ, hall.eaves),
    wall(hall.maxX - hall.wall, w, -d, hall.maxZ, hall.eaves),
    ...PLOT.pillars.map((x) => ({ area: around({ x, z: PLOT.pillarZ }, 0.2), height: hall.eaves })),
    ...standPlaces(faction).map((s) => ({ area: around(s, s.yaw ? 0.35 : 0.42, s.yaw ? 0.6 : 0.42), height: 1.9 })),
    { area: rectPolygon(BED), height: 0.7 },
    { area: octagon(PLOT.monument, MONUMENT_RADIUS[level]), height: LEVEL_SPECS[level].height * 0.6 },
    ...plinthPlaces(level).map((p) => ({ area: around(p, PLINTH.half), height: PLINTH.height + 0.7 })),
    ...bannerPlaces(level).map((p) => ({ area: around(p, 0.16), height: 3.4 })),
    ...lampPlaces(level).map((p) => ({ area: around(p, 0.2), height: 1.6 })),
  ]
}

// ---- in the city ----------------------------------------------------------------------------------------------------

/** A point of the plot in the city, as an object turned by `yaw` about y and moved to `at` shows it. */
export function toCity(at: Place, x: number, z: number): Point {
  const c = Math.cos(at.yaw)
  const s = Math.sin(at.yaw)
  return { x: at.x + x * c + z * s, z: at.z - x * s + z * c }
}
export function toPlot(at: Place, x: number, z: number): Point {
  const c = Math.cos(at.yaw)
  const s = Math.sin(at.yaw)
  const [dx, dz] = [x - at.x, z - at.z]
  return { x: dx * c - dz * s, z: dx * s + dz * c }
}

export const colliders = (faction: FactionId, level: CityLevel, at: Place): BaseCollider[] =>
  solids(faction, level).map(({ area, height }) => ({
    kind: 'poly', height,
    points: area.map((p) => {
      const q = toCity(at, p.x, p.z)
      return [q.x, q.z] as const
    }),
  }))

export type SpotKind = 'stand' | 'trophy' | 'monument' | 'banners'
export interface UseSpot extends Point {
  kind: SpotKind
  /** The stand's or plinth's place in its list. */
  index: number
  zoneId: string
  range: number
}
export const ZONE = 'hero-quarters:'

/** Everything that can be walked up to, on the plot. */
export function useSpots(faction: FactionId, level: CityLevel): UseSpot[] {
  const r = MONUMENT_RADIUS[level]
  return [
    ...standPlaces(faction).map((s, index): UseSpot => ({ kind: 'stand', index, zoneId: `${ZONE}${s.stand.id}`, ...s.use, range: 1.25 })),
    ...plinthPlaces(level).map((p, index): UseSpot => ({ kind: 'trophy', index, zoneId: `${ZONE}plinth-${index + 1}`, x: p.x - Math.sign(p.x) * 1.35, z: p.z, range: 1.2 })),
    { kind: 'monument', index: 0, zoneId: `${ZONE}monument`, x: 0, z: PLOT.monument.z + r + 0.9, range: 1.3 },
    { kind: 'banners', index: 0, zoneId: `${ZONE}banners`, x: 0, z: PLOT.monument.z - r - 1.4, range: 1.3 },
  ]
}

export const pointAt = (s: UseSpot, at: Place, label: string): InteractionPoint => ({ zoneId: s.zoneId, label, range: s.range, ...toCity(at, s.x, s.z) })

/**
 * A free front corner of a starter base, its gate toward the War Gate's yard. Null when neither corner is free (it always
 * is in `starterBaseLayout`'s bases). A bigger city passes a plot of its own.
 */
export function starterSite(layout: BaseLayout, prefer: -1 | 1 = 1): Place | null {
  const { inner } = layout.walls
  for (const side of [prefer, -prefer]) {
    const at: Place = { x: side * (inner.maxX - PLOT.depth / 2 - 0.4), z: inner.maxZ - PLOT.width / 2 - 0.4, yaw: (-side * Math.PI) / 2 }
    const area = plotArea(at)
    if (layout.zones.some((z) => polygonsOverlap(z.area, area))) continue
    if (layout.solids.some((s) => polygonsOverlap(s.area, area))) continue
    if (layout.npcs.some((n) => distanceToPolygon(area, n.x, n.z) < 0.6)) continue
    return at
  }
  return null
}

/** The plot's outline in the city. */
export function plotArea(at: Place): Point[] {
  const [w, d] = [PLOT.width / 2, PLOT.depth / 2]
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => toCity(at, x, z))
}
