// The player's own layout: its history while it is edited, and its save on this device. Pure but for the storage.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { GROUP_LIMIT, isPieceKind, pieceInfo, type PieceGroup } from './catalog.ts'
import type { Piece } from './placementGrid.ts'

export const LAYOUT_KEY = 'eb_city_layout'
export const LAYOUT_VERSION = 1

export type LayoutStorage = Pick<Storage, 'getItem' | 'setItem'>

const MAX_UNDO = 100

/** Every state is a list of its own and never changed, so going back is only taking the last one. */
export class LayoutHistory {
  private list: readonly Piece[]
  private past: (readonly Piece[])[] = []
  private future: (readonly Piece[])[] = []
  private readonly from: readonly Piece[]

  constructor(pieces: readonly Piece[]) {
    this.list = this.from = pieces
  }

  get pieces(): readonly Piece[] {
    return this.list
  }
  get canUndo(): boolean {
    return this.past.length > 0
  }
  get canRedo(): boolean {
    return this.future.length > 0
  }
  /** Differs from what was there at the start. */
  get changed(): boolean {
    return this.list !== this.from && JSON.stringify(this.list) !== JSON.stringify(this.from)
  }

  commit(next: readonly Piece[]): void {
    this.past.push(this.list)
    if (this.past.length > MAX_UNDO) this.past.shift()
    this.future = []
    this.list = next
  }

  undo(): boolean {
    const was = this.past.pop()
    if (!was) return false
    this.future.push(this.list)
    this.list = was
    return true
  }

  redo(): boolean {
    const next = this.future.pop()
    if (!next) return false
    this.past.push(this.list)
    this.list = next
    return true
  }
}

export const nextId = (pieces: readonly Piece[]): number => pieces.reduce((n, p) => Math.max(n, p.id), 0) + 1

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null)

/** Whatever was stored as pieces; what cannot be read is left out. */
export function normalizePieces(raw: unknown): Piece[] {
  if (!Array.isArray(raw)) return []
  const out: Piece[] = []
  const count: Record<PieceGroup, number> = { building: 0, wall: 0, tower: 0, decoration: 0 }
  for (const v of raw as unknown[]) {
    if (!v || typeof v !== 'object') continue
    const r = v as Record<string, unknown>
    const x = num(r.x, -200, 200)
    const z = num(r.z, -200, 200)
    const yaw = num(r.yaw, -10, 10)
    if (!isPieceKind(r.kind) || x === null || z === null || yaw === null) continue
    const { group } = pieceInfo(r.kind)
    if (++count[group] > GROUP_LIMIT[group]) continue
    const p: Piece = { id: out.length + 1, kind: r.kind, x, z, yaw }
    const scale = num(r.scale, 0.5, 1.5)
    const variant = num(r.variant, 0, 20)
    if (scale !== null && scale !== 1) p.scale = scale
    if (variant) p.variant = Math.floor(variant)
    out.push(p)
  }
  return out
}

interface Stored {
  version: number
  cities: Partial<Record<FactionId, unknown>>
}

/** `null`: written by a newer game, and not to be touched. */
function read(storage: LayoutStorage): Stored | null {
  const none: Stored = { version: LAYOUT_VERSION, cities: {} }
  let raw: unknown
  try {
    raw = JSON.parse(storage.getItem(LAYOUT_KEY) ?? 'null')
  } catch {
    return none
  }
  if (!raw || typeof raw !== 'object') return none
  const { version, cities } = raw as Partial<Stored>
  if (typeof version === 'number' && version > LAYOUT_VERSION) return null
  return cities && typeof cities === 'object' ? { version: LAYOUT_VERSION, cities } : none
}

const device = (): LayoutStorage | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** The faction's saved city, or null if there is none (an empty list is a city with nothing in it). */
export function loadCityLayout(faction: FactionId, storage: LayoutStorage | null = device()): Piece[] | null {
  if (!storage || !FACTION_IDS.includes(faction)) return null
  try {
    const pieces = read(storage)?.cities[faction]
    return Array.isArray(pieces) ? normalizePieces(pieces) : null
  } catch {
    return null
  }
}

/** False where it could not be kept: no room, no storage, or a newer game's save. */
export function saveCityLayout(faction: FactionId, pieces: readonly Piece[], storage: LayoutStorage | null = device()): boolean {
  if (!storage) return false
  try {
    const s = read(storage)
    if (!s) return false
    const cm = (v: number): number => Math.round(v * 100) / 100
    s.cities[faction] = pieces.map(({ id: _, ...p }) => ({ ...p, x: cm(p.x), z: cm(p.z), yaw: Math.round(p.yaw * 1e4) / 1e4 }))
    storage.setItem(LAYOUT_KEY, JSON.stringify(s))
    return true
  } catch {
    return false
  }
}
