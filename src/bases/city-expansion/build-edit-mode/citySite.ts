// The walkable city (integration/city-details) made editable: which of its pieces become the player's, and what stays.
// Pure. It reads a plan by its shape only, so another city with lots, props and a layout will do as well.
import type { CitizenWaypoint } from '../../city-details/living-citizens/index.ts'
import type { DistrictLot } from '../../city-details/modular-buildings/index.ts'
import type { PropPlacement } from '../../city-details/street-props/index.ts'
import { inPolygon, rectPolygon, zoneOf, type BaseLayout, type Point, type Polygon } from '../../layout/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { isPieceKind, type PieceKind } from './catalog.ts'
import type { EditSite, Lane, Piece } from './placementGrid.ts'

export interface CityPlanLike {
  layout: BaseLayout
  lots: DistrictLot[]
  props: PropPlacement[]
  waypoints: readonly CitizenWaypoint[]
  points: readonly Point[]
  taken: readonly Polygon[]
}

/** The city's homes and loose goods. The Citadel, the smithy and the merchants' stalls are doors and jobs: they stay. */
const MOVABLE: ReadonlySet<PieceKind> = new Set([
  'merchant-house', 'tavern-hall', 'barracks-lodge', 'barrel', 'crates', 'pottery', 'produce', 'bench', 'well', 'signpost', 'weapon-rack', 'armor-rack',
])
const LANE = 1.2

export interface AdoptedCity {
  /** The pieces the city came with, now the player's. */
  starter: readonly Piece[]
  /** Call it once the city stands: `colliders` is what stops a walker there. */
  site(colliders: readonly BaseCollider[]): EditSite
}

/** Takes the movable pieces out of a plan (its `lots` and `props` get shorter). Call it BEFORE the city is built. */
export function adoptCity(plan: CityPlanLike): AdoptedCity {
  const starter: Piece[] = []
  const take = (kind: string, p: { x: number; z: number; yaw?: number; scale?: number; variant?: number }): boolean => {
    if (!isPieceKind(kind) || !MOVABLE.has(kind)) return false
    const piece: Piece = { id: starter.length + 1, kind, x: p.x, z: p.z, yaw: p.yaw ?? 0 }
    if (p.scale && p.scale !== 1) piece.scale = p.scale
    if (p.variant) piece.variant = p.variant
    starter.push(piece)
    return true
  }
  const keep = <T>(list: T[], moves: (t: T) => boolean): void => {
    list.splice(0, list.length, ...list.filter((t) => !moves(t)))
  }
  keep(plan.lots, (l) => take(l.prefab, l))
  keep(plan.props, (p) => take(p.kind, p))
  const stays = plan.taken.filter((area) => !starter.some((p) => inPolygon(area, p.x, p.z)))

  const { layout, waypoints, points } = plan
  const { gateOpening, inner } = layout.walls
  const byId = new Map(waypoints.map((w) => [w.id, w]))
  const lanes: Lane[] = layout.paths.map((p) => ({ a: p.start, b: p.end, width: p.width, street: true }))
  // the march route: as wide as the avenue, on to the gate
  const avenue = layout.paths.find((p) => p.to === 'war-gate')
  if (avenue) lanes.push({ a: avenue.end, b: { x: (gateOpening.minX + gateOpening.maxX) / 2, z: gateOpening.maxZ }, width: avenue.width, street: true })
  for (const w of waypoints) {
    for (const id of w.links ?? []) {
      const to = byId.get(id)
      if (to) lanes.push({ a: w, b: to, width: LANE, street: false })
    }
  }
  const goals: Point[] = [...layout.interactions, ...points].map((p) => ({ x: p.x, z: p.z }))
  return {
    starter,
    site: (colliders) => ({
      inner,
      lanes,
      people: [...layout.npcs, ...layout.interactions, layout.spawn, ...points, ...waypoints].map((p) => ({ x: p.x, z: p.z })),
      blocked: colliders.map((c): Polygon => (c.kind === 'poly' ? c.points.map(([x, z]) => ({ x, z })) : rectPolygon(c)))
        .filter((a) => a.some((p) => p.x > inner.minX && p.x < inner.maxX && p.z > inner.minZ && p.z < inner.maxZ)),
      reserved: [zoneOf(layout, 'arena').area, ...stays],
      start: { x: layout.spawn.x, z: layout.spawn.z },
      goals,
    }),
  }
}
