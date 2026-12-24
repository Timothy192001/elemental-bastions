// A walled city as the minimap, the compass and the waypoints see it: plain numbers (no DOM, no three.js).
//
// Every maker below reads its source by shape alone, so this folder needs none of the folders that build those cities.
// Metres; yaw is the game's (0 looks along +z, `atan2(x, z)`, turning right lowers it).
import type { FactionId } from '../../core/index.ts'
import { boundsOf, rectPolygon, type BaseLayout, type Point, type Polygon, type Rect, type ZoneId } from '../../layout/index.ts'

export type StationKind = 'war-gate' | 'blacksmith' | 'marketplace' | 'training' | 'war-room' | 'arena' | 'ramparts'

export const STATION_NAMES: Readonly<Record<StationKind, string>> = {
  'war-gate': 'War Gate',
  blacksmith: 'Blacksmith',
  marketplace: 'Marketplace',
  training: 'Training Yard',
  'war-room': 'War Room',
  arena: 'Arena',
  ramparts: 'Rampart Stairs',
}
export const STATION_KINDS = Object.keys(STATION_NAMES) as readonly StationKind[]

/** Somewhere one walks up to. `y` is the floor there. */
export interface Station extends Point {
  id: string
  kind: StationKind
  y: number
}

export interface PlanWall {
  from: Point
  to: Point
  thickness: number
}

export interface PlanGate extends Point {
  /** The way out. */
  yaw: number
  /** Half the clear way through. */
  half: number
}

export interface CityPlan {
  faction: FactionId
  center: Point
  /** From the middle to the furthest wall. */
  half: number
  walls: readonly PlanWall[]
  gates: readonly PlanGate[]
  /** The gate to the war: the compass has its north on this side. */
  warGate: PlanGate
  roads: readonly Polygon[]
  blocks: readonly Polygon[]
  stations: readonly Station[]
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
const middleOf = (r: Rect): Point => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 })
const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z)

/** A turned rectangle; `width` runs across the way it faces. */
export function turnedRect(b: Point & { yaw: number; width: number; depth: number }): Point[] {
  const s = Math.sin(b.yaw)
  const c = Math.cos(b.yaw)
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => {
    const w = (i * b.width) / 2
    const d = (j * b.depth) / 2
    return { x: b.x + w * c + d * s, z: b.z - w * s + d * c }
  })
}

/** A straight strip from `a` to `b`. */
const strip = (a: Point, b: Point, width: number): Point[] =>
  turnedRect({ ...mid(a, b), yaw: Math.atan2(b.x - a.x, b.z - a.z), width, depth: gap(a, b) })

// ---------- the compact starter base ----------

const ZONE_STATION: Readonly<Partial<Record<ZoneId, StationKind>>> = {
  'war-gate': 'war-gate',
  workshop: 'blacksmith',
  marketplace: 'marketplace',
  'training-ground': 'training',
  citadel: 'war-room',
  arena: 'arena',
}

/** The Level 1 base (`starterBaseLayout`). */
export function planFromLayout(layout: BaseLayout): CityPlan {
  const { walls } = layout
  const gate = walls.gateOpening
  const warGate: PlanGate = { ...middleOf(gate), yaw: 0, half: (gate.maxX - gate.minX) / 2 }
  const stations: Station[] = []
  for (const zone of layout.zones) {
    const kind = ZONE_STATION[zone.id]
    if (!kind) continue
    // where one stands to use it, not the roof over its middle
    const uses = layout.interactions.filter((p) => p.zone === zone.id).sort((a, b) => gap(a, zone.centre) - gap(b, zone.centre))
    const at = uses[0] ?? zone.centre
    stations.push({ id: zone.id, kind, x: at.x, y: 0, z: at.z })
  }
  return {
    faction: layout.faction,
    center: middleOf(walls.outer),
    half: Math.max(walls.outer.maxX - walls.outer.minX, walls.outer.maxZ - walls.outer.minZ) / 2,
    walls: walls.segments.map((s) => {
      const b = boundsOf(s.area)
      const c = middleOf(b)
      const [w, d] = [b.maxX - b.minX, b.maxZ - b.minZ]
      return w > d
        ? { from: { x: b.minX, z: c.z }, to: { x: b.maxX, z: c.z }, thickness: d }
        : { from: { x: c.x, z: b.minZ }, to: { x: c.x, z: b.maxZ }, thickness: w }
    }),
    gates: [warGate],
    warGate,
    roads: [...layout.paths.map((p) => strip(p.start, p.end, p.width)), ...layout.zones.map((z) => z.area)],
    blocks: layout.solids.filter((s) => s.height > 1.5).map((s) => s.area),
    stations,
  }
}

