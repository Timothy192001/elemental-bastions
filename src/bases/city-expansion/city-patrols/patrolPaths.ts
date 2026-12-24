// Where the city's soldiers walk, as plain numbers: rounded paths measured by the metre, the lanes round a wall walk or
// up and down a street, and who gives way where two beats cross. Pure: no DOM, no Three.
// Metres; yaw 0 looks along +z (`atan2(x, z)`), so a walker's left is +x when it looks along +z.
import { LAYOUT, isWalkable, zoneOf, type BaseLayout } from '../../layout/index.ts'
import { NPC_ROOM } from './gatehouseGuards.ts'

export interface PathPoint {
  x: number
  y: number
  z: number
}

export interface PathSpot extends PathPoint {
  yaw: number
}

/** Points in order, with how far along each lies. A closed path runs on from its last point to its first. */
export interface PatrolPath {
  points: readonly PathPoint[]
  at: readonly number[]
  length: number
  closed: boolean
}

/** A stretch of ground only one squad may be on at a time. */
export interface CrossingZone {
  id: string
  from: { x: number; z: number }
  to: { x: number; z: number }
  radius: number
}

/** Where a path runs through a crossing; `end` may lie past a closed path's length. */
export interface ZoneSpan {
  zone: string
  start: number
  end: number
}

export type BeatKind = 'rampart' | 'avenue' | 'market' | 'yard'

/** A line patrols walk up and down, keeping to their own side. */
export interface Beat {
  id: string
  kind: BeatKind
  /** The middle of the walk. */
  line: readonly PathPoint[]
  /** From the middle to the lane the file walks in. */
  lane: number
}

/** Everything the module has to know about a city. Hand in your own for a city that is not a `BaseLayout`. */
export interface PatrolSite {
  beats: readonly Beat[]
  crossings: readonly CrossingZone[]
  /** The middle of the War Gate's inner face; `yaw` looks out through it. */
  gate: PathSpot
  /** Half of the way through the gate that has to stay clear. */
  gateHalf: number
  /** The relief's way, from where it musters to the gate. Its first 11 m have to be room to form up. */
  relief: readonly PathPoint[]
  /** Whether a guard may be posted here. */
  free(x: number, z: number): boolean
}

export const PATHS = {
  /** From the middle of the avenue to the patrol's file: outside the four files of a shift change. */
  avenueLane: 2.35,
  streetLane: 0.9,
  rampartLane: 0.62,
  /** Corners on the relief's way: wide enough that its inner files keep their distance. */
  corner: 4.2,
} as const

const dist = (a: PathPoint, b: PathPoint): number => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
const mix = (a: PathPoint, b: PathPoint, k: number): PathPoint => ({
  x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k,
})

/** The same line with every corner turned into a curve that starts at most `radius` before it. */
export function roundCorners(points: readonly PathPoint[], radius: number, closed: boolean, steps = 6): PathPoint[] {
  const n = points.length
  const out: PathPoint[] = []
  points.forEach((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push(p)
      return
    }
    const before = points[(i + n - 1) % n]
    const after = points[(i + 1) % n]
    const cut = Math.min(radius, dist(before, p) / 2, dist(p, after) / 2)
    if (cut < 1e-3) return
    const a = mix(p, before, cut / dist(before, p))
    const b = mix(p, after, cut / dist(p, after))
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      out.push(mix(mix(a, p, t), mix(p, b, t), t))
    }
  })
  return out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > 1e-4)
}

export function makePath(points: readonly PathPoint[], closed: boolean): PatrolPath {
  const at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + dist(points[i - 1], points[i]))
  const last = at[at.length - 1]
  return { points, at, closed, length: closed ? last + dist(points[points.length - 1], points[0]) : last }
}

export function reversed(path: PatrolPath): PatrolPath {
  return makePath([...path.points].reverse(), path.closed)
}

const wrap = (s: number, length: number): number => ((s % length) + length) % length

/** Where `s` metres along is, `aside` metres to the right of it. Before the start or past the end of an open path it runs on straight. */
export function samplePath(path: PatrolPath, s: number, aside = 0): PathSpot {
  const { points, at, length, closed } = path
  const d = closed ? wrap(s, length) : s
  let lo = 0
  let hi = points.length - (closed ? 1 : 2)
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1
    if (at[m] <= d) lo = m
    else hi = m - 1
  }
  const a = points[lo]
  const b = points[(lo + 1) % points.length]
  const k = (d - at[lo]) / ((lo + 1 < points.length ? at[lo + 1] : length) - at[lo])
  const flat = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const fx = (b.x - a.x) / flat
  const fz = (b.z - a.z) / flat
  const p = mix(a, b, k)
  return { x: p.x - fz * aside, y: p.y, z: p.z + fx * aside, yaw: Math.atan2(fx, fz) }
}

/** A line moved `aside` to the right of the way it runs. */
function moved(line: readonly PathPoint[], aside: number): PathPoint[] {
  const right = (a: PathPoint, b: PathPoint): [number, number] => {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    return [-(b.z - a.z) / l, (b.x - a.x) / l]
  }
  return line.map((p, i) => {
    const m = right(line[Math.max(0, i - 1)], line[Math.max(1, i)])
    const n = right(line[Math.min(line.length - 2, i)], line[Math.min(line.length - 1, i + 1)])
    const k = aside / Math.max(0.3, 1 + m[0] * n[0] + m[1] * n[1])
    return { x: p.x + (m[0] + n[0]) * k, y: p.y, z: p.z + (m[1] + n[1]) * k }
  })
}

