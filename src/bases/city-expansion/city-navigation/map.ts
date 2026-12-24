// A city as its map sees it: plain numbers, made from whatever plan the city was built from. No DOM, no Three.
//
// Metres round the city's middle. North is +z, where the War Gate stands; yaw 0 looks north and falls as one turns
// right, so east is -x. The three makers below read plans by their shape alone, so this folder needs none of the
// folders that draw those cities.
import type { FactionId } from '../../core/index.ts'
import { rectPolygon, type BaseLayout, type InteractionPoint, type Point, type Polygon, type Rect, type ZoneId } from '../../layout/index.ts'

export type PlaceKind = 'marketplace' | 'training' | 'blacksmith' | 'war-room' | 'arena' | 'war-gate' | 'landmark' | 'building'

/** The places every signpost names first, in the order the map lists them. */
export const KEY_KINDS: readonly PlaceKind[] = ['marketplace', 'training', 'blacksmith', 'war-room', 'arena', 'war-gate']

export const KIND_NAMES: Readonly<Record<PlaceKind, string>> = {
  marketplace: 'Marketplace',
  training: 'Training Ground',
  blacksmith: 'Blacksmith',
  'war-room': 'War Room',
  arena: 'Arena',
  'war-gate': 'Front War Gate',
  landmark: 'Landmark',
  building: 'Building',
}

export const isKeyKind = (kind: PlaceKind): boolean => KEY_KINDS.includes(kind)

/** Somewhere to go. */
export interface CityPlace {
  id: string
  kind: PlaceKind
  name: string
  /** Its middle: where the pin stands. */
  x: number
  z: number
  /** Where a visitor stands, and which way they look from there. */
  stand: Point
  yaw: number
}

export interface MapRoad {
  area?: Polygon
  /** A road that runs round a closed line instead. */
  loop?: Polygon
  width: number
}

export interface MapWall {
  from: Point
  to: Point
  thickness: number
}

export interface MapBlock {
  area: Polygon
  /** Drawn stronger: one of the places. */
  key: boolean
}

export interface CityMap {
  faction: FactionId
  seed: number
  /** 1 (outpost) to 5 (capital). */
  level: number
  name: string
  /** Metres from the middle to the furthest wall. */
  half: number
  outline: Polygon
  spawn: Point & { yaw: number }
  courts: readonly Polygon[]
  roads: readonly MapRoad[]
  water: readonly MapRoad[]
  walls: readonly MapWall[]
  blocks: readonly MapBlock[]
  places: readonly CityPlace[]
  /** Everything nobody can walk through. */
  solids: readonly Polygon[]
  /** Where the townsfolk walk, line by line: no signpost is put there. */
  lanes?: readonly (readonly [Point, Point])[]
}

/** A building the player put down themselves. `yaw` is the way its front faces. */
export interface CustomBuilding {
  id: string
  name: string
  kind: PlaceKind
  x: number
  z: number
  yaw: number
  width: number
  depth: number
  /** false: on the map, but with no pin of its own (a house, a wall). */
  pin?: boolean
  /** false: open ground one can walk over (a yard). */
  solid?: boolean
}

/** How far before a door a visitor stops. */
const DOORSTEP = 2

/** The corners of a turned rectangle; `width` runs across its front. */
export function turnedRect(b: Pick<CustomBuilding, 'x' | 'z' | 'yaw' | 'width' | 'depth'>): Point[] {
  const s = Math.sin(b.yaw)
  const c = Math.cos(b.yaw)
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => {
    const w = (i * b.width) / 2
    const d = (j * b.depth) / 2
    return { x: b.x + w * c + d * s, z: b.z - w * s + d * c }
  })
}

const middle = (r: Rect): Point => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 })

function atFront(id: string, kind: PlaceKind, name: string, b: Point & { yaw: number; depth: number }): CityPlace {
  const out = b.depth / 2 + DOORSTEP
  return {
    id, kind, name, x: b.x, z: b.z,
    stand: { x: b.x + Math.sin(b.yaw) * out, z: b.z + Math.cos(b.yaw) * out },
    yaw: b.yaw + Math.PI,
  }
}

