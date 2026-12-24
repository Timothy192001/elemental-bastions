// A base as plain data, the rules for what may stand where, and what a base is worth. Pure: every change gives back a
// new layout.
//
// The plot is a square of cells round the base's middle: cell (x, z) covers x..x+1 by z..z+1, times CELL metres. The
// gate road runs from the middle to the +z edge and stays clear; only a gatehouse may stand across it, its passage over
// the road. A quarter turn is a yaw of 90 degrees (0 looks along +z, 1 along +x), as in the rest of the game.
//
// `BaseLayout` and its JSON are the base builder's own (OV-6 `BaseLayoutState`, `serializeBaseLayout`): a layout made
// here opens there and the other way round.
import { getBuildingStats } from '../../economy/upgrades/index.ts'
import { FACTION_IDS, clamp, type FactionId } from '../../core/index.ts'
import type { BaseCollider, InteractionPoint } from '../../walker/index.ts'
import { MAX_LEVEL, PIECES, PIECE_KINDS, pieceName, type PieceKind } from './pieces.ts'

export const CELL = 2
/** Half the plot's side in cells, per plot level. */
export const PLOT_HALF: readonly number[] = [12, 15, 18, 22]
export const MAX_PIECES = 240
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
  /** The base came with it: the builder does not pay for taking it down. */
  readonly gift?: true
}

export interface BaseLayout {
  readonly faction: FactionId
  readonly seed: number
  /** 0 .. PLOT_HALF.length - 1 */
  readonly plotLevel: number
  readonly pieces: readonly PlacedPiece[]
  readonly nextId: number
}

export type PlaceBlock = 'outside' | 'road' | 'occupied' | 'limit' | 'full'

export function emptyLayout(faction: FactionId, seed = 1, plotLevel = 0): BaseLayout {
  return { faction, seed: seed >>> 0, plotLevel, pieces: [], nextId: 1 }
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

/** Whether the cell `i` across, `j` deep of a turned footprint is one a person can walk through. */
function isPassage(kind: PieceKind, turn: Turn, i: number, j: number): boolean {
  const { passage, w } = PIECES[kind]
  if (!passage) return false
  const across = turn === 0 ? i : turn === 1 ? w - 1 - j : turn === 2 ? w - 1 - i : j
  return across >= passage[0] && across < passage[1]
}

const key = (x: number, z: number): number => (x + 512) * 1024 + z + 512

function eachCell(p: Pick<PlacedPiece, 'kind' | 'x' | 'z' | 'turn'>, visit: (x: number, z: number, passage: boolean) => void): void {
  const { w, d } = footprint(p.kind, p.turn)
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) visit(p.x + i, p.z + j, isPassage(p.kind, p.turn, i, j))
}

/** Which piece stands on each cell. Filled once, then asked for many places. */
export class Occupancy {
  private readonly cells = new Map<number, number>()
  constructor(pieces: readonly PlacedPiece[], without: number | null = null) {
    for (const p of pieces) if (p.id !== without) this.add(p)
  }
  add(p: PlacedPiece): void {
    eachCell(p, (x, z) => this.cells.set(key(x, z), p.id))
  }
  at(x: number, z: number): number | null {
    return this.cells.get(key(x, z)) ?? null
  }
}

/** Why `kind` may not stand there, or null if it may. `moving`: the id of a piece being moved, which is not in its own way. */
export function placeBlock(
  layout: BaseLayout, kind: PieceKind, x: number, z: number, turn: Turn,
  moving: number | null = null, taken = new Occupancy(layout.pieces, moving),
): PlaceBlock | null {
  if (moving === null) {
    if (layout.pieces.length >= MAX_PIECES) return 'full'
    if (countOf(layout, kind) >= PIECES[kind].limit) return 'limit'
  }
  const h = PLOT_HALF[layout.plotLevel]
  const found = new Set<PlaceBlock>()
  eachCell({ kind, x, z, turn }, (cx, cz, passage) => {
    if (cx < -h || cx >= h || cz < -h || cz >= h) found.add('outside')
    else if (taken.at(cx, cz) !== null) found.add('occupied')
    else if (isRoad(cx, cz) && !passage) found.add('road')
  })
  return (['outside', 'occupied', 'road'] as const).find((r) => found.has(r)) ?? null
}

