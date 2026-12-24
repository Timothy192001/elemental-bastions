// Where a city's signposts stand and what they point to (pure).
import { makeRng } from '../../core/index.ts'
import { distanceToSegment, type Point } from '../../layout/index.ts'
import { headingAlong, routeLength, type DistanceField, type WalkGrid } from './grid.ts'
import { isKeyKind, type CityMap, type CityPlace } from './map.ts'

export const POSTS = {
  /** Most in one city, and the least room between two (m). */
  most: 16,
  apart: 13,
  /** How far from the spot it serves it may stand (m), and the free ground wanted round it. */
  from: 2.4,
  to: 9,
  room: 1.6,
  radius: 0.36,
  /** Room left beside a lane the townsfolk walk (m). */
  lane: 0.9,
  boards: 6,
  /** A place this near needs no board. */
  here: 9,
  /** Boards point to where the way leads this far on (m), as a road sign does. */
  ahead: 12,
} as const

export interface SignBoard {
  place: CityPlace
  /** The way it points. */
  yaw: number
  /** Metres to walk. */
  distance: number
}

export interface Signpost extends Point {
  id: string
  /** The post's own turn, and its lean and size: no two are quite alike. */
  yaw: number
  lean: number
  scale: number
  boards: SignBoard[]
}

/** Every spot that should have a post by it, the important ones first. */
function served(map: CityMap): Point[] {
  const key = map.places.filter((p) => isKeyKind(p.kind))
  const other = map.places.filter((p) => p.kind === 'landmark')
  return [map.spawn, ...key.map((p) => p.stand), ...other.map((p) => p.stand)]
}

function hasRoom(grid: WalkGrid, x: number, z: number): boolean {
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4
    if (!grid.canReach(x + Math.cos(a) * POSTS.room, z + Math.sin(a) * POSTS.room)) return false
  }
  return grid.canReach(x, z)
}

/** Post spots: beside the way, never in it if there is room elsewhere, and never where they would close a lane. */
export function placeSignposts(map: CityMap, grid: WalkGrid): Signpost[] {
  const rnd = makeRng(map.seed * 7 + 911)
  const out: Signpost[] = []
  const middle = map.roads.flatMap((r) => (r.area ? [centreLine(r.area)] : []))
  for (const want of served(map)) {
    if (out.length >= POSTS.most) break
    const at = grid.nearest(want.x, want.z)
    if (!at || out.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < POSTS.apart)) continue
    let best: Point | null = null
    let bestScore = Infinity
    const turn = rnd() * Math.PI * 2
    for (let r = POSTS.from; r <= POSTS.to; r += 1.1) {
      for (let k = 0; k < 16; k++) {
        const a = turn + (k * Math.PI) / 8
        const x = at.x + Math.sin(a) * r
        const z = at.z + Math.cos(a) * r
        if (map.lanes?.some(([a, b]) => distanceToSegment(a, b, x, z) < POSTS.lane)) continue
        if (!hasRoom(grid, x, z) || !grid.sees(at, { x, z })) continue
        // Never in the very middle of a road, and off it where that is near.
        const inWay = middle.reduce((n, m) => Math.max(n, m.half - Math.abs(m.across(x, z))), 0)
        const score = r + (grid.onStreet(x, z) ? 1.5 : 0) + inWay * 2.5
        if (score < bestScore) {
          best = { x, z }
          bestScore = score
        }
      }
    }
    if (!best) continue
    out.push({ id: `signpost-${out.length + 1}`, ...best, yaw: (rnd() - 0.5) * 0.7, lean: (rnd() - 0.5) * 0.035, scale: 0.97 + rnd() * 0.08, boards: [] })
  }
  return out
}

/** How far across a straight road a point is; huge past its ends. */
function centreLine(area: readonly Point[]): { half: number; across: (x: number, z: number) => number } {
  const [a, b, c] = area
  const ab = Math.hypot(b.x - a.x, b.z - a.z)
  const bc = Math.hypot(c.x - b.x, c.z - b.z)
  const [long, half, ux, uz] = ab > bc ? [ab, bc / 2, (b.x - a.x) / ab, (b.z - a.z) / ab] : [bc, ab / 2, (c.x - b.x) / bc, (c.z - b.z) / bc]
  const mx = (a.x + c.x) / 2
  const mz = (a.z + c.z) / 2
  return {
    half,
    across: (x, z) => (Math.abs((x - mx) * ux + (z - mz) * uz) > long / 2 ? 1e6 : (x - mx) * uz - (z - mz) * ux),
  }
}

/** Fills in the boards: the key places by how far they are, then the nearest others while there is room. */
export function writeBoards(posts: readonly Signpost[], map: CityMap, grid: WalkGrid, fieldOf: (p: CityPlace) => DistanceField): void {
  for (const post of posts) {
    const all: SignBoard[] = []
    for (const place of map.places) {
      if (place.kind === 'building') continue
      const route = grid.route(fieldOf(place), post, place.stand)
      const distance = routeLength(route)
      if (route.length < 2 || distance < POSTS.here) continue
      all.push({ place, distance, yaw: headingAlong(route, POSTS.ahead) })
    }
    const rank = (b: SignBoard): number => (isKeyKind(b.place.kind) ? 0 : 1e6) + b.distance
    // One board a key kind: the nearest Marketplace, not every one.
    const seen = new Set<string>()
    post.boards = all
      .sort((a, b) => rank(a) - rank(b))
      .filter((b) => {
        const key = isKeyKind(b.place.kind) ? b.place.kind : b.place.id
        return !seen.has(key) && seen.add(key)
      })
      .slice(0, POSTS.boards)
      .sort((a, b) => a.distance - b.distance)
  }
}
