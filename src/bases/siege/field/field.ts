// The ground in front of an enemy base in a siege, as plain numbers. Pure: no DOM, no Three.
//
// Metres. The attackers' camp is at -z and they march toward +z, where the wall stands. Yaw is the
// game's: 0 looks along +z, `atan2(x, z)`. The game's screen-right at yaw 0 is -x, so for an
// attacker facing the wall the LEFT lane is at +x and the RIGHT lane at -x.
import { clamp, makeRng, type Rng } from '../../core/index.ts'

export type LaneId = 'left' | 'center' | 'right'
export const LANE_IDS: readonly LaneId[] = ['left', 'center', 'right']

export interface Point {
  x: number
  z: number
}

export interface Rect {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export type SectionKind = 'gate' | 'weak' | 'solid'

/** A stretch of the wall. The gate and the weak sections are where attackers can break in. */
export interface WallSection {
  id: string
  kind: SectionKind
  minX: number
  maxX: number
}

export interface SiegeWall {
  /** The outer face, toward the attackers. */
  faceZ: number
  thickness: number
  height: number
  sections: readonly WallSection[]
}

export interface Lane {
  id: LaneId
  name: string
  /** The middle of the road, from the camp to the wall's foot. */
  line: readonly Point[]
  halfWidth: number
  /** How far the road climbs above (or drops below) the plain in its middle part. */
  rise: number
  /** The wall section it ends at. */
  goal: string
}

export type ObstacleKind = 'rock' | 'ridge' | 'tower'

/** Something solid: a line from `a` to `b` with round ends, `radius` thick (a rock's or tower's ends are the same point). */
export interface Obstacle {
  id: string
  kind: ObstacleKind
  a: Point
  b: Point
  radius: number
  height: number
}

/** A place to stand with a rock between you and the wall. */
export interface CoverSpot extends Point {
  id: string
  lane: LaneId
  rock: string
}

export interface Turret extends Point {
  id: string
  /** The tower it stands on. */
  tower: string
  /** The muzzle's height over the plain. */
  height: number
  yaw: number
  /** It turns this far to either side of `yaw`. */
  halfArc: number
  minRange: number
  maxRange: number
}

export type TrapKind = 'sinkpit' | 'bramble-snare' | 'cinder-cache'

/** A round zone on a road where a trap can lie. What it does is for the siege rules to say. */
export interface TrapZone extends Point {
  id: string
  kind: TrapKind
  lane: LaneId
  radius: number
}

export type WaypointKind = 'camp' | 'muster' | 'road' | 'bypass' | 'assault'

export interface Waypoint extends Point {
  id: string
  kind: WaypointKind
  /** Null for the camp, which belongs to all three. */
  lane: LaneId | null
}

/** A straight walk between two waypoints, either way. */
export interface PathEdge {
  id: string
  a: string
  b: string
  /** A `link` crosses from one lane to the next. */
  kind: 'lane' | 'link'
  length: number
  /** Trap zones a squad on this walk steps into. */
  traps: readonly string[]
  /** How many turrets can hit a squad here, averaged along the walk. */
  exposure: number
}

export interface SiegeField {
  seed: number
  bounds: Rect
  camp: Rect
  wall: SiegeWall
  lanes: Readonly<Record<LaneId, Lane>>
  obstacles: readonly Obstacle[]
  cover: readonly CoverSpot[]
  turrets: readonly Turret[]
  traps: readonly TrapZone[]
  waypoints: readonly Waypoint[]
  edges: readonly PathEdge[]
}

export const FIELD = {
  halfWidth: 60,
  halfDepth: 80,
  campFront: -58,
  wall: { faceZ: 50, thickness: 4, height: 8, gateHalf: 5, weakAt: 34, weakHalf: 4 },
  tower: { at: [9, 24, 48], z: 52, radius: 3, height: 10 },
  turret: { height: 11, minRange: 8, maxRange: 45, halfArc: (55 * Math.PI) / 180, toeIn: 0.25 },
  /** Room kept free of rocks to either side of every walk. */
  squadRoom: 1.6,
  bodyRadius: 0.5,
  /** The height a turret aims at above the ground. */
  chest: 1,
  /** A road's rise fades out over this far past its edge. */
  bank: 12,
  ridgeHeight: 6,
  trapRadius: 2.2,
  /** How far off the road's middle a trap lies, and how far to the other side the way round it goes. */
  trapOffset: 1.5,
  bypassOffset: 3.2,
} as const

const LANES: Readonly<Record<LaneId, Lane>> = {
  left: {
    id: 'left',
    name: 'High Road',
    line: [{ x: 28, z: -58 }, { x: 40, z: -30 }, { x: 42, z: 0 }, { x: 36, z: 26 }, { x: 34, z: 46 }],
    halfWidth: 6,
    rise: 3,
    goal: 'weak-left',
  },
  center: {
    id: 'center',
    name: 'Gate Road',
    line: [{ x: 0, z: -58 }, { x: -5, z: -30 }, { x: 5, z: 0 }, { x: 0, z: 26 }, { x: 0, z: 46 }],
    halfWidth: 7,
    rise: 0,
    goal: 'gate',
  },
  right: {
    id: 'right',
    name: 'Low Gully',
    line: [{ x: -28, z: -58 }, { x: -38, z: -30 }, { x: -44, z: 0 }, { x: -38, z: 26 }, { x: -34, z: 46 }],
    halfWidth: 5,
    rise: -2.5,
    goal: 'weak-right',
  },
}

/** The legs of each lane (by their first point) with a trap on them. */
const TRAP_LEGS: Readonly<Record<LaneId, readonly number[]>> = { left: [2], center: [1, 2], right: [2] }
const TRAP_KINDS: readonly TrapKind[] = ['sinkpit', 'bramble-snare', 'cinder-cache']
/** The lane points where a link crosses to the next lane: behind the ridges, before the last push, at the wall's foot. */
const LINK_AT: readonly number[] = [1, 3, 4]

// ---- plane geometry ----

function distToSegment(a: Point, b: Point, x: number, z: number): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const len2 = dx * dx + dz * dz
  const t = len2 === 0 ? 0 : clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1)
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t)
}

