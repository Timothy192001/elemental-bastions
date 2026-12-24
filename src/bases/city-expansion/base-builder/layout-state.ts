// A custom base as plain data, and the rules for changing it. Pure: every change gives back a new state.
//
// The plot is a square of cells round the base's middle: cell (x, z) covers x..x+1 by z..z+1, times CELL metres.
// Growing the plot adds cells at the rim, so nothing already built ever moves. The gate road runs from the middle to
// the +z edge and stays clear; only a gatehouse may stand across it. A quarter turn is a yaw of 90 degrees
// (0 looks along +z, 1 along +x), as in the rest of the game.
import { FACTION_IDS, type FactionId, type Resources } from '../../core/index.ts'
import { MAX_PIECE_LEVEL, NOTHING, PIECES, type PieceKind } from './catalog.ts'

export const CELL = 2
/** Half the plot's side in cells, per plot level. */
export const PLOT_HALF: readonly number[] = [12, 15, 18, 22]
/** What growing the plot to each level costs. */
export const PLOT_COST: readonly Readonly<Resources>[] = [
  NOTHING, { gold: 600, essence: 80 }, { gold: 1500, essence: 200 }, { gold: 3600, essence: 480 },
]
export const MAX_PIECES = 240
/** The gate road is this many cells to each side of the middle, the arrival square at its end this many. */
const ROAD_HALF = 1
const SQUARE_HALF = 2

export type Turn = 0 | 1 | 2 | 3

export interface PlacedPiece {
  readonly id: number
  readonly kind: PieceKind
  /** The lowest cell of its footprint, as turned. */
  readonly x: number
  readonly z: number
  readonly turn: Turn
  readonly level: number
  /** The base came with it: taking it down does not pay for it. */
  readonly gift?: true
}

export interface BaseLayoutState {
  readonly faction: FactionId
  readonly seed: number
  /** 0 .. PLOT_HALF.length - 1 */
  readonly plotLevel: number
  readonly pieces: readonly PlacedPiece[]
  readonly nextId: number
}

export interface CellRef {
  x: number
  z: number
}

export type PlaceBlock = 'outside' | 'road' | 'occupied' | 'limit' | 'full'

export interface PlacementCheck {
  ok: boolean
  reason: PlaceBlock | null
  /** Every cell under the piece, and whether that cell is free. */
  cells: readonly (CellRef & { free: boolean })[]
}

export function emptyLayout(faction: FactionId, seed = 1): BaseLayoutState {
  return { faction, seed: seed >>> 0, plotLevel: 0, pieces: [], nextId: 1 }
}

export const asTurn = (n: number): Turn => ((((Math.round(n) % 4) + 4) % 4) as Turn)

/** Cells across and deep once turned. */
export function footprint(kind: PieceKind, turn: Turn): { w: number; d: number } {
  const { w, d } = PIECES[kind]
  return turn % 2 ? { w: d, d: w } : { w, d }
}

export function isRoad(x: number, z: number): boolean {
  return (x >= -ROAD_HALF && x < ROAD_HALF && z >= 0) || (x >= -SQUARE_HALF && x < SQUARE_HALF && z >= -SQUARE_HALF && z < SQUARE_HALF)
}

export function onPlot(layout: BaseLayoutState, x: number, z: number): boolean {
  const h = PLOT_HALF[layout.plotLevel]
  return x >= -h && x < h && z >= -h && z < h
}

/** Whether the cell `i` across, `j` deep of a turned footprint is one a person can walk through. */
function isPassage(kind: PieceKind, turn: Turn, i: number, j: number): boolean {
  const { passage, w } = PIECES[kind]
  if (!passage) return false
  const across = turn === 0 ? i : turn === 1 ? w - 1 - j : turn === 2 ? w - 1 - i : j
  return across >= passage[0] && across < passage[1]
}

const key = (x: number, z: number): number => (x + 512) * 1024 + z + 512

/** Which piece stands on each cell. */
export class Occupancy {
  private readonly cells = new Map<number, number>()
  constructor(layout: BaseLayoutState, without: number | null = null) {
    for (const p of layout.pieces) {
      if (p.id === without) continue
      const { w, d } = footprint(p.kind, p.turn)
      for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) this.cells.set(key(p.x + i, p.z + j), p.id)
    }
  }
  at(x: number, z: number): number | null {
    return this.cells.get(key(x, z)) ?? null
  }
}

/** Whether `kind` may stand there. `moving` is the id of the piece being moved, which does not block itself. */
export function checkPlacement(
  layout: BaseLayoutState, kind: PieceKind, x: number, z: number, turn: Turn,
  moving: number | null = null, taken = new Occupancy(layout, moving),
): PlacementCheck {
  const { w, d } = footprint(kind, turn)
  const cells: (CellRef & { free: boolean })[] = []
  const found = new Set<PlaceBlock>()
  for (let j = 0; j < d; j++) {
    for (let i = 0; i < w; i++) {
      const cx = x + i
      const cz = z + j
      const why: PlaceBlock | null = !onPlot(layout, cx, cz)
        ? 'outside'
        : taken.at(cx, cz) !== null
          ? 'occupied'
          : isRoad(cx, cz) && !isPassage(kind, turn, i, j)
            ? 'road'
            : null
      if (why) found.add(why)
      cells.push({ x: cx, z: cz, free: !why })
    }
  }
  if (moving === null) {
    if (layout.pieces.length >= MAX_PIECES) found.add('full')
    if (countOf(layout, kind) >= PIECES[kind].limit) found.add('limit')
  }
  const order: PlaceBlock[] = ['full', 'limit', 'outside', 'occupied', 'road']
  const reason = order.find((r) => found.has(r)) ?? null
  return { ok: reason === null, reason, cells }
}

