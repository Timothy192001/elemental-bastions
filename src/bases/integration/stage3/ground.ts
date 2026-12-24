// Where a siege is fought: one frame for the siege field, the base and the game's world. Pure.
//
// World: the base's middle at the origin, its War Gate looking at -z, the attackers coming from there. The siege field
// is moved along z until its wall's face is the base's; the base's own layout is turned half round.
import type { MapDef } from '../../../game/map-defs.ts'
import type { ElementId } from '../../../game/elements.ts'
import { FACTION_IDS, toElement, type FactionId } from '../../core/index.ts'
import { LAYOUT, starterBaseLayout, type BaseLayout, type Polygon } from '../../layout/index.ts'
import { siegeField, type LaneId, type SiegeField } from '../../siege/field/index.ts'
import { makeSiegeWalls, type SiegeWalls, type WallOptions, type WallPart } from '../../siege/walls/index.ts'

export interface Spot { x: number; z: number }
export interface Circle extends Spot { r: number }

/** The wall's outer face, and the field's own along z. */
export const FACE = -(LAYOUT.halfDepth + LAYOUT.wallThickness)
const SHIFT = FACE - 50

/** The base's layout to the world and back: the same half turn both ways. */
export const turned = (v: number): number => (v === 0 ? 0 : -v)

export interface SiegeGround {
  field: SiegeField
  layout: BaseLayout
  faction: FactionId
}

const move = <P extends Spot>(p: P): P => ({ ...p, z: p.z + SHIFT })

export function siegeGround(faction: FactionId, seed: number): SiegeGround {
  const f = siegeField(seed)
  const rect = (r: SiegeField['bounds']): SiegeField['bounds'] => ({ ...r, minZ: r.minZ + SHIFT, maxZ: r.maxZ + SHIFT })
  const lanes = Object.fromEntries(Object.values(f.lanes).map((l) => [l.id, { ...l, line: l.line.map(move) }])) as unknown as Record<LaneId, SiegeField['lanes'][LaneId]>
  return {
    faction,
    layout: starterBaseLayout(faction, seed),
    field: {
      ...f, lanes,
      bounds: rect(f.bounds),
      camp: rect(f.camp),
      wall: { ...f.wall, faceZ: FACE, thickness: LAYOUT.wallThickness, height: LAYOUT.wallHeight },
      obstacles: f.obstacles.map((o) => ({ ...o, a: move(o.a), b: move(o.b) })),
      cover: f.cover.map(move),
      turrets: f.turrets.map(move),
      traps: f.traps.map(move),
      waypoints: f.waypoints.map(move),
    },
  }
}

/** The siege walls, turned into the world before anything has touched them. */
export function worldWalls(faction: FactionId, options: WallOptions): SiegeWalls {
  const walls = makeSiegeWalls(faction, options)
  for (const part of walls.parts) {
    const { minX, maxX, minZ, maxZ } = part.box
    Object.assign(part, {
      box: { minX: turned(maxX), maxX: turned(minX), minZ: turned(maxZ), maxZ: turned(minZ) },
      outX: turned(part.outX), outZ: turned(part.outZ),
    } satisfies Pick<WallPart, 'box' | 'outX' | 'outZ'>)
  }
  // (what stands is the same ring of boxes after half a turn, whatever part each belongs to)
  walls.solids = walls.solids.map((b) => ({ minX: turned(b.maxX), maxX: turned(b.minX), minZ: turned(b.maxZ), maxZ: turned(b.minZ) }))
  return walls
}

/** The road's goal on the wall: the siege field's section to the siege wall's part. */
export const PART_OF: Readonly<Record<string, string>> = { gate: 'war-gate', 'weak-left': 'front-left-1', 'weak-right': 'front-right-3' }
export const sectionOf = (part: string): string | null => Object.keys(PART_OF).find((s) => PART_OF[s] === part) ?? null

/** The wall goes on past the base's corners to the field's edge, and carries the outer turrets. */
export const WINGS = [
  { minX: LAYOUT.halfWidth + LAYOUT.wallThickness, maxX: 60, minZ: FACE, maxZ: FACE + LAYOUT.wallThickness },
  { minX: -60, maxX: -LAYOUT.halfWidth - LAYOUT.wallThickness, minZ: FACE, maxZ: FACE + LAYOUT.wallThickness },
] as const

/** A box as a row of circles, as the game's movement knows things. */
export function boxCircles(b: { minX: number; maxX: number; minZ: number; maxZ: number }, out: Circle[]): void {
  const w = b.maxX - b.minX
  const d = b.maxZ - b.minZ
  const r = Math.min(w, d) / 2
  const nx = Math.max(1, Math.ceil((w - 2 * r) / r) + 1)
  const nz = Math.max(1, Math.ceil((d - 2 * r) / r) + 1)
  // (a little more than the box: the circles meet without a notch deep enough to stand in)
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    if (i > 0 && i < nx - 1 && k > 0 && k < nz - 1 && nx > 2 && nz > 2 && (i % 2 || k % 2)) continue
    out.push({ x: b.minX + r + (nx > 1 ? (i * (w - 2 * r)) / (nx - 1) : 0), z: b.minZ + r + (nz > 1 ? (k * (d - 2 * r)) / (nz - 1) : 0), r: r * 1.08 })
  }
}