function distToLine(line: readonly Point[], x: number, z: number): number {
  let best = Infinity
  for (let i = 1; i < line.length; i++) best = Math.min(best, distToSegment(line[i - 1], line[i], x, z))
  return best
}

const smooth = (t: number): number => {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}

/** The point `along` (0-1) a leg of a lane, `aside` metres off its middle (above 0 is toward +x). */
function onLeg(lane: Lane, leg: number, along: number, aside: number): Point {
  const a = lane.line[leg]
  const b = lane.line[leg + 1]
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const ux = (b.x - a.x) / len
  const uz = (b.z - a.z) / len
  return { x: a.x + (b.x - a.x) * along + uz * aside, z: a.z + (b.z - a.z) * along - ux * aside }
}

// ---- what the field answers ----

/** The ground's height over the plain. Flat in the camp and at the wall's foot. */
export function fieldHeight(x: number, z: number): number {
  const along = smooth((z + 50) / 30) * (1 - smooth((z - 20) / 24))
  if (along === 0) return 0
  let y = 0
  for (const id of LANE_IDS) {
    const lane = LANES[id]
    if (lane.rise === 0) continue
    y += lane.rise * along * (1 - smooth((distToLine(lane.line, x, z) - lane.halfWidth) / FIELD.bank))
  }
  return y
}

/** The lane whose road a point is on, or null. */
export function laneAt(field: SiegeField, x: number, z: number): LaneId | null {
  for (const id of LANE_IDS) if (distToLine(field.lanes[id].line, x, z) <= field.lanes[id].halfWidth) return id
  return null
}

/** Whether a body fits here: on the field, in front of the wall and clear of everything solid. */
export function isOpen(field: SiegeField, x: number, z: number, radius: number = FIELD.bodyRadius): boolean {
  const b = field.bounds
  if (x < b.minX + radius || x > b.maxX - radius || z < b.minZ + radius || z > field.wall.faceZ - radius) return false
  return field.obstacles.every((o) => distToSegment(o.a, o.b, x, z) >= o.radius + radius)
}

