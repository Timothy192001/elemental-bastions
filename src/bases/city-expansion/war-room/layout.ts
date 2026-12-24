// Where everything stands in the War Room's court (pure), in metres from its middle: the way in is on +z, the Trophy
// Hall closes the back. `placed` turns it into the city's own coordinates.
import { FACTION_IDS, FACTION_NAMES, makeRng, type FactionId } from '../../core/index.ts'
import type { InteractionPoint, PolyCollider } from '../../walker/index.ts'
import { LEAGUES } from '../../matchmaking/rating/index.ts'

export const COURT = {
  halfX: 9.6,
  front: 8.6,
  back: -8.6,
  /** Half the way in. */
  gateHalf: 2.6,
  /** The hall's columns stand on this line; its back wall's face is at `wallZ`. */
  columnZ: -4.7,
  wallZ: -8,
  columnH: 4.1,
  /** Half the War Table's side, and its height. */
  table: 1.85,
  tableH: 0.92,
  lowWall: 1.05,
} as const

export interface Placement { x: number; z: number; yaw: number }
export const HERE: Readonly<Placement> = { x: 0, z: 0, yaw: 0 }

export interface Showcase extends Placement { faction: FactionId }

export interface WarRoomLayout {
  faction: FactionId
  seed: number
  columns: readonly { x: number; z: number }[]
  /** One a league, lowest first. */
  pedestals: readonly { x: number; z: number; h: number }[]
  showcases: readonly Showcase[]
  braziers: readonly { x: number; z: number }[]
  /** The map chest and the arms rack swap sides from city to city. */
  furniture: readonly (Placement & { kind: 'maps' | 'arms' | 'bench' })[]
  /** Which of the variants this city's masons chose. */
  variant: { legs: 0 | 1; banner: 0 | 1 | 2; ring: 0 | 1 | 2 }
  entrance: Placement
}

export function placed(at: Placement, x: number, z: number): { x: number; z: number } {
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw)
  return { x: at.x + x * c + z * s, z: at.z - x * s + z * c }
}

export function warRoomLayout(faction: FactionId, seed: number): WarRoomLayout {
  const rng = makeRng((Math.imul((seed >>> 0) + 1, 0x9e3779b1) ^ Math.imul(FACTION_IDS.indexOf(faction) + 11, 0xc2b2ae35)) >>> 0)
  const pick = (n: number): number => Math.floor(rng() * n)
  // its own crest stands by the hall on one side; the rivals take the other places in any order
  const others = FACTION_IDS.filter((f) => f !== faction)
  for (let i = others.length - 1; i > 0; i--) {
    const j = pick(i + 1)
    ;[others[i], others[j]] = [others[j], others[i]]
  }
  const side = rng() < 0.5 ? -1 : 1
  const spots = [[side, -1.7], [-side, -1.7], [side, 3.6], [-side, 3.6]] as const
  const showcases = [faction, ...others].map((f, i): Showcase => ({ faction: f, x: spots[i][0] * 8.1, z: spots[i][1], yaw: -spots[i][0] * Math.PI / 2 }))
  const chest = rng() < 0.5 ? -1 : 1
  const by = (kind: 'maps' | 'arms' | 'bench', s: number, z: number): Placement & { kind: typeof kind } => ({ kind, x: s * 8.65, z: z + (rng() - 0.5) * 0.24, yaw: -s * Math.PI / 2 })
  return {
    faction, seed: seed >>> 0,
    columns: [-8.7, -5.3, -1.9, 1.9, 5.3, 8.7].map((x) => ({ x, z: COURT.columnZ })),
    pedestals: LEAGUES.map((_, i) => ({ x: (i - (LEAGUES.length - 1) / 2) * 2.35, z: -7.1, h: 0.86 + i * 0.05 })),
    showcases,
    braziers: [[-4.9, -2.7], [4.9, -2.7], [-4.9, 6.2], [4.9, 6.2]].map(([x, z]) => ({ x, z })),
    furniture: [by('maps', chest, 0.95), by('arms', -chest, 0.95), by('bench', 1, 6.5), by('bench', -1, 6.5)],
    variant: { legs: pick(2) as 0 | 1, banner: pick(3) as 0 | 1 | 2, ring: pick(3) as 0 | 1 | 2 },
    entrance: { x: 0, z: COURT.front - 0.9, yaw: Math.PI },
  }
}

