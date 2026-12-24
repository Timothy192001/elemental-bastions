// What can be built, and the ground each piece takes. Pure: no DOM, no three.js.
import type { PrefabId } from '../../city-details/modular-buildings/index.ts'
import type { PropKind } from '../../city-details/street-props/index.ts'

export type PieceGroup = 'building' | 'wall' | 'tower' | 'decoration'

export const PIECE_GROUPS: readonly { id: PieceGroup; name: string }[] = [
  { id: 'building', name: 'Buildings' },
  { id: 'wall', name: 'Walls' },
  { id: 'tower', name: 'Towers' },
  { id: 'decoration', name: 'Decorations' },
]

/** How many of a group one city may hold: what a phone still draws well. */
export const GROUP_LIMIT: Readonly<Record<PieceGroup, number>> = { building: 14, wall: 40, tower: 10, decoration: 90 }

/** Metres in the piece's own frame: its middle at the origin, its front along +z. */
export interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}

/** Which module of `city-details` draws it. */
export type PieceSource =
  | { by: 'building'; prefab: PrefabId }
  | { by: 'wall'; length: number; height: number; thickness: number }
  | { by: 'tower'; radius: number; height: number }
  | { by: 'prop'; prop: PropKind }
  | { by: 'statue' }
  | { by: 'banner' }

export interface PieceInfo {
  name: string
  group: PieceGroup
  /** Its middle snaps to multiples of this (m). */
  step: number
  box: Box
  /** A part that sticks out: kept off everything but other walls, so wall corners still close. */
  spur?: Box
  /** For pointing at it, not for walking into it (m). */
  height: number
  source: PieceSource
}

const box = (x0: number, x1: number, z0: number, z1: number): Box => ({ x0, x1, z0, z1 })
const around = (hx: number, hz = hx): Box => box(-hx, hx, -hz, hz)

const house = (name: string, prefab: PrefabId, b: Box, height: number): PieceInfo => ({ name, group: 'building', step: 1, box: b, height, source: { by: 'building', prefab } })
/** 2 m thick on a 1 m grid: ends, corners and towers meet flush. */
const wall = (name: string, length: number): PieceInfo => ({
  name, group: 'wall', step: 1, box: around(length / 2, 1), spur: box(-1, 1, 1, 2.1), height: 5.6, source: { by: 'wall', length, height: 4, thickness: 2 },
})
const tower = (name: string, radius: number, height: number): PieceInfo => ({ name, group: 'tower', step: 1, box: around(radius), height: height + 6, source: { by: 'tower', radius, height } })
const prop = (name: string, kind: PropKind, b: Box, height: number): PieceInfo => ({ name, group: 'decoration', step: 0.5, box: b, height, source: { by: 'prop', prop: kind } })

// Buildings: eaves and front steps included, any faction, any variant (held to the drawn ones by the test).
export const PIECES = {
  'merchant-house': house('Merchant house', 'merchant-house', box(-5.6, 5.6, -5.8, 6.6), 13),
  'tavern-hall': house('Tavern', 'tavern-hall', box(-6.7, 6.7, -5.4, 8.7), 14),
  'barracks-lodge': house('Barracks lodge', 'barracks-lodge', box(-9.2, 9.2, -5.2, 5.9), 11),
  'craftsman-guildhall': house('Guildhall', 'craftsman-guildhall', box(-7.9, 7.9, -5.6, 8.9), 12),
  'courtyard-shrine': house('Courtyard shrine', 'courtyard-shrine', box(-7.1, 7.1, -7.1, 8.2), 14),
  'watch-gate-annex': house('Watch hall', 'watch-gate-annex', box(-10.3, 10.3, -4.1, 5.3), 18),
  'wall-short': wall('Short wall', 4),
  'wall-long': wall('Long wall', 8),
  watchtower: tower('Watchtower', 2, 6),
  'great-tower': tower('Great tower', 3, 10),
  'guardian-statue': { name: 'Guardian', group: 'decoration', step: 0.5, box: around(1.2), height: 4.8, source: { by: 'statue' } },
  'war-banner': { name: 'War banner', group: 'decoration', step: 0.5, box: around(0.4), height: 5.5, source: { by: 'banner' } },
  'street-lantern': prop('Lantern', 'street-lantern', around(0.35), 3.1),
  bench: prop('Bench', 'bench', around(0.9, 0.4), 0.8),
  well: prop('Well', 'well', around(1.25, 1.1), 2.6),
  'market-stall': prop('Market stall', 'market-stall', around(1.4, 1), 2.6),
  signpost: prop('Signpost', 'signpost', around(0.3), 2.7),
  barrel: prop('Barrel', 'barrel', around(0.4), 1),
  crates: prop('Crates', 'crates', box(-0.4, 1.05, -0.45, 0.45), 1.2),
  pottery: prop('Pottery', 'pottery', around(0.65, 0.5), 0.9),
  produce: prop('Produce', 'produce', around(0.7, 0.5), 0.8),
  'weapon-rack': prop('Weapon rack', 'weapon-rack', box(-1, 1, -0.45, 0.6), 1.7),
  'armor-rack': prop('Armour stand', 'armor-rack', around(0.45, 0.3), 1.9),
} as const satisfies Record<string, PieceInfo>

export type PieceKind = keyof typeof PIECES
export const PIECE_KINDS = Object.keys(PIECES) as readonly PieceKind[]

export const isPieceKind = (v: unknown): v is PieceKind => typeof v === 'string' && Object.hasOwn(PIECES, v)
export const pieceInfo = (kind: PieceKind): PieceInfo => PIECES[kind]