/** Whether a point is within a turret's reach and turning arc, whatever stands between. */
export function inArc(t: Turret, x: number, z: number): boolean {
  const dx = x - t.x
  const dz = z - t.z
  const d = Math.hypot(dx, dz)
  if (d < t.minRange || d > t.maxRange) return false
  const off = Math.atan2(dx, dz) - t.yaw
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= t.halfArc
}

/** Whether a turret can hit someone standing here: in its arc, with no rock, ridge or rise in the way. */
export function turretCanHit(field: Pick<SiegeField, 'obstacles'>, t: Turret, x: number, z: number): boolean {
  if (!inArc(t, x, z)) return false
  const endY = fieldHeight(x, z) + FIELD.chest
  const steps = Math.ceil(Math.hypot(x - t.x, z - t.z) / 0.5)
  for (let i = 1; i < steps; i++) {
    const k = i / steps
    const px = t.x + (x - t.x) * k
    const pz = t.z + (z - t.z) * k
    // Height of the shot over the ground right under it.
    const clear = t.height + (endY - t.height) * k - fieldHeight(px, pz)
    if (clear <= 0) return false
    for (const o of field.obstacles) {
      if (clear < o.height && o.id !== t.tower && distToSegment(o.a, o.b, px, pz) < o.radius) return false
    }
  }
  return true
}

/** The turrets that can hit someone standing here. */
export function turretsOn(field: SiegeField, x: number, z: number): Turret[] {
  return field.turrets.filter((t) => turretCanHit(field, t, x, z))
}

/** The trap zone a point is in, or null. */
export function trapAt(field: SiegeField, x: number, z: number): TrapZone | null {
  return field.traps.find((t) => Math.hypot(x - t.x, z - t.z) <= t.radius) ?? null
}

/** The waypoint nearest to a point, of one lane if asked. */
export function nearestWaypoint(field: SiegeField, x: number, z: number, lane?: LaneId): Waypoint {
  let best: Waypoint | null = null
  let bestD = Infinity
  for (const w of field.waypoints) {
    if (lane && w.lane !== lane) continue
    const d = Math.hypot(w.x - x, w.z - z)
    if (d < bestD) {
      best = w
      bestD = d
    }
  }
  if (!best) throw new Error('siege field has no waypoints')
  return best
}

export const assaultPoint = (lane: LaneId): string => `${lane}-${LANES[lane].line.length - 1}`

export interface RouteOptions {
  /** Extra metres a squad would walk to keep out of one trap; 0 ignores traps. Default 30. */
  trapCost?: number
  /** Extra metres per metre walked under one turret's fire. Default 0: the shortest way. */
  fireCost?: number
  /** Edges that are shut. */
  closed?: readonly string[]
  /** Traps already sprung or cleared. */
  cleared?: readonly string[]
}

export interface Route {
  /** Waypoint ids, both ends included. */
  points: string[]
  length: number
  traps: string[]
}

/** The cheapest way between two waypoints, or null if there is none. */
export function findRoute(field: SiegeField, from: string, to: string, opts: RouteOptions = {}): Route | null {
  const { trapCost = 30, fireCost = 0, closed = [], cleared = [] } = opts
  const ids = field.waypoints.map((w) => w.id)
  if (!ids.includes(from) || !ids.includes(to)) return null
  const live = (e: PathEdge): string[] => e.traps.filter((t) => !cleared.includes(t))
  const cost = new Map<string, number>([[from, 0]])
  const via = new Map<string, { edge: PathEdge; prev: string }>()
  const done = new Set<string>()
  for (;;) {
    let at: string | null = null
    for (const [id, c] of cost) if (!done.has(id) && (at === null || c < (cost.get(at) ?? Infinity))) at = id
    if (at === null) return null
    if (at === to) break
    done.add(at)
    const base = cost.get(at) ?? 0
    for (const e of field.edges) {
      if ((e.a !== at && e.b !== at) || closed.includes(e.id)) continue
      const next = e.a === at ? e.b : e.a
      const c = base + e.length * (1 + fireCost * e.exposure) + trapCost * live(e).length
      if (c < (cost.get(next) ?? Infinity)) {
        cost.set(next, c)
        via.set(next, { edge: e, prev: at })
      }
    }
  }
  const points = [to]
  const traps = new Set<string>()
  let length = 0
  for (let step = via.get(to); step; step = via.get(step.prev)) {
    points.unshift(step.prev)
    length += step.edge.length
    for (const t of live(step.edge)) traps.add(t)
  }
  return { points, length, traps: [...traps] }
}

