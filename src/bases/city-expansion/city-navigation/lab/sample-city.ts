// A stand-in for the grown city, for the tests and the lab only: the same rings, gates and kinds of building as the
// growth engine's plan, much simplified. The game hands in its real plan instead.
import { makeRng, type FactionId } from '../../../core/index.ts'
import { distanceToSegment, polygonsOverlap, rectPolygon, type Point, type Polygon, type Rect } from '../../../layout/index.ts'
import { cityMapFromBlueprint, linePolygon, turnedRect, type BlueprintLike, type CityMap } from '../map.ts'

const HALF = [38, 58, 86, 140, 196] as const
const CUT = [0, 0, 0, 38, 56] as const
const NAMES = ['Starter Outpost', 'Fortified Town', 'Walled Keep', 'Stronghold City', 'Giant Capital City'] as const
const LANES = [48, 72, 113, 168] as const
const GATE = 4.5

const rect = (x: number, z: number, w: number, d: number): Rect => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 })

export function sampleBlueprint(level: number, faction: FactionId, seed: number): { bp: BlueprintLike; solids: { area: Polygon }[] } {
  const rnd = makeRng(seed + 17)
  const flip = rnd() < 0.5 ? -1 : 1
  const half = HALF[level - 1]
  const wallsAt = level < 3 ? [level - 1] : level === 3 ? [0, 2] : [0, 2, level - 1]
  const line = (k: number): { half: number; chamfer: number } => ({ half: HALF[k], chamfer: CUT[k] })
  const gates: (BlueprintLike['gates'][number])[] = []
  const walls = wallsAt.map((k) => {
    const id = `wall-${k + 1}`
    const pts = linePolygon(line(k))
    const runs = pts.flatMap((a, i): { start: Point; end: Point }[] => {
      const b = pts[(i + 1) % pts.length]
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const straight = Math.abs(a.x - b.x) < 0.1 || Math.abs(a.z - b.z) < 0.1
      if (!straight || (level < 3 && mid.z <= 0) || (k === 0 && mid.z < -1)) return [{ start: a, end: b }]
      if (level < 3 && Math.abs(mid.x) > 1) return [{ start: a, end: b }]
      const u = { x: ((b.x - a.x) / len) * GATE, z: ((b.z - a.z) / len) * GATE }
      const side = mid.z > 1 ? 'front' : mid.z < -1 ? 'back' : mid.x < 0 ? 'left' : 'right'
      gates.push({ id: `${id}-${side}`, ring: id, side, ...mid, yaw: Math.atan2(mid.x, mid.z), depth: 6 })
      return [{ start: a, end: { x: mid.x - u.x, z: mid.z - u.z } }, { start: { x: mid.x + u.x, z: mid.z + u.z }, end: b }]
    })
    return { id, thickness: 2.4, runs }
  })

  const structures = [
    { id: 'hall', kind: 'hall', name: 'Citadel Keep', x: 0, z: -25, yaw: 0, width: 24, depth: 16 },
    { id: 'blacksmith', kind: 'smithy', name: 'Blacksmith', x: 20 * flip, z: 17, yaw: (-flip * Math.PI) / 2, width: 13, depth: 11 },
    { id: 'storehouse', kind: 'storehouse', name: 'Storehouse', x: -25 * flip, z: -15, yaw: (flip * Math.PI) / 2, width: 12, depth: 9 },
    ...(level >= 2 ? [{ id: 'arena', kind: 'arena', name: 'Arena', x: -flip * 33, z: 71, yaw: (flip * Math.PI) / 2, width: 20, depth: 22 }].slice(level === 2 ? 1 : 0) : []),
    ...(level >= 4 ? [{ id: 'war-hall', kind: 'war-hall', name: 'War Room Hall', x: 34 * flip, z: 98, yaw: Math.PI, width: 34, depth: 16 }] : []),
    ...(level >= 5 ? [{ id: 'landmark', kind: 'landmark', name: 'Standing Spire', x: 0, z: -154, yaw: 0, width: 22, depth: 22 }] : []),
  ]
  const courts = [
    { id: 'marketplace', kind: 'market', name: 'Marketplace', area: rect(-21 * flip, 20, 25, 23) },
    { id: 'training-ground', kind: 'training', name: 'Training Ground', area: rect(25 * flip, -19, 18, 23) },
    ...(level >= 3 ? [{ id: 'grand-plaza', kind: 'plaza', name: 'Grand Plaza', area: rect(0, 71, 38, 16) }] : []),
  ]
  const roads: { area?: Rect; line?: { half: number; chamfer: number }; width: number }[] = [
    { area: { minX: -5, maxX: 5, minZ: -14, maxZ: half }, width: 10 },
    { area: { minX: -half, maxX: half, minZ: -5, maxZ: 5 }, width: 10 },
    ...(level >= 2 ? [{ area: { minX: -5, maxX: 5, minZ: -half, maxZ: -40 }, width: 10 }] : []),
    ...LANES.filter((l) => l < half - 6).map((l) => ({ line: { half: l, chamfer: l > 100 ? l * 0.27 : 0 }, width: 6 })),
  ]

  // Rows of houses on both sides of every lane, wherever nothing else stands.
  const taken: Polygon[] = [...structures.map(turnedRect), ...courts.map((c) => rectPolygon(c.area)), ...roads.flatMap((r) => (r.area ? [rectPolygon(r.area)] : []))]
  const plots: BlueprintLike['plots'][number][] = []
  const lanes = roads.flatMap((r) => (r.line ? [linePolygon(r.line)] : []))
  const wallRuns = walls.flatMap((w) => w.runs)
  for (const lane of lanes) {
    lane.forEach((a, i) => {
      const b = lane[(i + 1) % lane.length]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const ux = (b.x - a.x) / len
      const uz = (b.z - a.z) / len
      for (const side of [-1, 1]) {
        for (let s = 9; s < len - 8; s += 9 + rnd() * 2.5) {
          const depth = 7 + rnd() * 2
          const off = side * (4 + depth / 2)
          const p = {
            id: `plot-${plots.length}`, kind: 'home', x: a.x + ux * s + uz * off, z: a.z + uz * s - ux * off,
            yaw: Math.atan2(-uz * side, ux * side), width: 6.4 + rnd() * 1.4, depth,
          }
          const wide = turnedRect({ ...p, width: p.width + 1.5, depth: p.depth + 1 })
          if (taken.some((t) => polygonsOverlap(t, wide))) continue
          if (wide.some((c) => wallRuns.some((w) => distanceToSegment(w.start, w.end, c.x, c.z) < 3.4) || Math.max(Math.abs(c.x), Math.abs(c.z)) > half - 5)) continue
          if (lanes.some((l) => l.some((q, k) => wide.some((c) => distanceToSegment(q, l[(k + 1) % l.length], c.x, c.z) < 3)))) continue
          taken.push(wide)
          plots.push(p)
        }
      }
    })
  }
  const solids = [
    ...structures.map((s) => ({ area: turnedRect(s) as Polygon })),
    ...plots.map((p) => ({ area: turnedRect(p) as Polygon })),
    ...wallRuns.map((r) => {
      const len = Math.hypot(r.end.x - r.start.x, r.end.z - r.start.z)
      return { area: turnedRect({ x: (r.start.x + r.end.x) / 2, z: (r.start.z + r.end.z) / 2, yaw: Math.atan2(r.end.x - r.start.x, r.end.z - r.start.z), width: 2.4, depth: len }) }
    }),
  ]
  return {
    bp: {
      tier: level, name: NAMES[level - 1], faction, seed, halfExtent: half, outline: line(level - 1), spawn: { x: 0, z: 8, yaw: 0 },
      walls, gates, plots, structures, courts, roads, canals: [],
    },
    solids,
  }
}

export function sampleCity(level: number, faction: FactionId, seed: number): CityMap {
  const { bp, solids } = sampleBlueprint(level, faction, seed)
  return cityMapFromBlueprint(bp, solids)
}