export function countOf(layout: BaseLayoutState, kind: PieceKind): number {
  return layout.pieces.reduce((n, p) => n + (p.kind === kind ? 1 : 0), 0)
}

export function pieceById(layout: BaseLayoutState, id: number | null): PlacedPiece | null {
  return layout.pieces.find((p) => p.id === id) ?? null
}

/** Where the lowest cell goes when a piece turns by `by` quarters about its middle. Never drifts: four turns, or
 *  one there and one back, end where they began. */
export function turned(kind: PieceKind, x: number, z: number, turn: Turn, by: number): { x: number; z: number; turn: Turn } {
  const next = asTurn(turn + by)
  const a = footprint(kind, turn)
  const b = footprint(kind, next)
  return { x: x + Math.trunc((a.w - b.w) / 2), z: z + Math.trunc((a.d - b.d) / 2), turn: next }
}

export function addPiece(layout: BaseLayoutState, kind: PieceKind, x: number, z: number, turn: Turn, level = 1, gift = false): BaseLayoutState {
  const piece: PlacedPiece = { id: layout.nextId, kind, x, z, turn, level, ...(gift ? { gift: true as const } : {}) }
  return { ...layout, pieces: [...layout.pieces, piece], nextId: layout.nextId + 1 }
}

export function changePiece(layout: BaseLayoutState, id: number, change: Partial<Pick<PlacedPiece, 'x' | 'z' | 'turn' | 'level'>>): BaseLayoutState {
  return { ...layout, pieces: layout.pieces.map((p) => (p.id === id ? { ...p, ...change } : p)) }
}

export function dropPiece(layout: BaseLayoutState, id: number): BaseLayoutState {
  return { ...layout, pieces: layout.pieces.filter((p) => p.id !== id) }
}

/** The free spot nearest a wished one, or null when the plot has none. */
export function nearestFree(layout: BaseLayoutState, kind: PieceKind, x: number, z: number, turn: Turn, moving: number | null = null): CellRef | null {
  const taken = new Occupancy(layout, moving)
  const h = PLOT_HALF[layout.plotLevel]
  const { w, d } = footprint(kind, turn)
  let best: CellRef | null = null
  let bestD = Infinity
  for (let cz = -h; cz <= h - d; cz++) {
    for (let cx = -h; cx <= h - w; cx++) {
      const dist = (cx - x) ** 2 + (cz - z) ** 2
      if (dist < bestD && checkPlacement(layout, kind, cx, cz, turn, moving, taken).ok) {
        best = { x: cx, z: cz }
        bestD = dist
      }
    }
  }
  return best
}

