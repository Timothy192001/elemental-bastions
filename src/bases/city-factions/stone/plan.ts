// Where everything in a Stone city stands. Pure: it dresses the base blueprint (`layout/`), and whatever it adds keeps
// off the blueprint's zones and paths. Metres round the city's middle, the War Gate toward +z.
import { makeRng, type FactionId } from '../../core/index.ts'
import {
  boundsOf,
  distanceToPolygon,
  distanceToSegment,
  rectPolygon,
  starterBaseLayout,
  zoneOf,
  type BaseLayout,
  type Point,
  type Polygon,
  type Rect,
} from '../../layout/index.ts'
import { TIER_LOOKS, type StoneTier } from './theme.ts'

/** Something solid the skin adds to what the blueprint already has. */
export interface StoneCollider {
  id: string
  area: Polygon
  height: number
}

/** A stretch of wall. `out` points away from the city; `yaw` turns +z that way. */
export interface WallRun {
  id: string
  rect: Rect
  yaw: number
  length: number
  middle: Point
  /** Where its planted steps begin and end along it, from its middle. */
  steps: readonly [number, number]
}

export interface CornerBed {
  /** Outermost, lowest level first. */
  levels: readonly { rect: Rect; top: number }[]
}

export interface ArchSite extends Point {
  /** 0: it spans x and is walked through along z. */
  yaw: number
  /** Half the clear opening. */
  half: number
  spring: number
}

export interface Site extends Point {
  yaw: number
  /** About 1. */
  scale: number
}

export interface Hall {
  id: string
  rect: Rect
  height: number
  /** The way its door looks; null for one without. */
  door: number | null
}

export interface StonePlan {
  layout: BaseLayout
  runs: readonly WallRun[]
  corners: readonly CornerBed[]
  arches: readonly ArchSite[]
  pillars: readonly Site[]
  planters: readonly Site[]
  kilns: readonly Site[]
  halls: readonly Hall[]
  colliders: readonly StoneCollider[]
}

export const PLAN = {
  pillarRadius: 0.8,
  planterRadius: 1.45,
  kilnRadius: 1.75,
  /** Half an arch pier's side. */
  pier: 0.7,
  cornerStep: 0.85,
  /** How far out one planted step reaches. */
  stepDepth: 2.4,
} as const

const square = (x: number, z: number, r: number): Point[] => rectPolygon({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r })

/** How much open ground there is from a point to the nearest zone, path or wall (less than 0: it stands on one). */
export function clearance(layout: BaseLayout, x: number, z: number): number {
  const { inner } = layout.walls
  let room = Math.min(x - inner.minX, inner.maxX - x, z - inner.minZ, inner.maxZ - z)
  for (const zone of layout.zones) room = Math.min(room, distanceToPolygon(zone.area, x, z) || -1)
  for (const p of layout.paths) room = Math.min(room, distanceToSegment(p.start, p.end, x, z) - p.width / 2)
  return room
}