export function countOf(layout: BaseLayout, kind: PieceKind): number {
  return layout.pieces.reduce((n, p) => n + (p.kind === kind ? 1 : 0), 0)
}

export function pieceAt(layout: BaseLayout, x: number, z: number): PlacedPiece | null {
  const id = new Occupancy(layout.pieces).at(x, z)
  return layout.pieces.find((p) => p.id === id) ?? null
}

export function addPiece(layout: BaseLayout, kind: PieceKind, x: number, z: number, turn: Turn, level = 1, gift = false): BaseLayout {
  const piece: PlacedPiece = { id: layout.nextId, kind, x, z, turn, level, ...(gift ? { gift: true as const } : {}) }
  return { ...layout, pieces: [...layout.pieces, piece], nextId: layout.nextId + 1 }
}

export function changePiece(layout: BaseLayout, id: number, change: Partial<Pick<PlacedPiece, 'x' | 'z' | 'turn' | 'level'>>): BaseLayout {
  return { ...layout, pieces: layout.pieces.map((p) => (p.id === id ? { ...p, ...change } : p)) }
}

export function dropPiece(layout: BaseLayout, id: number): BaseLayout {
  return { ...layout, pieces: layout.pieces.filter((p) => p.id !== id) }
}

/** Where a piece's lowest cell goes when it turns a quarter about its middle; four turns end where they began. */
export function quarterTurn(p: Pick<PlacedPiece, 'kind' | 'x' | 'z' | 'turn'>): { x: number; z: number; turn: Turn } {
  const turn = asTurn(p.turn + 1)
  const a = footprint(p.kind, p.turn)
  const b = footprint(p.kind, turn)
  return { x: p.x + Math.trunc((a.w - b.w) / 2), z: p.z + Math.trunc((a.d - b.d) / 2), turn }
}

/** The same plan in another faction's style. Nothing moves. */
export function restyle(layout: BaseLayout, faction: FactionId): BaseLayout {
  return { ...layout, faction }
}

// ---------- what a base is worth ----------

export interface BaseStats {
  /** 1-5: how far its buildings and walls are built up, on average. */
  level: number
  /** 0-100. */
  defense: number
  /** Soldiers its yards, halls and keep have room for. */
  army: number
  /** Roofed buildings, stalls and yards; walls, landmarks and greenery are not counted. */
  buildings: number
  /** No way in but through a gatehouse. */
  enclosed: boolean
}

export const RATING = {
  /** What each level above the first adds to a piece's defence. */
  perLevel: 0.4,
  /** A base with a hole in its wall keeps this share. */
  open: 0.5,
  /** Points that make a rating of 63; more points always help, a little less each time. */
  scale: 220,
} as const

/** Whether the walls, towers and gatehouses shut the arrival square off from the plot's edge. */
export function isEnclosed(layout: BaseLayout): boolean {
  const shut = new Set<number>()
  for (const p of layout.pieces) if (PIECES[p.kind].group === 'defence') eachCell(p, (x, z) => shut.add(key(x, z)))
  const h = PLOT_HALF[layout.plotLevel]
  const seen = new Set([key(0, 0)])
  const queue: [number, number][] = [[0, 0]]
  for (let q = queue.pop(); q; q = queue.pop()) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = q[0] + dx
      const z = q[1] + dz
      if (x < -h || x >= h || z < -h || z >= h) return false
      const k = key(x, z)
      if (shut.has(k) || seen.has(k)) continue
      seen.add(k)
      queue.push([x, z])
    }
  }
  return true
}