/** Steady mixing of the base's seed with a piece's own number. 0 <= result < 1. */
export function pieceRoll(seed: number, id: number, salt = 0): number {
  let t = (seed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** A piece in metres round the base's middle, for whoever draws, collides with or walks about it. */
export interface PieceSpot {
  id: number
  kind: PieceKind
  level: number
  variant: number
  x: number
  z: number
  yaw: number
  /** Metres along x and z, as turned. */
  width: number
  depth: number
  height: number
}

export function spotOf(layout: Pick<BaseLayoutState, 'seed'>, p: PlacedPiece): PieceSpot {
  const { w, d } = footprint(p.kind, p.turn)
  const { height, variants } = PIECES[p.kind]
  return {
    id: p.id, kind: p.kind, level: p.level,
    variant: Math.floor(pieceRoll(layout.seed, p.id) * variants),
    x: (p.x + w / 2) * CELL, z: (p.z + d / 2) * CELL, yaw: (p.turn * Math.PI) / 2,
    width: w * CELL, depth: d * CELL, height,
  }
}

export const pieceSpots = (layout: BaseLayoutState): PieceSpot[] => layout.pieces.map((p) => spotOf(layout, p))

/** The same base for another faction or with another seed: nothing moves, but shapes and shades are picked anew. */
export function duplicateLayout(layout: BaseLayoutState, change: { faction?: FactionId; seed?: number } = {}): BaseLayoutState {
  return { ...layout, faction: change.faction ?? layout.faction, seed: (change.seed ?? layout.seed) >>> 0 }
}

/** A small base to begin from. The seed moves its houses, stalls and greenery about; the walls and streets stay. */
export function starterLayout(faction: FactionId, seed = 1): BaseLayoutState {
  let s = emptyLayout(faction, seed)
  const add = (kind: PieceKind, x: number, z: number, turn: Turn = 0, level = 1): void => {
    if (checkPlacement(s, kind, x, z, turn).ok) s = addPiece(s, kind, x, z, turn, level, true)
  }
  // The outer ring: towers at the corners, walls between, the gatehouse over the road.
  for (const [x, z] of [[-12, -12], [10, -12], [-12, 10], [10, 10]]) add('watchtower', x, z)
  add('gatehouse', -4, 10)
  for (let i = -10; i < 10; i += 2) {
    add('wall', i, -12, 2)
    add('wall', -12, i, 3)
    add('wall', 11, i, 1)
  }
  for (const x of [-10, -8, -6, 4, 6, 8]) add('wall', x, 11, 0)
  add('keep', -3, -10)
  add('workshop', 6, -2, 3)
  add('training-yard', -10, -3, 1)
  add('fountain', 3, -3)
  // What the seed decides.
  const pick = (salt: number, n: number): number => Math.floor(pieceRoll(s.seed, 7000, salt) * n)
  const plots: [number, number, Turn][] = [[-6, 4, 1], [-10, 5, 1], [3, 4, 3], [7, 5, 3], [5, -8, 3], [-8, -8, 1]]
  const skip = pick(1, plots.length)
  plots.forEach(([x, z, t], i) => {
    if (i !== skip) add('house', x, z, t)
    else add('garden', x, z)
  })
  add('stall', 2 + pick(2, 2), 2, 3)
  add('stall', -4 - pick(3, 2), 2, 1)
  add('garden', pick(4, 2) ? -5 : 8, -5)
  for (const z of [4, 8]) {
    add('lantern', -2, z)
    add('lantern', 1, z)
  }
  return s
}

export type LayoutProblem = { id: number; kind: PieceKind; reason: PlaceBlock }

/** Every piece that could not stand where it does, given those before it. Empty for a sound base. */
export function layoutProblems(layout: BaseLayoutState): LayoutProblem[] {
  const problems: LayoutProblem[] = []
  let sound: BaseLayoutState = { ...layout, pieces: [] }
  for (const p of layout.pieces) {
    const check = checkPlacement(sound, p.kind, p.x, p.z, p.turn)
    if (check.reason) problems.push({ id: p.id, kind: p.kind, reason: check.reason })
    else sound = { ...sound, pieces: [...sound.pieces, p] }
  }
  return problems
}

// ---------- keeping it ----------

export const LAYOUT_VERSION = 1

/** A base as one short line of JSON, for the save. Each piece is [kind, x, z, turn, level, id, gift]. */
export function serializeBaseLayout(layout: BaseLayoutState): string {
  return JSON.stringify({
    v: LAYOUT_VERSION, faction: layout.faction, seed: layout.seed, plot: layout.plotLevel, next: layout.nextId,
    pieces: layout.pieces.map((p) => [p.kind, p.x, p.z, p.turn, p.level, p.id, p.gift ? 1 : 0]),
  })
}

const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v)

export interface LayoutRead {
  layout: BaseLayoutState
  /** How many stored pieces could not be used: broken, unknown, or standing where nothing may. */
  dropped: number
}

/** Reads a stored base. What cannot be used is left out and counted; null when it is not a base at all, or was
 *  written by a newer version of the game. */
export function readBaseLayout(json: string): LayoutRead | null {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (r.v !== LAYOUT_VERSION || !FACTION_IDS.includes(r.faction as FactionId) || !Array.isArray(r.pieces)) return null
  const plotLevel = isWhole(r.plot) ? Math.min(PLOT_HALF.length - 1, Math.max(0, r.plot)) : 0
  let layout: BaseLayoutState = { ...emptyLayout(r.faction as FactionId, isWhole(r.seed) ? r.seed : 1), plotLevel }
  const ids = new Set<number>()
  let dropped = 0
  for (const entry of r.pieces as unknown[]) {
    const [kind, x, z, turn, level, id, gift] = Array.isArray(entry) ? (entry as unknown[]) : []
    const sound =
      typeof kind === 'string' && Object.hasOwn(PIECES, kind) && isWhole(x) && isWhole(z) && isWhole(turn) && turn >= 0 && turn < 4 &&
      isWhole(level) && level >= 1 && level <= MAX_PIECE_LEVEL && isWhole(id) && id > 0 && !ids.has(id) &&
      checkPlacement(layout, kind as PieceKind, x, z, turn as Turn).ok
    if (!sound) {
      dropped++
      continue
    }
    ids.add(id)
    const piece: PlacedPiece = { id, kind: kind as PieceKind, x, z, turn: turn as Turn, level, ...(gift === 1 ? { gift: true as const } : {}) }
    layout = { ...layout, pieces: [...layout.pieces, piece] }
  }
  const nextId = Math.max(isWhole(r.next) ? r.next : 1, 1, ...[...ids].map((i) => i + 1))
  return { layout: { ...layout, nextId }, dropped }
}

/** `readBaseLayout` for those who only want the base. */
export function deserializeBaseLayout(json: string): BaseLayoutState | null {
  return readBaseLayout(json)?.layout ?? null
}
