// The starter base's blueprint: where everything stands, as plain numbers. Pure: no DOM, no Three.
//
// Metres round the base's middle. The War Gate faces +z, the Citadel stands at the back (-z).
// Yaw is the game's: 0 looks along +z, `atan2(x, z)`.
import {
  boundsOf,
  distanceToPolygon,
  distanceToSegment,
  inPolygon,
  inRect,
  octagon,
  rectPolygon,
  type Point,
  type Polygon,
  type Rect,
} from './geometry.ts'
import { FACTION_IDS, type FactionId } from '../core/index.ts'
import { BASE_THEMES, type BaseTheme } from './themes.ts'

export type ZoneId = 'spawn-plaza' | 'marketplace' | 'training-ground' | 'workshop' | 'arena' | 'war-gate' | 'citadel'

export const ZONE_IDS: readonly ZoneId[] = [
  'spawn-plaza',
  'marketplace',
  'training-ground',
  'workshop',
  'arena',
  'war-gate',
  'citadel',
]

export const ZONE_NAMES: Readonly<Record<ZoneId, string>> = {
  'spawn-plaza': 'Spawn Plaza',
  marketplace: 'Marketplace',
  'training-ground': 'Training Ground',
  workshop: 'Blacksmith Workshop',
  arena: 'Arena',
  'war-gate': 'Front War Gate',
  citadel: 'Inner Citadel',
}

export interface Zone {
  id: ZoneId
  name: string
  shape: 'rect' | 'polygon'
  /** The zone's outline; convex. */
  area: Polygon
  bounds: Rect
  centre: Point
}

/** A straight walkable strip, `width` across, with round ends. */
export interface WalkPath {
  id: string
  from: ZoneId
  to: ZoneId
  start: Point
  end: Point
  width: number
}

/** Something that stands in the way inside a zone. */
export interface Solid {
  id: string
  zone: ZoneId
  area: Polygon
  height: number
}

/** A place to stand, and which way to look from it. */
export interface Spot extends Point {
  id: string
  zone: ZoneId
  yaw: number
}

export type NpcRole = 'merchant' | 'smith' | 'trainer' | 'arena-master' | 'gate-guard' | 'citadel-guard' | 'guide'

export interface NpcSpawn extends Spot {
  role: NpcRole
}

export type InteractionKind = 'door' | 'counter' | 'gate' | 'board' | 'practice'

/** Where the player stands to use something; `yaw` looks at it. */
export interface InteractionPoint extends Spot {
  kind: InteractionKind
}

export interface BaseWalls {
  /** The clear ground inside the walls. */
  inner: Rect
  outer: Rect
  thickness: number
  height: number
  /** The standing walls, with the gate's opening left out. */
  segments: readonly { id: string; area: Polygon }[]
  gateOpening: Rect
}

export interface CameraBounds extends Rect {
  minHeight: number
  maxHeight: number
  minDistance: number
  maxDistance: number
}

export interface BaseLayout {
  faction: FactionId
  seed: number
  theme: Readonly<BaseTheme>
  walls: BaseWalls
  zones: readonly Zone[]
  paths: readonly WalkPath[]
  solids: readonly Solid[]
  spawn: Spot
  npcs: readonly NpcSpawn[]
  interactions: readonly InteractionPoint[]
  camera: CameraBounds
}

export const LAYOUT = {
  halfWidth: 37,
  halfDepth: 40,
  wallThickness: 3,
  wallHeight: 7,
  gateHalf: 5,
  avenueWidth: 6,
  streetWidth: 4,
  /** How much room a walker needs. */
  bodyRadius: 0.5,
} as const

const NORTH = 0
const SOUTH = Math.PI

/** A seeded number source (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cm = (v: number): number => Math.round(v * 100) / 100

const box = (x: number, z: number, width: number, depth: number): Point[] =>
  rectPolygon({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 })

function zone(id: ZoneId, shape: Zone['shape'], area: Polygon): Zone {
  const bounds = boundsOf(area)
  return {
    id,
    name: ZONE_NAMES[id],
    shape,
    area,
    bounds,
    centre: { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 },
  }
}

function makeWalls(): BaseWalls {
  const { halfWidth: w, halfDepth: d, wallThickness: t, gateHalf: g } = LAYOUT
  const run = (id: string, minX: number, maxX: number, minZ: number, maxZ: number) => ({
    id,
    area: rectPolygon({ minX, maxX, minZ, maxZ }),
  })
  return {
    inner: { minX: -w, maxX: w, minZ: -d, maxZ: d },
    outer: { minX: -w - t, maxX: w + t, minZ: -d - t, maxZ: d + t },
    thickness: t,
    height: LAYOUT.wallHeight,
    segments: [
      run('back', -w - t, w + t, -d - t, -d),
      run('left', -w - t, -w, -d, d),
      run('right', w, w + t, -d, d),
      run('front-left', -w - t, -g, d, d + t),
      run('front-right', g, w + t, d, d + t),
    ],
    gateOpening: { minX: -g, maxX: g, minZ: d, maxZ: d + t },
  }
}

/**
 * The starter base for a faction. The same faction and seed (a whole number) always give the same base;
 * the seed swaps which side things stand on and nudges their sizes, never the overall plan.
 */