/** Up one side of a line and back down the other, round both ends. */
export function laneLoop(line: readonly PathPoint[], lane: number): PatrolPath {
  return makePath(roundCorners([...moved(line, lane), ...moved([...line].reverse(), lane)], lane, true), true)
}

function inZone(z: CrossingZone, x: number, at: number): boolean {
  const dx = z.to.x - z.from.x
  const dz = z.to.z - z.from.z
  const l = dx * dx + dz * dz
  const t = l === 0 ? 0 : Math.min(1, Math.max(0, ((x - z.from.x) * dx + (at - z.from.z) * dz) / l))
  return Math.hypot(x - z.from.x - dx * t, at - z.from.z - dz * t) <= z.radius
}

/** Every stretch of a path that lies in a crossing, in order of where it starts. */
export function zoneSpans(path: PatrolPath, zones: readonly CrossingZone[]): ZoneSpan[] {
  const step = 0.25
  const n = Math.ceil(path.length / step)
  const spans: ZoneSpan[] = []
  for (const z of zones) {
    const inside = (i: number): boolean => {
      const p = samplePath(path, (i / n) * path.length)
      return inZone(z, p.x, p.z)
    }
    let first = 0
    if (path.closed) while (first < n && inside(first)) first++
    if (first === n) continue
    let start = -1
    for (let i = first; i <= first + n; i++) {
      const now = i < first + n || !path.closed ? inside(i) : false
      if (now && start < 0) start = i
      if (start >= 0 && (!now || i === first + n)) {
        const s = (start / n) * path.length
        const long = ((i - start) / n) * path.length
        const from = path.closed ? wrap(s, path.length) : s
        spans.push({ zone: z.id, start: from, end: from + long })
        start = -1
      }
    }
  }
  return spans.sort((a, b) => a.start - b.start)
}

export interface SiteOptions {
  /** Height of the floor soldiers stand on along the walls; the layout's own wall height without it. */
  wallWalk?: number
  /** Height of the ground. */
  ground?: (x: number, z: number) => number
}

/** The beats, the gate and the relief's way of a base layout. */
export function patrolSiteFromLayout(layout: BaseLayout, o: SiteOptions = {}): PatrolSite {
  const { inner, thickness, height, gateOpening } = layout.walls
  const ground = o.ground ?? (() => 0)
  const top = o.wallWalk ?? height
  const g = (x: number, z: number): PathPoint => ({ x, y: ground(x, z), z })
  const w = (x: number, z: number): PathPoint => ({ x, y: top, z })
  const mid = thickness / 2
  const [x0, x1, z0, z1] = [inner.minX - mid, inner.maxX + mid, inner.minZ - mid, inner.maxZ + mid]
  // Clear of the gatehouse at both ends.
  const edge = 1.6

  const market = zoneOf(layout, 'marketplace').centre
  const forge = zoneOf(layout, 'workshop').centre
  const yard = zoneOf(layout, 'training-ground').centre
  const ring = zoneOf(layout, 'arena').centre
  const side = Math.sign(yard.x)

  const line = (id: string, from: { x: number; z: number }, to: { x: number; z: number }, radius: number): CrossingZone => ({ id, from, to, radius })
  return {
    beats: [
      {
        id: 'ramparts', kind: 'rampart', lane: PATHS.rampartLane,
        line: [w(gateOpening.maxX + edge, z1), w(x1, z1), w(x1, z0), w(x0, z0), w(x0, z1), w(gateOpening.minX - edge, z1)],
      },
      { id: 'avenue', kind: 'avenue', lane: PATHS.avenueLane, line: [g(0, -20), g(0, 26)] },
      { id: 'market-row', kind: 'market', lane: PATHS.streetLane, line: [g(Math.sign(market.x) * 25.4, market.z), g(0, market.z), g(Math.sign(forge.x) * 17, forge.z)] },
      { id: 'yard-row', kind: 'yard', lane: PATHS.streetLane, line: [g(side * 22, yard.z), g(0, yard.z), g(Math.sign(ring.x) * 15, ring.z)] },
    ],
    crossings: [
      line('market-cross', { x: 0, z: market.z }, { x: 0, z: market.z }, 4.2),
      line('yard-cross', { x: 0, z: yard.z }, { x: 0, z: yard.z }, 4.2),
      line('muster', { x: side * 7, z: yard.z }, { x: side * 30, z: yard.z }, 2.6),
      line('gate-yard', { x: 0, z: 26.5 }, { x: 0, z: 40 }, 3.4),
    ],
    gate: { ...g(0, inner.maxZ), yaw: 0 },
    gateHalf: LAYOUT.gateHalf,
    relief: [g(side * 27.5, yard.z), g(0, yard.z), g(0, inner.maxZ)],
    free: (x, z) =>
      isWalkable(layout, x, z) &&
      layout.npcs.every((p) => Math.hypot(p.x - x, p.z - z) >= NPC_ROOM) &&
      layout.interactions.every((p) => Math.hypot(p.x - x, p.z - z) >= NPC_ROOM),
  }
}
