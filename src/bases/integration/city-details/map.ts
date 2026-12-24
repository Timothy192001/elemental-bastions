// The walkable base as its map and its sounds see it (pure): what really stands in the view one walks, not only the
// starter plan. The outpost has its market in the middle and six plots that may be built on; the city has its houses.
import { cityMapFromLayout, type CityMap, type CityPlace } from '../../city-expansion/city-navigation/index.ts'
import { starterPlaces, type CityAudioZone, type CuePlace } from '../../city-expansion/city-audio/index.ts'
import { inPolygon, type Point, type Polygon } from '../../layout/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { footprint, plots } from './construction.ts'
import { outpostWaypoints, type CityPlanFull } from './plan.ts'

export type View = 'outpost' | 'city'

/** The outpost's market: two rows of stalls round the middle, and where a buyer stands. */
const MARKET = { reach: 9, stand: { x: 0, z: 6.5 }, yaw: Math.PI } as const

/** The avenue from the War Gate to the keep is kept open to look down: no signpost within 3 m of its middle. */
const AVENUE = [-2.4, -0.8, 0.8, 2.4].map((x) => [{ x, z: 41 }, { x, z: -36 }] as const)

const areaOf = (c: BaseCollider): Point[] => c.kind === 'box'
  ? [{ x: c.minX, z: c.minZ }, { x: c.maxX, z: c.minZ }, { x: c.maxX, z: c.maxZ }, { x: c.minX, z: c.maxZ }]
  : c.points.map(([x, z]) => ({ x, z }))

const wide = (a: Polygon): boolean => {
  const xs = a.map((p) => p.x), zs = a.map((p) => p.z)
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) > 0.7
}

/** `solids`: everything the walker is stopped by in this view. */
export function mapOf(plan: CityPlanFull, view: View, solids: readonly BaseCollider[], level = 1): CityMap {
  const map = cityMapFromLayout(plan.layout)
  const outpost = view === 'outpost'
  const ways = outpost ? outpostWaypoints(plan) : plan.waypoints
  const inside = solids.map((c) => ({ area: areaOf(c), key: (c.height ?? 0) > 3 })).filter((s) => s.area.some((p) => inPolygon(map.outline, p.x, p.z)))
  return {
    ...map,
    level,
    lanes: [...AVENUE, ...ways.flatMap((w) => (w.links ?? []).flatMap((id) => {
      const to = ways.find((q) => q.id === id)
      return to ? [[w, to] as const] : []
    }))],
    name: plan.name,
    // the plaza is the market in the outpost; the keep goes by the name on its door
    places: map.places.filter((p) => !outpost || p.kind !== 'landmark').map((p): CityPlace =>
      p.kind === 'war-room' ? { ...p, name: 'Citadel' }
        : outpost && p.kind === 'marketplace' ? { ...p, x: 0, z: 0, stand: MARKET.stand, yaw: MARKET.yaw } : p),
    blocks: inside.filter((s) => wide(s.area)),
    // (a plot is kept free for its building: no signpost there, no way across it)
    solids: [...inside.map((s) => s.area), ...plan.layout.walls.segments.map((s) => s.area), ...(outpost ? plots.map((p) => areaOf(footprint(p, 7.8, 5.8, 1))) : [])],
  }
}

export function soundPlaces(plan: CityPlanFull, view: View): CuePlace[] {
  return starterPlaces(plan.faction, plan.seed).map((p) => view === 'outpost' && p.cue === 'market' ? { ...p, x: 0, z: 0 } : p)
}

/** The district one stands in, for the mix. */
export function zoneAt(plan: CityPlanFull, view: View, x: number, z: number): CityAudioZone {
  if (view === 'outpost' && Math.hypot(x, z) < MARKET.reach) return 'marketplace'
  const zone = plan.layout.zones.find((q) => inPolygon(q.area, x, z))?.id ?? null
  return view === 'outpost' && zone === 'marketplace' ? null : zone
}