// ---------- the world's round city, walked as the hub ----------

/** What is read of a walkable hub's site (`matchCitySite` in `walkable-hub/`). */
export interface HubSiteLike {
  faction: FactionId
  floorY: number
  center: Point
  solids: readonly { kind: string; points?: readonly (readonly [number, number])[]; height?: number }[]
  spots: readonly (Point & { key: string; station: string; y: number })[]
  gate: (Point & { yaw: number }) | null
}

const ROUND = { sides: 48, thickness: 3.4, gateHalf: 5, wall: 44, avenue: 9, plaza: 12, tall: 3.4 } as const

export function planFromHubSite(site: HubSiteLike): CityPlan {
  const c = site.center
  const spot = site.spots.find((s) => s.station === 'war-gate')
  const yaw = site.gate?.yaw ?? (spot ? Math.atan2(spot.x - c.x, spot.z - c.z) : 0)
  const R = site.gate ? gap(site.gate, c) : ROUND.wall
  const on = (a: number, r: number): Point => ({ x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r })
  const warGate: PlanGate = { ...on(yaw, R), yaw, half: ROUND.gateHalf }
  const open = Math.asin(ROUND.gateHalf / R)
  const step = (Math.PI * 2 - open * 2) / ROUND.sides
  const walls = Array.from({ length: ROUND.sides }, (_, i): PlanWall => ({
    from: on(yaw + open + step * i, R), to: on(yaw + open + step * (i + 1), R), thickness: ROUND.thickness,
  }))
  // the stairs have a ring at the foot and one on the wall: the foot is the way in
  const stations: Station[] = []
  for (const kind of STATION_KINDS) {
    const low = site.spots.filter((s) => s.station === kind).sort((a, b) => a.y - b.y)[0]
    if (low) stations.push({ id: low.key, kind, x: low.x, y: site.floorY + low.y, z: low.z })
  }
  const blocks: Point[][] = []
  for (const s of site.solids) {
    if (!s.points || (s.height ?? 0) < ROUND.tall) continue
    const area = s.points.map(([x, z]) => ({ x, z }))
    const b = boundsOf(area)
    // (posts are too small to read, and the wall is drawn as a wall)
    if (Math.min(b.maxX - b.minX, b.maxZ - b.minZ) > 2.4 && gap(middleOf(b), c) < R - 5) blocks.push(area)
  }
  const plaza = Array.from({ length: 24 }, (_, i) => on((i / 24) * Math.PI * 2, ROUND.plaza))
  return {
    faction: site.faction, center: { x: c.x, z: c.z }, half: R + ROUND.thickness / 2, walls,
    gates: [warGate], warGate, roads: [strip(c, warGate, ROUND.avenue), plaza], blocks, stations,
  }
}

// ---------- the growing city ----------

interface Built extends Point { id: string; kind: string; yaw: number; width: number; depth: number }

/** What is read of a grown city (`getCityTierBlueprint` in `growth-tiers/`). */
export interface BlueprintLike {
  faction: FactionId
  halfExtent: number
  walls: readonly { id: string; thickness: number; runs: readonly { start: Point; end: Point }[] }[]
  gates: readonly (Point & { ring: string; side: string; yaw: number; openHalf: number })[]
  plots: readonly Built[]
  structures: readonly Built[]
  courts: readonly { id: string; kind: string; area: Rect }[]
  roads: readonly { area?: Rect; line?: { half: number; chamfer: number }; width: number }[]
}