export function planStoneCity(seed: number, tier: StoneTier, faction: FactionId = 'stone'): StonePlan {
  const look = TIER_LOOKS[tier]
  const layout = starterBaseLayout(faction, seed)
  const rnd = makeRng(Math.imul(seed, 6151) + tier)
  const { inner, outer } = layout.walls
  const colliders: StoneCollider[] = []

  const reach = look.steps * PLAN.stepDepth
  const runs = layout.walls.segments.map(({ id, area }): WallRun => {
    const rect = boundsOf(area)
    const middle = { x: (rect.minX + rect.maxX) / 2, z: (rect.minZ + rect.maxZ) / 2 }
    const alongX = rect.maxX - rect.minX > rect.maxZ - rect.minZ
    const yaw = alongX ? (middle.z > 0 ? 0 : Math.PI) : middle.x > 0 ? Math.PI / 2 : -Math.PI / 2
    const length = alongX ? rect.maxX - rect.minX : rect.maxZ - rect.minZ
    // The side runs stop where the front and back ones turn the corner; the front ones keep off the road to the gate.
    const lo = id === 'front-right' ? 3 : 0
    const hi = id === 'front-left' ? 3 : 0
    const over = alongX ? reach : outer.maxX - inner.maxX
    return {
      id,
      rect,
      yaw,
      length,
      middle,
      steps: [-length / 2 - (lo ? 0 : over) + lo, length / 2 + (hi ? 0 : over) - hi],
    }
  })

  // Raised beds in the four corners of the yard, low at the front, stepping up to the walls.
  const corners: CornerBed[] = []
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wide = 11 + rnd() * 3
      const deep = 7 + rnd() * 1.6
      const levels = Array.from({ length: look.corners }, (_, i) => {
        const w = wide * (1 - i * 0.27)
        const d = deep * (1 - i * 0.27)
        const [ax, bx] = [sx * inner.maxX, sx * (inner.maxX - w)]
        const [az, bz] = [sz * inner.maxZ, sz * (inner.maxZ - d)]
        return {
          rect: { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) },
          top: PLAN.cornerStep * (i + 1),
        }
      })
      corners.push({ levels })
      levels.forEach((l, i) => colliders.push({ id: `corner-${corners.length}-${i + 1}`, area: rectPolygon(l.rect), height: l.top }))
    }
  }

  const taken: { x: number; z: number; r: number }[] = []
  const free = (x: number, z: number, r: number): boolean =>
    clearance(layout, x, z) >= r + 0.1 &&
    square(x, z, r).every((p) => clearance(layout, p.x, p.z) >= 0.1) &&
    taken.every((t) => Math.hypot(t.x - x, t.z - z) >= t.r + r + 1.1) &&
    corners.every((c) => distanceToPolygon(rectPolygon(c.levels[0].rect), x, z) >= r + 0.9)
  const claim = (id: string, x: number, z: number, r: number, height: number): void => {
    taken.push({ x, z, r })
    colliders.push({ id, area: square(x, z, r), height })
  }

  // Arches over the ways: the avenue's two ends first, then each street.
  const arches: ArchSite[] = []
  const ways: ArchSite[] = [
    { x: 0, z: 24.9, yaw: 0, half: 3.25, spring: 3.6 },
    { x: 0, z: -20.05, yaw: 0, half: 3.25, spring: 3.6 },
    ...layout.paths
      .filter((p) => p.id.startsWith('street-'))
      .map((p) => ({ x: Math.sign(p.end.x) * 13.4, z: p.end.z, yaw: Math.PI / 2, half: 2.25, spring: 3 })),
  ]
  for (const a of ways.slice(0, look.arches)) {
    arches.push(a)
    for (const s of [-1, 1]) {
      const off = s * (a.half + PLAN.pier)
      claim(`arch-${arches.length}-${s < 0 ? 'a' : 'b'}`, a.x + Math.cos(a.yaw) * off, a.z - Math.sin(a.yaw) * off, PLAN.pier, a.spring)
    }
  }

  // Pillars in pairs down the avenue, from the gate in.
  const pillars: Site[] = []
  for (let z = 22; z > -20 && pillars.length < look.pillars; z -= 2.9) {
    if (!free(-4.3, z, PLAN.pillarRadius) || !free(4.3, z, PLAN.pillarRadius)) continue
    const scale = 0.94 + rnd() * 0.1
    for (const s of [-1, 1]) {
      claim(`pillar-${pillars.length + 1}`, s * 4.3, z, PLAN.pillarRadius * scale, 5.6 * scale)
      pillars.push({ x: s * 4.3, z, yaw: Math.floor(rnd() * 4) * (Math.PI / 2), scale })
    }
  }

  const scatter = (n: number, r: number, spot: () => Point, id: string, height: number): Site[] => {
    const out: Site[] = []
    for (let tries = 0; tries < 900 && out.length < n; tries++) {
      const { x, z } = spot()
      const scale = 0.88 + rnd() * 0.14
      if (!free(x, z, r)) continue
      claim(`${id}-${out.length + 1}`, x, z, r * scale, height * scale)
      out.push({ x, z, yaw: Math.floor(rnd() * 4) * (Math.PI / 2) + (rnd() - 0.5) * 0.12, scale })
    }
    return out
  }

  // Kilns in the yard in front of the smithy, planters wherever there is ground left.
  const forge = Math.sign(zoneOf(layout, 'workshop').centre.x)
  const kilns = scatter(look.kilns, PLAN.kilnRadius, () => ({ x: forge * (12 + rnd() * 23), z: 18 + rnd() * 18 }), 'kiln', 6)
  const planters = scatter(
    look.planters,
    PLAN.planterRadius,
    () => ({ x: inner.minX + rnd() * (inner.maxX - inner.minX), z: inner.minZ + rnd() * (inner.maxZ - inner.minZ) }),
    'planter',
    1.5,
  )

  const halls: Hall[] = []
  for (const s of layout.solids) {
    if (s.height < 3) continue
    const rect = boundsOf(s.area)
    const door = s.id === 'keep' ? 0 : s.id === 'smithy' ? (-forge * Math.PI) / 2 : null
    halls.push({ id: s.id, rect, height: s.height, door })
  }

  return { layout, runs, corners, arches, pillars, planters, kilns, halls, colliders }
}