// ---- building it ----

function buildWall(): SiegeWall {
  const { faceZ, thickness, height, gateHalf, weakAt, weakHalf } = FIELD.wall
  const w = FIELD.halfWidth
  const section = (id: string, kind: SectionKind, minX: number, maxX: number): WallSection => ({ id, kind, minX, maxX })
  return {
    faceZ,
    thickness,
    height,
    sections: [
      section('wall-far-right', 'solid', -w, -weakAt - weakHalf),
      section('weak-right', 'weak', -weakAt - weakHalf, -weakAt + weakHalf),
      section('wall-right', 'solid', -weakAt + weakHalf, -gateHalf),
      section('gate', 'gate', -gateHalf, gateHalf),
      section('wall-left', 'solid', gateHalf, weakAt - weakHalf),
      section('weak-left', 'weak', weakAt - weakHalf, weakAt + weakHalf),
      section('wall-far-left', 'solid', weakAt + weakHalf, w),
    ],
  }
}

function buildTowers(): { towers: Obstacle[]; turrets: Turret[] } {
  const towers: Obstacle[] = []
  const turrets: Turret[] = []
  const { at, z, radius, height } = FIELD.tower
  const { toeIn, ...gun } = FIELD.turret
  for (const [side, sign] of [['left', 1], ['right', -1]] as const) {
    at.forEach((out, i) => {
      const p = { x: out * sign, z }
      const tower = `tower-${side}-${i}`
      towers.push({ id: tower, kind: 'tower', a: p, b: p, radius, height })
      // Facing out from the wall (yaw pi), the outer ones turned in toward the field.
      const yaw = Math.PI + (i === 0 ? 0 : toeIn * sign)
      turrets.push({ id: `turret-${side}-${i}`, tower, ...p, ...gun, yaw })
    })
  }
  return { towers, turrets }
}

/** Two ridges between each pair of lanes, with a gap for each link. */
function buildRidges(): Obstacle[] {
  const ridges: Obstacle[] = []
  for (const [side, sign] of [['left', 1], ['right', -1]] as const) {
    const ridge = (name: string, radius: number, a: Point, b: Point): void => {
      ridges.push({ id: `ridge-${side}-${name}`, kind: 'ridge', a, b, radius, height: FIELD.ridgeHeight })
    }
    ridge('near', 4, { x: 15 * sign, z: -50 }, { x: 18 * sign, z: -40 })
    ridge('long', 6, { x: 20 * sign, z: -17 }, { x: 21 * sign, z: 14 })
  }
  return ridges
}

function buildLaneFeatures(lane: Lane, rng: Rng): { rocks: Obstacle[]; cover: CoverSpot[]; traps: TrapZone[]; bypass: Waypoint[] } {
  const rocks: Obstacle[] = []
  const cover: CoverSpot[] = []
  const traps: TrapZone[] = []
  const bypass: Waypoint[] = []
  let side = rng() < 0.5 ? 1 : -1
  for (let leg = 0; leg < lane.line.length - 1; leg++) {
    const trapped = TRAP_LEGS[lane.id].includes(leg)
    if (trapped) {
      const id = `trap-${lane.id}-${leg}`
      const kind = TRAP_KINDS[Math.floor(rng() * TRAP_KINDS.length)]
      traps.push({ id, kind, lane: lane.id, radius: FIELD.trapRadius, ...onLeg(lane, leg, 0.5, side * FIELD.trapOffset) })
      bypass.push({ id: `${lane.id}-${leg}-bypass`, kind: 'bypass', lane: lane.id, ...onLeg(lane, leg, 0.5, -side * FIELD.bypassOffset) })
    }
    for (const along of [0.24, 0.76]) {
      const n = rocks.length
      const radius = ((lane.halfWidth - 2) / 2) * (0.8 + 0.2 * rng())
      const p = onLeg(lane, leg, along + (rng() - 0.5) * 0.06, side * (lane.halfWidth - radius))
      const rock: Obstacle = { id: `rock-${lane.id}-${n}`, kind: 'rock', a: p, b: p, radius, height: 2.6 + 0.8 * rng() }
      rocks.push(rock)
      cover.push({ id: `cover-${lane.id}-${n}`, lane: lane.id, rock: rock.id, x: p.x, z: p.z - radius - FIELD.bodyRadius - 0.3 })
      // On a leg with a trap both rocks stand on the trap's side, so the way round it stays clear.
      if (!trapped) side = -side
    }
    if (trapped) side = -side
  }
  return { rocks, cover, traps, bypass }
}