/** A piece's level (1-5) on the training ground's own ladder (1-10). */
const troopsAt = (level: number): number => getBuildingStats('training-ground', level * 2 - 1).troopCapacity

export function baseStats(layout: BaseLayout): BaseStats {
  let points = 0
  let army = 0
  let buildings = 0
  let levels = 0
  let counted = 0
  for (const p of layout.pieces) {
    const { group, defence } = PIECES[p.kind]
    points += defence * (1 + RATING.perLevel * (p.level - 1))
    if (p.kind === 'training-yard') army += troopsAt(p.level)
    else if (p.kind === 'hall' || p.kind === 'keep') army += 10 * p.level
    if (group === 'building' || group === 'market' || group === 'training') buildings++
    if (group !== 'landmark' && group !== 'greenery') {
      levels += p.level
      counted++
    }
  }
  const enclosed = isEnclosed(layout)
  return {
    level: counted ? clamp(Math.round(levels / counted), 1, MAX_LEVEL) : 1,
    defense: Math.round(100 * (1 - Math.exp((-points * (enclosed ? 1 : RATING.open)) / RATING.scale))),
    army, buildings, enclosed,
  }
}

// ---------- walking about in it ----------

export interface WalkSite {
  colliders: readonly BaseCollider[]
  points: readonly InteractionPoint[]
  spawn: { x: number; z: number; yaw: number }
  /** Half the plot's side in metres. */
  half: number
}

/** The kinds that stand on a post: only the post is in the way. Metres across. */
const POSTS: Partial<Record<PieceKind, number>> = { garden: 1, lantern: 0.5 }

/** Where one stands in front of a piece, `gap` metres off its front. */
function doorstep(p: PlacedPiece, gap: number): { x: number; z: number } {
  const { w, d } = footprint(p.kind, p.turn)
  const reach = (PIECES[p.kind].d / 2) * CELL + gap
  return {
    x: (p.x + w / 2) * CELL + Math.round(Math.sin((p.turn * Math.PI) / 2)) * reach,
    z: (p.z + d / 2) * CELL + Math.round(Math.cos((p.turn * Math.PI) / 2)) * reach,
  }
}

/** What `BaseWalker` needs to walk a base: solids, prompts and where to begin, in metres round the base's middle. */
export function walkSite(layout: BaseLayout): WalkSite {
  const colliders: BaseCollider[] = []
  const points: InteractionPoint[] = []
  const half = PLOT_HALF[layout.plotLevel] * CELL
  const box = (minX: number, minZ: number, maxX: number, maxZ: number, height?: number): void => {
    colliders.push({ kind: 'box', minX, minZ, maxX, maxZ, ...(height === undefined ? {} : { height }) })
  }
  const zones: Partial<Record<PieceKind, readonly [string, string]>> = {
    workshop: ['blacksmith', 'Blacksmith'],
    'training-yard': ['army', 'Train Army'],
    stall: ['marketplace', 'Enter Marketplace'],
    keep: ['keep', pieceName('keep', layout.faction)],
  }
  const seen = new Map<string, number>()
  for (const p of layout.pieces) {
    const { w, d } = footprint(p.kind, p.turn)
    const { height, passage } = PIECES[p.kind]
    const [x0, z0, x1, z1] = [p.x * CELL, p.z * CELL, (p.x + w) * CELL, (p.z + d) * CELL]
    const post = POSTS[p.kind]
    if (post) {
      const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2]
      box(cx - post / 2, cz - post / 2, cx + post / 2, cz + post / 2, height)
    } else if (passage) {
      // The passage sits in the middle, so it reads the same whichever way the gatehouse looks.
      const [from, to] = [passage[0] * CELL, passage[1] * CELL]
      if (p.turn % 2) {
        box(x0, z0, x1, z0 + from, height)
        box(x0, z0 + to, x1, z1, height)
      } else {
        box(x0, z0, x0 + from, z1, height)
        box(x0 + to, z0, x1, z1, height)
      }
    } else if (p.kind !== 'training-yard') {
      // A training yard is open ground.
      box(x0, z0, x1, z1, height)
    }
    const zone = zones[p.kind]
    if (zone) {
      const n = seen.get(zone[0]) ?? 0
      seen.set(zone[0], n + 1)
      // The first of a kind keeps the plain id; more of them are `blacksmith:2`, `blacksmith:3` ...
      points.push({ zoneId: n ? `${zone[0]}:${n + 1}` : zone[0], label: zone[1], ...doorstep(p, 1) })
    }
  }
  const gate = layout.pieces.find((p) => p.kind === 'gatehouse' && p.x === -4 && p.z >= 0 && p.turn === 0)
  if (gate) points.push({ zoneId: 'war-gate', label: 'War Gate', x: 0, z: gate.z * CELL - 1 })
  box(-half - 1, -half - 1, half + 1, -half)
  box(-half - 1, half, half + 1, half + 1)
  box(-half - 1, -half, -half, half)
  box(half, -half, half + 1, half)
  return { colliders, points, spawn: { x: 0, z: 0, yaw: 0 }, half }
}