type Corner = readonly [number, number]
const box = (x: number, z: number, hx: number, hz: number): Corner[] => [[x - hx, z - hz], [x + hx, z - hz], [x + hx, z + hz], [x - hx, z + hz]]
const round = (x: number, z: number, r: number): Corner[] =>
  Array.from({ length: 8 }, (_, i) => [x + r * Math.cos((i / 4) * Math.PI), z + r * Math.sin((i / 4) * Math.PI)] as const)

/** Half extents of the furniture, along its wall and out from it. */
export const FURNITURE = { maps: [0.95, 0.36], arms: [1.05, 0.34], bench: [0.85, 0.26] } as const

/** What cannot be walked through, in the city's coordinates: hand it to `BaseWalker`. */
export function warRoomColliders(l: WarRoomLayout, at: Placement = HERE): PolyCollider[] {
  const C = COURT
  const world = (points: readonly Corner[], height: number): PolyCollider => ({
    kind: 'poly', height, points: points.map(([x, z]) => { const p = placed(at, x, z); return [p.x, p.z] as const }),
  })
  const wing = (C.halfX - C.gateHalf) / 2
  return [
    world(box(0, 0, C.table, C.table), 1.2),
    ...l.columns.map((c) => world(round(c.x, c.z, 0.42), C.columnH)),
    ...l.pedestals.map((p) => world(box(p.x, p.z, 0.42, 0.42), 2)),
    ...l.showcases.map((s) => world(box(s.x, s.z, 0.72, 1.0), 3.4)),
    ...l.braziers.map((b) => world(round(b.x, b.z, 0.42), 1.2)),
    ...l.furniture.map((f) => { const [along, out] = FURNITURE[f.kind]; return world(box(f.x, f.z, out, along), 1.2) }),
    world(box(0, C.wallZ - 0.3, C.halfX, 0.3), 6),
    ...[-1, 1].flatMap((s) => [
      world(box(s * (C.halfX - 0.2), 0, 0.2, C.front), C.lowWall),
      world(box(s * (C.gateHalf + wing), C.front - 0.2, wing, 0.2), C.lowWall),
      world(box(s * (C.gateHalf + 0.3), C.front - 0.3, 0.42, 0.42), 3),
    ]),
  ]
}

export type WarRoomSpot = { tab: 'overview' | 'trophies' } | { tab: 'factions'; faction: FactionId }

export const WAR_TABLE_ZONE = 'war-table'
export const TROPHY_ZONE = 'war-trophies'
const SHOW = 'war-faction-'

/** What a zone id of `warRoomPoints` opens; null for anybody else's. */
export function spotOfZone(zoneId: string): WarRoomSpot | null {
  if (zoneId === WAR_TABLE_ZONE) return { tab: 'overview' }
  if (zoneId === TROPHY_ZONE) return { tab: 'trophies' }
  const faction = FACTION_IDS.find((f) => SHOW + f === zoneId)
  return faction ? { tab: 'factions', faction } : null
}

/** The walker's prompts: the War Table from every side of it, the trophies, and each faction's showcase. */
export function warRoomPoints(l: WarRoomLayout, at: Placement = HERE): InteractionPoint[] {
  return [
    { zoneId: WAR_TABLE_ZONE, label: 'Study the War Table', ...placed(at, 0, 0), range: 3.3 },
    { zoneId: TROPHY_ZONE, label: 'View Trophies', ...placed(at, 0, -6), range: 1.6 },
    ...l.showcases.map((s) => ({ zoneId: SHOW + s.faction, label: `Study ${FACTION_NAMES[s.faction]}`, ...placed(at, s.x - Math.sign(s.x) * 1.5, s.z), range: 1.5 })),
  ]
}
