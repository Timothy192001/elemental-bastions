// What can be built, how big it is and what it costs. Pure data and prices: no DOM, no Three.
import { clamp, type FactionId, type Resources } from '../../core/index.ts'

export type PieceKind =
  | 'keep' | 'house' | 'hall' | 'workshop' | 'storehouse'
  | 'wall' | 'gatehouse' | 'watchtower'
  | 'stall' | 'training-yard'
  | 'fountain' | 'monument' | 'garden' | 'lantern'

export type PieceCategory = 'buildings' | 'defence' | 'market' | 'training' | 'landmarks'

export const CATEGORIES: readonly { id: PieceCategory; name: string }[] = [
  { id: 'buildings', name: 'Buildings' },
  { id: 'defence', name: 'Walls' },
  { id: 'market', name: 'Market' },
  { id: 'training', name: 'Training' },
  { id: 'landmarks', name: 'Landmarks' },
]

export interface PieceDef {
  kind: PieceKind
  category: PieceCategory
  name: string
  /** Cells across and deep, before turning. The front looks along +z. */
  w: number
  d: number
  /** Metres, about: for picking and for anyone who needs a solid. */
  height: number
  /** What the first level costs. */
  cost: Readonly<Resources>
  /** The most one base may hold. */
  limit: number
  /** How many shapes it comes in; the base's seed picks one. */
  variants: number
  /** Columns `[from, to)` a person can walk through: these alone may stand on the gate road. */
  passage?: readonly [number, number]
  /** After placing one, the next is offered right beside it. */
  runs?: boolean
}

const def = (
  kind: PieceKind, category: PieceCategory, name: string, w: number, d: number, height: number,
  gold: number, essence: number, limit: number, variants = 1, more: Partial<PieceDef> = {},
): PieceDef => ({ kind, category, name, w, d, height, cost: { gold, essence }, limit, variants, ...more })

export const PIECES: Readonly<Record<PieceKind, Readonly<PieceDef>>> = {
  keep: def('keep', 'buildings', 'Keep', 6, 6, 13, 900, 160, 1),
  house: def('house', 'buildings', 'House', 3, 3, 6, 120, 0, 24, 2),
  hall: def('hall', 'buildings', 'Guild Hall', 5, 4, 8.5, 380, 40, 4),
  workshop: def('workshop', 'buildings', 'Workshop', 4, 4, 6.5, 300, 30, 4),
  storehouse: def('storehouse', 'buildings', 'Storehouse', 3, 4, 6.5, 200, 10, 6),
  wall: def('wall', 'defence', 'Wall', 2, 1, 5, 40, 0, 120, 1, { runs: true }),
  gatehouse: def('gatehouse', 'defence', 'Gatehouse', 8, 2, 9.5, 420, 60, 4, 1, { passage: [3, 5] }),
  watchtower: def('watchtower', 'defence', 'Watchtower', 2, 2, 10, 220, 30, 16),
  stall: def('stall', 'market', 'Market Stall', 2, 2, 3.2, 70, 0, 20, 2),
  'training-yard': def('training-yard', 'training', 'Training Yard', 5, 4, 2.6, 260, 25, 4),
  fountain: def('fountain', 'landmarks', 'Fountain', 3, 3, 3.4, 180, 30, 4),
  monument: def('monument', 'landmarks', 'Monument', 2, 2, 6.5, 240, 60, 6),
  garden: def('garden', 'landmarks', 'Garden Tree', 2, 2, 5.5, 50, 0, 24, 2),
  lantern: def('lantern', 'landmarks', 'Lantern', 1, 1, 3, 20, 2, 40),
}

export const PIECE_KINDS = Object.keys(PIECES) as readonly PieceKind[]

/** Own words for a piece where a faction builds something of its own; the rest go by `PieceDef.name`. */
const FACTION_WORDS: Readonly<Record<FactionId, Partial<Record<PieceKind, string>>>> = {
  stone: { keep: 'Slate Keep', monument: 'Standing Stone', fountain: 'Spring Basin' },
  flame: { keep: 'Ember Keep', monument: 'Fire Spire', fountain: 'Quench Basin' },
  gale: { keep: 'Reed Keep', monument: 'Wind Mast', fountain: 'Rain Basin' },
  tide: { keep: 'Glass Keep', monument: 'Ice Pillar', fountain: 'Tide Basin' },
}

export function pieceName(kind: PieceKind, faction: FactionId): string {
  return FACTION_WORDS[faction][kind] ?? PIECES[kind].name
}

export const MAX_PIECE_LEVEL = 5
/** The same pace as the base's own upgrades. */
const GROWTH = 1.6
const FIRST_UPGRADE = 0.8
/** The share of what a piece cost that taking it down gives back. */
export const REFUND = 0.5

export const NOTHING: Readonly<Resources> = Object.freeze({ gold: 0, essence: 0 })

/** Rounded to a price that reads well. */
function price(v: number): number {
  const step = v < 100 ? 1 : v < 1000 ? 5 : 25
  return Math.round(v / step) * step
}

/** What going from `level` to the next one costs, or null at the top. */
export function upgradeCost(kind: PieceKind, level: number): Resources | null {
  if (level >= MAX_PIECE_LEVEL) return null
  const k = FIRST_UPGRADE * GROWTH ** (level - 1)
  const { gold, essence } = PIECES[kind].cost
  return { gold: price(gold * k), essence: price(essence * k) }
}

/** What taking a piece down gives back. A piece the base came with (`gift`) gives back its upgrades only. */
export function refundFor(kind: PieceKind, level: number, gift = false): Resources {
  const sum = gift ? { ...NOTHING } : { ...PIECES[kind].cost }
  for (let l = 1; l < level; l++) {
    const up = upgradeCost(kind, l)
    if (up) {
      sum.gold += up.gold
      sum.essence += up.essence
    }
  }
  return { gold: Math.floor(sum.gold * REFUND), essence: Math.floor(sum.essence * REFUND) }
}

/** Which of three builds a level shows: 1-2 plain, 3-4 richer, 5 finished. */
export function lookOf(level: number): 0 | 1 | 2 {
  return clamp(Math.floor((level - 1) / 2), 0, 2) as 0 | 1 | 2
}
