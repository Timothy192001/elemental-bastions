// The city as the War Table models it: plain pieces and roads, in the city's own metres. Pure. Any layout can be shown
// by turning it into a `TacticalCity`; the starter base has its translation here.
import { FACTION_IDS, clamp, makeRng, type FactionId } from '../../core/index.ts'
import { boundsOf, distanceToPolygon, distanceToSegment, inPolygon, type BaseLayout, type Point, type Polygon } from '../../layout/index.ts'

export type TacticalKind = 'keep' | 'tower' | 'gate' | 'wall' | 'house' | 'stall' | 'post' | 'ring' | 'turret'

/** One piece on the table, by its middle; `yaw` turns its width off the x axis, as in the game (0 looks along +z). */
export interface TacticalPiece {
  id: string
  kind: TacticalKind
  x: number
  z: number
  w: number
  d: number
  h: number
  yaw: number
}

export interface TacticalRoad { from: Point; to: Point; width: number }

export interface TacticalCity {
  /** Half the width of the land shown, from the city's middle. */
  half: number
  pieces: readonly TacticalPiece[]
  roads: readonly TacticalRoad[]
  /** Paved or beaten ground. */
  yards: readonly Polygon[]
  /** The ground inside the walls; hills only rise outside it. */
  inside: Polygon
  /** Where the army is drawn up, and which way it looks. */
  muster: Point & { yaw: number }
}

/** A four-sided outline as a piece: its first side is the width. */
function pieceOf(id: string, kind: TacticalKind, area: Polygon, h: number): TacticalPiece {
  const [a, b, c] = area
  const n = area.length
  return {
    id, kind, h,
    x: area.reduce((s, p) => s + p.x, 0) / n, z: area.reduce((s, p) => s + p.z, 0) / n,
    w: Math.hypot(b.x - a.x, b.z - a.z), d: Math.hypot(c.x - b.x, c.z - b.z),
    yaw: Math.atan2(-(b.z - a.z), b.x - a.x),
  }
}

const KIND_OF: readonly (readonly [prefix: string, kind: TacticalKind])[] = [
  ['keep', 'keep'], ['smithy', 'house'], ['stall', 'stall'], ['gate-tower', 'tower'], ['dummy', 'post'], ['anvil', 'post'],
]

/** The base as it is laid out. `turrets` stand along the walls, as many as the base has built. */
export function cityFromLayout(l: BaseLayout, turrets = 0): TacticalCity {
  const { inner, outer, gateOpening: g, height } = l.walls
  const pieces: TacticalPiece[] = l.walls.segments.map((s) => pieceOf(s.id, 'wall', s.area, height))
  for (const s of l.solids) {
    const kind = KIND_OF.find(([p]) => s.id.startsWith(p))?.[1]
    if (kind) pieces.push(pieceOf(s.id, kind, s.area, s.height))
  }
  pieces.push({ id: 'gate', kind: 'gate', x: (g.minX + g.maxX) / 2, z: (g.minZ + g.maxZ) / 2, w: g.maxX - g.minX, d: g.maxZ - g.minZ, h: height + 1.5, yaw: 0 })
  const arena = l.zones.find((z) => z.id === 'arena')
  if (arena) {
    const b = arena.bounds
    pieces.push({ id: 'arena', kind: 'ring', x: arena.centre.x, z: arena.centre.z, w: b.maxX - b.minX - 2, d: b.maxZ - b.minZ - 2, h: 1.6, yaw: 0 })
  }
  // round the wall from the gate, evenly, clear of the opening
  const mid = { minX: (inner.minX + outer.minX) / 2, maxX: (inner.maxX + outer.maxX) / 2, minZ: (inner.minZ + outer.minZ) / 2, maxZ: (inner.maxZ + outer.maxZ) / 2 }
  const w = mid.maxX - mid.minX, d = mid.maxZ - mid.minZ, round = 2 * (w + d)
  const clear = 9
  const n = clamp(Math.floor(turrets) || 0, 0, 24)
  for (let i = 0; i < n; i++) {
    let s = clear + ((i + 0.5) / n) * (round - 2 * clear)
    // from the gate's middle (front side) towards +x, up that side, along the back and down again
    let x: number, z: number
    if (s < w / 2) { x = s; z = mid.maxZ } else if ((s -= w / 2) < d) { x = mid.maxX; z = mid.maxZ - s } else if ((s -= d) < w) { x = mid.maxX - s; z = mid.minZ } else if ((s -= w) < d) { x = mid.minX; z = mid.minZ + s } else { x = mid.minX + s - d; z = mid.maxZ }
    pieces.push({ id: `turret-${i + 1}`, kind: 'turret', x, z, w: 2.6, d: 2.6, h: height + 3.2, yaw: 0 })
  }
  return {
    half: Math.max(outer.maxX, -outer.minX, outer.maxZ, -outer.minZ) * 1.3,
    pieces,
    roads: l.paths.map((p) => ({ from: p.start, to: p.end, width: p.width })),
    yards: l.zones.map((z) => z.area),
    inside: [{ x: outer.minX, z: outer.minZ }, { x: outer.maxX, z: outer.minZ }, { x: outer.maxX, z: outer.maxZ }, { x: outer.minX, z: outer.maxZ }],
    muster: { x: l.spawn.x, z: l.spawn.z, yaw: 0 },
  }
}

/** The land's height on the table (m of the city): flat in and by the walls, hills towards the edge, but for the road in. */
export function landHeight(c: TacticalCity, faction: FactionId, seed: number, x: number, z: number): number {
  const off = distanceToPolygon(c.inside, x, z)
  if (off <= 0) return 0
  const r = makeRng(seed * 13 + FACTION_IDS.indexOf(faction))
  const p = [r() * 6, r() * 6, r() * 6]
  const rise = 0.5 + 0.28 * Math.sin(x * 0.12 + p[0]) + 0.28 * Math.sin(z * 0.15 + p[1]) + 0.2 * Math.sin((x - z) * 0.27 + p[2])
  const b = boundsOf(c.inside)
  const road = z > b.maxZ - 1 ? clamp((Math.abs(x) - 4) / 7, 0, 1) : 1
  // (low again at the very edge, where the table's rim holds it)
  const edge = clamp((c.half - Math.max(Math.abs(x), Math.abs(z))) / 7, 0, 1)
  return Math.max(0, rise) * 7.5 * clamp(off / 8, 0, 1) * road * edge
}

/** How the ground is painted at a point: how much road, how much yard (0-1). */
export function groundAt(c: TacticalCity, x: number, z: number): { road: number; yard: number } {
  let road = 0
  for (const r of c.roads) road = Math.max(road, clamp(r.width / 2 - distanceToSegment(r.from, r.to, x, z) + 0.5, 0, 1))
  const b = boundsOf(c.inside)
  if (z > b.maxZ - 5) road = Math.max(road, clamp(3 - Math.abs(x) + 0.5, 0, 1))
  let yard = 0
  for (const y of c.yards) if (inPolygon(y, x, z)) { yard = 1; break }
  return { road, yard }
}