const polyBox = (p: Polygon) => ({
  minX: Math.min(...p.map((q) => q.x)), maxX: Math.max(...p.map((q) => q.x)),
  minZ: Math.min(...p.map((q) => q.z)), maxZ: Math.max(...p.map((q) => q.z)),
})

/** What the base's buildings take up in the world. */
export function buildingBoxes(layout: BaseLayout) {
  return layout.solids.map((s) => {
    const b = polyBox(s.area)
    return { id: s.id, zone: s.zone, height: s.height, minX: turned(b.maxX), maxX: turned(b.minX), minZ: turned(b.maxZ), maxZ: turned(b.minZ) }
  })
}

/** Everything that never moves: rocks, ridges, the wings, the camp's edge, the buildings. */
export function fixedCircles(g: SiegeGround): Circle[] {
  const out: Circle[] = []
  for (const o of g.field.obstacles) {
    if (o.kind === 'tower' && Math.abs(o.a.x) < WINGS[0].minX) continue // (the base's own wall stands there)
    const n = Math.ceil(Math.hypot(o.b.x - o.a.x, o.b.z - o.a.z) / Math.max(1, o.radius * 0.6))
    for (let i = 0; i <= n; i++) out.push({ x: o.a.x + ((o.b.x - o.a.x) * i) / Math.max(1, n), z: o.a.z + ((o.b.z - o.a.z) * i) / Math.max(1, n), r: o.radius })
  }
  for (const w of WINGS) boxCircles(w, out)
  for (const b of buildingBoxes(g.layout)) boxCircles(b, out)
  return out
}

/** The way from a point to the gate, as the game's yaw. */
export const TO_BASE = 0
export const FROM_BASE = Math.PI

const GRASS: Readonly<Record<FactionId, { ground: [number, number, number]; groundAlt: [number, number, number]; tint: [number, number, number]; time: 'gold' | 'noon' | 'dawn' }>> = {
  stone: { ground: [112, 116, 62], groundAlt: [138, 122, 78], tint: [1.1, 1.04, 0.9], time: 'gold' },
  tide: { ground: [92, 122, 74], groundAlt: [112, 132, 92], tint: [0.96, 1.05, 1.12], time: 'noon' },
  flame: { ground: [124, 104, 66], groundAlt: [136, 94, 64], tint: [1.08, 0.94, 0.86], time: 'gold' },
  gale: { ground: [118, 130, 78], groundAlt: [146, 140, 92], tint: [1.14, 1.1, 1.02], time: 'dawn' },
}

/** The map a siege of this faction's base is fought on. `side`: the player's element, whose spawn is moved in any case. */
export function siegeMap(faction: FactionId, side: ElementId, like: MapDef): MapDef {
  const c = GRASS[faction]
  const land = { ground: c.ground, groundAlt: c.groundAlt }
  const foe = toElement(faction)
  const rest = FACTION_IDS.map(toElement).filter((e) => e !== side && e !== foe)
  const at = 166
  const bases = { [side]: { x: 0, z: -at }, [rest[0]]: { x: 40, z: -at }, [rest[1] ?? foe]: { x: 0, z: at }, [foe === side ? rest[2] : foe]: { x: 40, z: at } } as MapDef['bases']
  const look = like.look!
  return {
    ...like,
    id: `base-siege-${faction}`,
    name: 'The Siege',
    blurb: 'Three roads to one gate.',
    short: 'Base siege',
    hidden: true,
    look: { ...look, land: { earth: land, fire: land, air: land, water: land }, time: c.time, landmarks: undefined },
    worldHalf: 190,
    fieldLimit: 176,
    bases,
    terrain: { ...like.terrain, hills: [{ amp: 0.22, wave: 60 }, { amp: 0.08, wave: 14 }], rimHeight: 12, rimInset: 2, rimWidth: 12 },
    ridges: [],
    hazards: [],
    lagoon: null,
    centrePost: 'Spawn Plaza',
    ruins: undefined,
    backdrop: undefined,
    court: { stone: 'granite', r: 54, fray: 3, gone: 0.08, tint: c.tint, tile: 4.2, dust: 0.35, moss: 0.1, paint: 0.1 },
    dressing: undefined,
    plants: { trees: 0.12 },
    ground: { dry: 0.3 },
    arena: { half: 62, gate: 14 },
    modes: ['siege'],
  }
}