/** A second place of the same name becomes "… 2". */
function numbered(places: readonly CityPlace[]): CityPlace[] {
  const seen = new Map<string, number>()
  return places.map((p) => {
    const n = (seen.get(p.name) ?? 0) + 1
    seen.set(p.name, n)
    return n === 1 ? p : { ...p, name: `${p.name} ${n}` }
  })
}

const order = (p: CityPlace): number => {
  const i = KEY_KINDS.indexOf(p.kind)
  return i >= 0 ? i : p.kind === 'landmark' ? 10 : 11
}
const sorted = (places: readonly CityPlace[]): CityPlace[] => numbered([...places].sort((a, b) => order(a) - order(b)))

// ---------- the starter base ----------

const ZONE_KIND: Readonly<Record<ZoneId, PlaceKind>> = {
  'spawn-plaza': 'landmark',
  marketplace: 'marketplace',
  'training-ground': 'training',
  workshop: 'blacksmith',
  arena: 'arena',
  'war-gate': 'war-gate',
  citadel: 'war-room',
}

/** The map of a starter base (`starterBaseLayout`): a Level 1 outpost. */
export function cityMapFromLayout(layout: BaseLayout): CityMap {
  const { walls } = layout
  const places = layout.zones.map((zone): CityPlace => {
    const kind = ZONE_KIND[zone.id]
    let use: InteractionPoint | null = null
    for (const p of layout.interactions) {
      if (p.zone !== zone.id) continue
      if (!use || Math.hypot(p.x - zone.centre.x, p.z - zone.centre.z) < Math.hypot(use.x - zone.centre.x, use.z - zone.centre.z)) use = p
    }
    const at = use ?? layout.spawn
    return {
      id: zone.id, kind, name: kind === 'landmark' ? zone.name : KIND_NAMES[kind],
      x: zone.centre.x, z: zone.centre.z, stand: { x: at.x, z: at.z }, yaw: at.yaw,
    }
  })
  return {
    faction: layout.faction,
    seed: layout.seed,
    level: 1,
    name: layout.theme.baseName,
    half: Math.max(walls.outer.maxX, walls.outer.maxZ),
    outline: rectPolygon(walls.outer),
    spawn: { x: layout.spawn.x, z: layout.spawn.z, yaw: layout.spawn.yaw },
    courts: layout.zones.map((z) => z.area),
    roads: layout.paths.map((p) => {
      const len = Math.hypot(p.end.x - p.start.x, p.end.z - p.start.z)
      return {
        area: turnedRect({
          x: (p.start.x + p.end.x) / 2, z: (p.start.z + p.end.z) / 2,
          yaw: Math.atan2(p.end.x - p.start.x, p.end.z - p.start.z), width: p.width, depth: len,
        }),
        width: p.width,
      }
    }),
    water: [],
    walls: walls.segments.map((s) => alongMiddle(s.area)),
    blocks: layout.solids.map((s) => ({ area: s.area, key: s.height > 3 })),
    places: sorted(places),
    solids: [...layout.solids, ...walls.segments].map((s) => s.area),
  }
}

/** A long box as a line with a thickness. */
function alongMiddle(area: Polygon): MapWall {
  const [a, b, c, d] = area
  const mid = (p: Point, q: Point): Point => ({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 })
  const ab = Math.hypot(b.x - a.x, b.z - a.z)
  const bc = Math.hypot(c.x - b.x, c.z - b.z)
  return ab > bc ? { from: mid(a, d), to: mid(b, c), thickness: bc } : { from: mid(a, b), to: mid(c, d), thickness: ab }
}

// ---------- the growing city ----------

interface LineLike { half: number; chamfer: number }
interface SpotLike extends Point { id: string; name?: string; kind: string; yaw: number; width: number; depth: number }

/** What the map reads of a grown city's plan (`getCityTierBlueprint` in `growth-tiers/`). */
export interface BlueprintLike {
  tier: number
  name: string
  faction: FactionId
  seed: number
  halfExtent: number
  outline: LineLike
  spawn: Point & { yaw: number }
  walls: readonly { id: string; thickness: number; runs: readonly { start: Point; end: Point }[] }[]
  gates: readonly (Point & { id: string; ring: string; side: string; yaw: number; depth: number })[]
  plots: readonly SpotLike[]
  structures: readonly SpotLike[]
  courts: readonly { id: string; kind: string; name: string; area: Rect }[]
  roads: readonly { area?: Rect; line?: LineLike; width: number }[]
  canals: readonly (LineLike & { halfWidth: number })[]
}