export function starterBaseLayout(faction: FactionId, seed: number): BaseLayout {
  const rnd = random(Math.imul(seed, 31) + FACTION_IDS.indexOf(faction))
  const between = (lo: number, hi: number): number => cm(lo + (hi - lo) * rnd())

  // Which side (-1 or 1 along x) the front and back pairs stand on.
  const market = rnd() < 0.5 ? -1 : 1
  const forge = -market
  const training = rnd() < 0.5 ? -1 : 1
  const ring = -training
  const toward = (side: number): number => (side * Math.PI) / 2

  const frontZ = between(7, 9)
  const backZ = between(-17, -15)
  const plazaR = between(9, 10.5)
  const arenaR = between(9, 9.5)

  const sideRect = (side: number, z: number, near: number, far: number, half: number): Point[] =>
    box((side * (near + far)) / 2, z, far - near, half * 2)

  const arenaX = ring * 24.5
  const zones: Zone[] = [
    zone('spawn-plaza', 'polygon', octagon(0, 2, plazaR)),
    zone('marketplace', 'rect', sideRect(market, frontZ, between(15, 16), between(34, 35), between(8, 8.5))),
    zone('training-ground', 'rect', sideRect(training, backZ, between(15, 16), between(34, 35), between(9.5, 10.5))),
    zone('workshop', 'rect', sideRect(forge, frontZ, between(15, 16), between(34, 35), between(8, 8.5))),
    zone('arena', 'polygon', octagon(arenaX, backZ, arenaR)),
    zone('war-gate', 'rect', rectPolygon({ minX: -10, maxX: 10, minZ: 26, maxZ: 39 })),
    zone('citadel', 'rect', rectPolygon({ minX: -10, maxX: 10, minZ: -39, maxZ: -21 })),
  ]

  // The avenue runs gate to Citadel through the plaza; a street leaves it for each side zone.
  const street = (to: ZoneId, side: number, z: number): WalkPath => ({
    id: `street-${to}`,
    from: 'spawn-plaza',
    to,
    start: { x: 0, z },
    end: { x: side * 17.5, z },
    width: LAYOUT.streetWidth,
  })
  const paths: WalkPath[] = [
    {
      id: 'avenue-gate',
      from: 'spawn-plaza',
      to: 'war-gate',
      start: { x: 0, z: 2 },
      end: { x: 0, z: 28 },
      width: LAYOUT.avenueWidth,
    },
    {
      id: 'avenue-citadel',
      from: 'spawn-plaza',
      to: 'citadel',
      start: { x: 0, z: 2 },
      end: { x: 0, z: -23 },
      width: LAYOUT.avenueWidth,
    },
    street('marketplace', market, frontZ),
    street('workshop', forge, frontZ),
    street('training-ground', training, backZ),
    street('arena', ring, backZ),
  ]

  const solids: Solid[] = []
  const npcs: NpcSpawn[] = []
  const interactions: InteractionPoint[] = []
  const solid = (id: string, zoneId: ZoneId, area: Polygon, height: number): void => {
    solids.push({ id, zone: zoneId, area, height })
  }
  const npc = (id: string, zoneId: ZoneId, role: NpcRole, x: number, z: number, yaw: number): void => {
    npcs.push({ id, zone: zoneId, role, x: cm(x), z: cm(z), yaw })
  }
  const use = (id: string, zoneId: ZoneId, kind: InteractionKind, x: number, z: number, yaw: number): void => {
    interactions.push({ id, zone: zoneId, kind, x: cm(x), z: cm(z), yaw })
  }

  npc('guide', 'spawn-plaza', 'guide', -4, 5, Math.atan2(4, -3))

  // Three counters across the far side of the market, each with its merchant behind it.
  for (let i = 0; i < 3; i++) {
    const z = frontZ + (i - 1) * 5.5
    solid(`stall-${i + 1}`, 'marketplace', box(market * 29, z, 1.4, 3.6), 1.1)
    npc(`merchant-${i + 1}`, 'marketplace', 'merchant', market * 30.8, z, toward(-market))
    use(`stall-${i + 1}`, 'marketplace', 'counter', market * 27.2, z, toward(market))
  }

  // The smithy, with the anvil out in the open in front of it.
  solid('smithy', 'workshop', box(forge * 29, frontZ, 8, 10), 5)
  solid('anvil', 'workshop', box(forge * 20, frontZ + 5, 1.4, 1), 1)
  npc('smith', 'workshop', 'smith', forge * 21.8, frontZ + 5, toward(-forge))
  use('smithy-door', 'workshop', 'door', forge * 24, frontZ, toward(forge))
  use('anvil', 'workshop', 'counter', forge * 18.2, frontZ + 5, toward(forge))

  for (let i = 0; i < 3; i++) {
    const z = backZ + (i - 1) * 5
    solid(`dummy-${i + 1}`, 'training-ground', box(training * 30, z, 0.8, 0.8), 1.8)
    use(`dummy-${i + 1}`, 'training-ground', 'practice', training * 28.4, z, toward(training))
  }
  npc('trainer', 'training-ground', 'trainer', training * 22, backZ + 4, toward(-training))

  // A rail round the fighting ring, open on the side the street comes in by.
  const rail = octagon(arenaX, backZ, arenaR - 1.5)
  for (let i = 0; i < rail.length; i++) {
    const a = rail[i]
    const b = rail[(i + 1) % rail.length]
    if ((a.x + b.x) / 2 === arenaX - ring * (arenaR - 1.5)) continue
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const ox = ((b.z - a.z) / len) * 0.2
    const oz = ((a.x - b.x) / len) * 0.2
    solid(
      `rail-${i + 1}`,
      'arena',
      [
        { x: a.x + ox, z: a.z + oz },
        { x: b.x + ox, z: b.z + oz },
        { x: b.x - ox, z: b.z - oz },
        { x: a.x - ox, z: a.z - oz },
      ],
      1.2,
    )
  }
  npc('arena-master', 'arena', 'arena-master', ring * 18.6, backZ + 1.8, toward(-ring))
  use('arena-board', 'arena', 'board', ring * 17, backZ + 1.8, toward(ring))
  use('arena-ring', 'arena', 'practice', arenaX, backZ, toward(ring))

  solid('gate-tower-left', 'war-gate', box(-7.5, 36.5, 3, 4), 9)
  solid('gate-tower-right', 'war-gate', box(7.5, 36.5, 3, 4), 9)
  npc('gate-guard-left', 'war-gate', 'gate-guard', -5, 33, SOUTH)
  npc('gate-guard-right', 'war-gate', 'gate-guard', 5, 33, SOUTH)
  use('war-gate', 'war-gate', 'gate', 0, 37.5, NORTH)

  solid('keep', 'citadel', box(0, -33, 12, 10), 12)
  npc('citadel-guard-left', 'citadel', 'citadel-guard', -3, -26.5, NORTH)
  npc('citadel-guard-right', 'citadel', 'citadel-guard', 3, -26.5, NORTH)
  use('citadel-door', 'citadel', 'door', 0, -27, SOUTH)

  const walls = makeWalls()
  return {
    faction,
    seed,
    theme: BASE_THEMES[faction],
    walls,
    zones,
    paths,
    solids,
    spawn: { id: 'player', zone: 'spawn-plaza', x: 0, z: 2, yaw: NORTH },
    npcs,
    interactions,
    // Held a metre off the walls, so the view never goes into them.
    camera: {
      minX: walls.inner.minX + 1,
      maxX: walls.inner.maxX - 1,
      minZ: walls.inner.minZ + 1,
      maxZ: walls.inner.maxZ - 1,
      minHeight: 1.5,
      maxHeight: 24,
      minDistance: 4,
      maxDistance: 18,
    },
  }
}

export function zoneOf(layout: BaseLayout, id: ZoneId): Zone {
  const found = layout.zones.find((z) => z.id === id)
  if (!found) throw new Error(`No zone ${id}`)
  return found
}

/** Whether somebody can stand here: on a zone or a path, inside the walls and clear of everything solid. */
export function isWalkable(layout: BaseLayout, x: number, z: number, radius: number = LAYOUT.bodyRadius): boolean {
  const { inner } = layout.walls
  const room = { minX: inner.minX + radius, maxX: inner.maxX - radius, minZ: inner.minZ + radius, maxZ: inner.maxZ - radius }
  if (!inRect(room, x, z)) return false
  const onGround =
    layout.zones.some((zn) => inPolygon(zn.area, x, z)) ||
    layout.paths.some((p) => distanceToSegment(p.start, p.end, x, z) <= p.width / 2)
  return onGround && layout.solids.every((s) => distanceToPolygon(s.area, x, z) >= radius)
}