const COURT_STATION: Readonly<Record<string, StationKind>> = { market: 'marketplace', training: 'training', arena: 'arena' }
/** How far before a door, and inside a gate, one stops. */
const DOORSTEP = 2

export function planFromBlueprint(bp: BlueprintLike): CityPlan {
  // rings are listed from the inside out; the War Gate is the front gate of the last and moves out as the city grows
  const outer = bp.walls[bp.walls.length - 1]?.id
  const front = bp.gates.find((g) => g.ring === outer && g.side === 'front') ?? bp.gates.find((g) => g.side === 'front')
  const warGate: PlanGate = front
    ? { x: front.x, z: front.z, yaw: front.yaw, half: front.openHalf }
    : { x: 0, z: bp.halfExtent, yaw: 0, half: 4 }
  const stations: Station[] = []
  const put = (id: string, kind: StationKind, at: Point): void => {
    if (!stations.some((s) => s.kind === kind)) stations.push({ id, kind, x: at.x, y: 0, z: at.z })
  }
  const step = (b: Point & { yaw: number }, out: number): Point => ({ x: b.x + Math.sin(b.yaw) * out, z: b.z + Math.cos(b.yaw) * out })
  put('war-gate', 'war-gate', step(warGate, -DOORSTEP * 2))
  for (const c of bp.courts) if (COURT_STATION[c.kind]) put(c.id, COURT_STATION[c.kind], middleOf(c.area))
  const built = (kind: string): Built | undefined => bp.structures.find((s) => s.kind === kind)
  const smithy = built('smithy')
  if (smithy) put(smithy.id, 'blacksmith', step(smithy, smithy.depth / 2 + DOORSTEP))
  // (until a city has a hall for it, the war is planned in the lord's own)
  const hall = built('war-hall') ?? built('hall')
  if (hall) put(hall.id, 'war-room', step(hall, hall.depth / 2 + DOORSTEP))
  const arena = built('arena')
  if (arena) put(arena.id, 'arena', step(arena, arena.depth / 2 + DOORSTEP))

  const roads: Polygon[] = bp.courts.map((c) => rectPolygon(c.area))
  for (const r of bp.roads) {
    if (r.area) roads.push(rectPolygon(r.area))
    if (r.line) {
      const pts = squareLine(r.line)
      pts.forEach((p, i) => roads.push(strip(p, pts[(i + 1) % pts.length], r.width)))
    }
  }
  return {
    faction: bp.faction,
    center: { x: 0, z: 0 },
    half: bp.halfExtent,
    walls: bp.walls.flatMap((w) => w.runs.map((r) => ({ from: r.start, to: r.end, thickness: w.thickness }))),
    gates: bp.gates.map((g) => ({ x: g.x, z: g.z, yaw: g.yaw, half: g.openHalf })),
    warGate, roads,
    blocks: [...bp.plots, ...bp.structures].map(turnedRect),
    stations,
  }
}

/** A square line with its corners cut off. */
function squareLine({ half: h, chamfer: c }: { half: number; chamfer: number }): Point[] {
  const k = h - c
  const pts = [[-k, -h], [k, -h], [h, -k], [h, k], [k, h], [-k, h], [-h, k], [-h, -k]].map(([x, z]) => ({ x, z }))
  return c > 0 ? pts : pts.filter((_, i) => i % 2 === 0)
}

// ---------- additions ----------

/** Adds rampart stairs: `planRamparts(layout).stairs` of `wall-defense/`, or anything with a foot to walk to. */
export function withStairs(plan: CityPlan, stairs: readonly { id: string; foot: Point & { y?: number } }[]): CityPlan {
  return {
    ...plan,
    stations: [
      ...plan.stations.filter((s) => s.kind !== 'ramparts'),
      ...stairs.map((s): Station => ({ id: s.id, kind: 'ramparts', x: s.foot.x, y: s.foot.y ?? 0, z: s.foot.z })),
    ],
  }
}