/** A square line with its corners cut off. */
export function linePolygon({ half: h, chamfer: c }: LineLike): Point[] {
  if (c <= 0) return rectPolygon({ minX: -h, maxX: h, minZ: -h, maxZ: h })
  const k = h - c
  return [
    { x: -k, z: -h }, { x: k, z: -h }, { x: h, z: -k }, { x: h, z: k },
    { x: k, z: h }, { x: -k, z: h }, { x: -h, z: k }, { x: -h, z: -k },
  ]
}

const COURT_KIND: Readonly<Record<string, PlaceKind>> = { market: 'marketplace', training: 'training', arena: 'arena', plaza: 'landmark', parade: 'landmark' }

/** The map of a grown city. `solids` is `citySolids(blueprint)`. */
export function cityMapFromBlueprint(bp: BlueprintLike, solids: readonly { area: Polygon }[]): CityMap {
  const places: CityPlace[] = []
  const warHall = bp.structures.some((s) => s.kind === 'war-hall')
  for (const c of bp.courts) {
    const kind = COURT_KIND[c.kind]
    if (!kind) continue
    const at = middle(c.area)
    places.push({ id: c.id, kind, name: kind === 'landmark' ? c.name : KIND_NAMES[kind], ...at, stand: at, yaw: 0 })
  }
  for (const s of bp.structures) {
    const name = s.name ?? s.id
    if (s.kind === 'smithy') places.push(atFront(s.id, 'blacksmith', KIND_NAMES.blacksmith, s))
    else if (s.kind === 'war-hall') places.push(atFront(s.id, 'war-room', KIND_NAMES['war-room'], s))
    // Until the city has a hall for it, the war is planned in the lord's own.
    else if (s.kind === 'hall') places.push(atFront(s.id, warHall ? 'landmark' : 'war-room', warHall ? name : KIND_NAMES['war-room'], s))
    else if (s.kind === 'arena') places.push(atFront(s.id, 'arena', KIND_NAMES.arena, s))
    else if (s.kind === 'landmark') places.push(atFront(s.id, 'landmark', name, s))
    else if (s.kind === 'storehouse' || s.kind === 'lodge' || (s.kind === 'barracks' && !/\d$/.test(s.id))) places.push(atFront(s.id, 'building', name, s))
  }
  // The War Gate is the front gate of the outermost wall: it moves outward as the city grows, and keeps its id.
  const outer = bp.walls[bp.walls.length - 1]?.id
  const gate = bp.gates.find((g) => g.ring === outer && g.side === 'front')
  if (gate) places.push({ ...atFront('war-gate', 'war-gate', KIND_NAMES['war-gate'], { ...gate, yaw: gate.yaw + Math.PI }) })
  const named = new Set(places.map((p) => p.id))
  return {
    faction: bp.faction,
    seed: bp.seed,
    level: bp.tier,
    name: bp.name,
    half: bp.halfExtent,
    outline: linePolygon(bp.outline),
    spawn: { x: bp.spawn.x, z: bp.spawn.z, yaw: bp.spawn.yaw },
    courts: bp.courts.map((c) => rectPolygon(c.area)),
    roads: bp.roads.map((r) => ({ area: r.area && rectPolygon(r.area), loop: r.line && linePolygon(r.line), width: r.width })),
    water: bp.canals.map((c) => ({ loop: linePolygon(c), width: c.halfWidth * 2 })),
    walls: bp.walls.flatMap((w) => w.runs.map((r) => ({ from: r.start, to: r.end, thickness: w.thickness }))),
    blocks: [
      ...bp.plots.map((p) => ({ area: turnedRect(p), key: false })),
      ...bp.structures.map((s) => ({ area: turnedRect(s), key: named.has(s.id) })),
    ],
    places: sorted(places),
    solids: solids.map((s) => s.area),
  }
}

// ---------- a base the player laid out ----------

