// What a base is built of: the size, reach and worth of each piece. Pure data: no DOM, no Three.
//
// The kinds, sizes and limits are the ones of the base builder (`city-expansion/base-builder`, OV-6), which is not on
// `main` yet. Keep the two in step until this file can be replaced by an import from there.
import type { FactionId } from '../../core/index.ts'

export type PieceKind =
  | 'keep' | 'house' | 'hall' | 'workshop' | 'storehouse'
  | 'wall' | 'gatehouse' | 'watchtower'
  | 'stall' | 'training-yard'
  | 'fountain' | 'monument' | 'garden' | 'lantern'

export type PieceGroup = 'building' | 'defence' | 'market' | 'training' | 'landmark' | 'greenery'

export interface PieceDef {
  name: string
  group: PieceGroup
  /** Cells across and deep, before turning. The front looks along +z. */
  w: number
  d: number
  /** Metres, about. */
  height: number
  /** The most one base may hold. */
  limit: number
  /** What it adds to the defence at level 1, in points. */
  defence: number
  /** Columns `[from, to)` a person can walk through: these alone may stand on the gate road. */
  passage?: readonly [number, number]
}

const def = (name: string, group: PieceGroup, w: number, d: number, height: number, limit: number, defence = 0): PieceDef =>
  ({ name, group, w, d, height, limit, defence })

export const PIECES: Readonly<Record<PieceKind, Readonly<PieceDef>>> = {
  keep: def('Keep', 'building', 6, 6, 13, 1, 16),
  house: def('House', 'building', 3, 3, 6, 24),
  hall: def('Guild Hall', 'building', 5, 4, 8.5, 4),
  workshop: def('Blacksmith', 'building', 4, 4, 6.5, 4),
  storehouse: def('Storehouse', 'building', 3, 4, 6.5, 6),
  wall: def('Wall', 'defence', 2, 1, 5, 120, 1),
  gatehouse: { ...def('Gatehouse', 'defence', 8, 2, 9.5, 4, 8), passage: [3, 5] },
  watchtower: def('Watchtower', 'defence', 2, 2, 10, 16, 5),
  stall: def('Market Stall', 'market', 2, 2, 3.2, 20),
  'training-yard': def('Training Yard', 'training', 5, 4, 2.6, 4),
  fountain: def('Fountain', 'landmark', 3, 3, 3.4, 4),
  monument: def('Monument', 'landmark', 2, 2, 6.5, 6),
  garden: def('Garden Tree', 'greenery', 2, 2, 5.5, 24),
  lantern: def('Lantern', 'greenery', 1, 1, 3, 40),
}

export const PIECE_KINDS = Object.keys(PIECES) as readonly PieceKind[]

/** Own words where a faction builds something of its own; the rest go by `PieceDef.name`. */
const FACTION_WORDS: Readonly<Record<FactionId, Partial<Record<PieceKind, string>>>> = {
  stone: { keep: 'Slate Keep', monument: 'Standing Stone', fountain: 'Spring Basin' },
  flame: { keep: 'Ember Keep', monument: 'Fire Spire', fountain: 'Quench Basin' },
  gale: { keep: 'Reed Keep', monument: 'Wind Mast', fountain: 'Rain Basin' },
  tide: { keep: 'Glass Keep', monument: 'Ice Pillar', fountain: 'Tide Basin' },
}

export function pieceName(kind: PieceKind, faction: FactionId): string {
  return FACTION_WORDS[faction][kind] ?? PIECES[kind].name
}

export const MAX_LEVEL = 5