function buildEdge(field: Omit<SiegeField, 'edges'>, a: Waypoint, b: Waypoint, kind: PathEdge['kind']): PathEdge {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const traps = field.traps.filter((t) => distToSegment(a, b, t.x, t.z) < t.radius + FIELD.bodyRadius).map((t) => t.id)
  const samples = Math.max(2, Math.ceil(length / 3))
  let hits = 0
  for (let i = 0; i < samples; i++) {
    const k = (i + 0.5) / samples
    const x = a.x + (b.x - a.x) * k
    const z = a.z + (b.z - a.z) * k
    for (const t of field.turrets) if (turretCanHit(field, t, x, z)) hits++
  }
  return { id: `${a.id}>${b.id}`, a: a.id, b: b.id, kind, length, traps, exposure: hits / samples }
}

/**
 * The battlefield. The roads, ridges, wall and turrets are always the same; the seed picks which
 * side of a road each rock and trap is on, the rocks' sizes and the kinds of trap.
 */
export function siegeField(seed = 1): SiegeField {
  const rng = makeRng(seed)
  const { towers, turrets } = buildTowers()
  const obstacles: Obstacle[] = [...towers, ...buildRidges()]
  const cover: CoverSpot[] = []
  const traps: TrapZone[] = []
  const camp: Waypoint = { id: 'camp', kind: 'camp', lane: null, x: 0, z: -70 }
  const waypoints: Waypoint[] = [camp]
  const pairs: [Waypoint, Waypoint, PathEdge['kind']][] = []
  const roads: Record<LaneId, Waypoint[]> = { left: [], center: [], right: [] }

  for (const id of LANE_IDS) {
    const lane = LANES[id]
    const last = lane.line.length - 1
    const road = lane.line.map((p, i): Waypoint => ({
      id: `${id}-${i}`,
      kind: i === 0 ? 'muster' : i === last ? 'assault' : 'road',
      lane: id,
      ...p,
    }))
    roads[id] = road
    const made = buildLaneFeatures(lane, rng)
    obstacles.push(...made.rocks)
    cover.push(...made.cover)
    traps.push(...made.traps)
    waypoints.push(...road, ...made.bypass)
    pairs.push([camp, road[0], 'lane'])
    for (let i = 0; i < last; i++) pairs.push([road[i], road[i + 1], 'lane'])
    TRAP_LEGS[id].forEach((leg, i) => {
      pairs.push([road[leg], made.bypass[i], 'lane'], [made.bypass[i], road[leg + 1], 'lane'])
    })
  }
  for (const i of LINK_AT) {
    pairs.push([roads.left[i], roads.center[i], 'link'], [roads.center[i], roads.right[i], 'link'])
  }

  const { halfWidth: w, halfDepth: d } = FIELD
  const field: Omit<SiegeField, 'edges'> = {
    seed,
    bounds: { minX: -w, maxX: w, minZ: -d, maxZ: FIELD.wall.faceZ + FIELD.wall.thickness },
    camp: { minX: -40, maxX: 40, minZ: -d, maxZ: FIELD.campFront },
    wall: buildWall(),
    lanes: LANES,
    obstacles,
    cover,
    turrets,
    traps,
    waypoints,
  }
  return { ...field, edges: pairs.map(([a, b, kind]) => buildEdge(field, a, b, kind)) }
}