/** What the map reads of a placed piece (`pieceSpots` in `base-builder/`). `width` and `depth` are along x and z. */
export interface PieceSpotLike extends Point {
  id: number | string
  kind: string
  yaw: number
  width: number
  depth: number
}

/** What each piece of the base builder is on the map; a kind that is not here is drawn without a pin. */
const PIECE_KIND: Readonly<Record<string, PlaceKind>> = {
  keep: 'war-room', workshop: 'blacksmith', 'training-yard': 'training', gatehouse: 'war-gate', arena: 'arena',
  hall: 'building', storehouse: 'building', fountain: 'landmark', monument: 'landmark',
}

/** Placed pieces as buildings for the map. The stalls together are one Marketplace, pinned at the most central. */
export function buildingsFromPieces(spots: readonly PieceSpotLike[], nameOf: (kind: string) => string = (k) => k): CustomBuilding[] {
  const stalls = spots.filter((s) => s.kind === 'stall')
  const spread = (a: PieceSpotLike): number => stalls.reduce((n, b) => n + Math.hypot(a.x - b.x, a.z - b.z), 0)
  const market = stalls.reduce<PieceSpotLike | null>((best, s) => (!best || spread(s) < spread(best) - 1e-6 ? s : best), null)
  return spots.map((s) => {
    const kind = s === market ? 'marketplace' : PIECE_KIND[s.kind]
    // A quarter turn swaps the sides back to "across the front" and "deep".
    const across = Math.abs(Math.sin(s.yaw)) > 0.5
    return {
      id: `piece-${s.id}`, kind: kind ?? 'building',
      name: kind && isKeyKind(kind) ? KIND_NAMES[kind] : nameOf(s.kind),
      x: s.x, z: s.z, yaw: s.yaw, width: across ? s.depth : s.width, depth: across ? s.width : s.depth,
      pin: kind !== undefined, solid: s.kind !== 'training-yard',
    }
  })
}

/** Half the way through a builder's gatehouse. */
const GATE_WAY = 2

/** Puts buildings on a map. A gatehouse leaves its middle open to walk through. */
export function withBuildings(map: CityMap, buildings: readonly CustomBuilding[]): CityMap {
  if (!buildings.length) return map
  const solids: Polygon[] = []
  for (const b of buildings) {
    if (b.solid === false) continue
    const side = b.width / 2 - GATE_WAY
    if (b.kind !== 'war-gate' || side <= 0) solids.push(turnedRect(b))
    else {
      for (const s of [-1, 1]) {
        const off = s * (GATE_WAY + side / 2)
        solids.push(turnedRect({ ...b, x: b.x + off * Math.cos(b.yaw), z: b.z - off * Math.sin(b.yaw), width: side }))
      }
    }
  }
  const pinned = buildings.filter((b) => b.pin !== false).map((b) =>
    // One arrives at a gate from inside.
    atFront(b.id, b.kind, b.name, b.kind === 'war-gate' ? { ...b, yaw: Math.atan2(-b.x, -b.z) } : b))
  return {
    ...map,
    blocks: [...map.blocks, ...buildings.map((b) => ({ area: turnedRect(b), key: b.pin !== false }))],
    places: sorted([...map.places, ...pinned]),
    solids: [...map.solids, ...solids],
  }
}

/** The map of a base laid out in the base builder: `half` is half its plot in metres, `level` its plot level + 1. */
export function cityMapFromPieces(
  base: { faction: FactionId; seed: number; half: number; level?: number; name?: string },
  spots: readonly PieceSpotLike[],
  nameOf?: (kind: string) => string,
): CityMap {
  const { half } = base
  const road = 2
  return withBuildings({
    faction: base.faction, seed: base.seed, level: base.level ?? 1, name: base.name ?? 'Your City', half,
    outline: linePolygon({ half, chamfer: 0 }),
    spawn: { x: 0, z: 0, yaw: 0 },
    courts: [linePolygon({ half: road * 2, chamfer: 0 })],
    roads: [{ area: rectPolygon({ minX: -road, maxX: road, minZ: 0, maxZ: half }), width: road * 2 }],
    water: [], walls: [], blocks: [], places: [], solids: [],
  }, buildingsFromPieces(spots, nameOf))
}