// ---------- keeping it ----------

export const LAYOUT_VERSION = 1

/** A layout as plain JSON, the base builder's own form. Each piece is [kind, x, z, turn, level, id, gift]. */
export function packLayout(layout: BaseLayout): Record<string, unknown> {
  return {
    v: LAYOUT_VERSION, faction: layout.faction, seed: layout.seed, plot: layout.plotLevel, next: layout.nextId,
    pieces: layout.pieces.map((p) => [p.kind, p.x, p.z, p.turn, p.level, p.id, p.gift ? 1 : 0]),
  }
}

/** The string the base builder keeps (`deserializeBaseLayout` reads it). */
export const layoutToBuilder = (layout: BaseLayout): string => JSON.stringify(packLayout(layout))

const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v)

/** Reads a packed layout. Pieces that cannot be used (broken, unknown, or where nothing may stand) are left out and
 *  counted; null when it is no layout at all or was made by a newer version. */
export function unpackLayout(raw: unknown): { layout: BaseLayout; dropped: number } | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (r.v !== LAYOUT_VERSION || !FACTION_IDS.includes(r.faction as FactionId) || !Array.isArray(r.pieces)) return null
  const plot = isWhole(r.plot) ? clamp(r.plot, 0, PLOT_HALF.length - 1) : 0
  const frame = emptyLayout(r.faction as FactionId, isWhole(r.seed) ? r.seed : 1, plot)
  const pieces: PlacedPiece[] = []
  const so: BaseLayout = { ...frame, pieces }
  const taken = new Occupancy([])
  const ids = new Set<number>()
  let dropped = 0
  let top = 0
  for (const entry of r.pieces as unknown[]) {
    const [kind, x, z, turn, level, id, gift] = Array.isArray(entry) ? (entry as unknown[]) : []
    if (
      !PIECE_KINDS.includes(kind as PieceKind) || !isWhole(x) || !isWhole(z) || !isWhole(turn) || turn < 0 || turn > 3 ||
      !isWhole(level) || level < 1 || level > MAX_LEVEL || !isWhole(id) || id < 1 || id > 1e9 || ids.has(id) ||
      placeBlock(so, kind as PieceKind, x, z, turn as Turn, null, taken)
    ) {
      dropped++
      continue
    }
    const piece: PlacedPiece = { id, kind: kind as PieceKind, x, z, turn: turn as Turn, level, ...(gift === 1 ? { gift: true as const } : {}) }
    pieces.push(piece)
    taken.add(piece)
    ids.add(id)
    top = Math.max(top, id)
  }
  const next = isWhole(r.next) && r.next <= 1e9 ? r.next : 1
  return { layout: { ...frame, pieces, nextId: Math.max(next, top + 1) }, dropped }
}
