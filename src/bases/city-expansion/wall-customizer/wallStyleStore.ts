// Where fortress looks are kept on this device: one localStorage entry with, per faction, the slot in use and a look per
// slot. The game has no base slots of its own yet, so they live here; a host that gets some passes its number on.
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { defaultWallStyle, normalizeWallStyle, sameStyle, shuffledStyle, type StylePatch, type WallStyle } from './wallStylePresets.ts'

export const WALL_STYLE_KEY = 'elemental-bases-wall-style-v1'
export const BASE_SLOTS = 3
/** The part of `Storage` used here. */
export type WallStyleStorage = Pick<Storage, 'getItem' | 'setItem'>

interface FactionSlots { active: number; slots: WallStyle[] }
type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null ? (v as Raw) : {})

/** A slot number that exists: 0 to BASE_SLOTS - 1. */
export const safeSlot = (n: unknown): number => (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < BASE_SLOTS ? n : 0)

function defaultStorage(): WallStyleStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null // storage switched off
  }
}

function readAll(storage: WallStyleStorage | null): Raw {
  try {
    return record(record(JSON.parse(storage?.getItem(WALL_STYLE_KEY) ?? 'null')).bases)
  } catch {
    return {}
  }
}

/** Every slot of a faction's bases, each made safe. Never throws, never writes. */
export function loadWallStyles(faction: FactionId, storage = defaultStorage()): FactionSlots {
  const raw = record(readAll(storage)[faction])
  const slots = record(raw.slots)
  return { active: safeSlot(raw.active), slots: Array.from({ length: BASE_SLOTS }, (_, i) => normalizeWallStyle(slots[i], faction)) }
}

/** The look of a faction's active base: all a city needs to draw itself. */
export function activeWallStyle(faction: FactionId, storage = defaultStorage()): WallStyle {
  const { active, slots } = loadWallStyles(faction, storage)
  return slots[active]
}

/** Stores a look in a slot and makes that slot the active one. Other factions' bases are kept. False if the device would not. */
export function saveWallStyle(slot: number, style: WallStyle, storage = defaultStorage()): boolean {
  if (!storage) return false
  try {
    const all = readAll(storage)
    const mine = loadWallStyles(style.faction, storage)
    const active = safeSlot(slot)
    mine.slots[active] = style
    const bases = Object.fromEntries(FACTION_IDS.flatMap((f) => (f === style.faction ? [[f, { active, slots: mine.slots }]] : f in all ? [[f, all[f]]] : [])))
    storage.setItem(WALL_STYLE_KEY, JSON.stringify({ version: 1, bases }))
    return true
  } catch {
    return false
  }
}

const UNDO_STEPS = 40

export interface WallCustomizerOptions {
  faction: FactionId
  /** Which base (0 to BASE_SLOTS - 1); the one last used by default. */
  slot?: number
  /** localStorage by default. */
  storage?: WallStyleStorage | null
}

/** One player's fortress look while the game runs. Every change is stored at once in the active slot; undo is the way back. */
export class WallCustomizer {
  readonly faction: FactionId
  private readonly storage: WallStyleStorage | null
  private readonly slots: WallStyle[]
  private at: number
  private past: WallStyle[] = []
  private future: WallStyle[] = []
  private kept = true
  private readonly listeners = new Set<(style: WallStyle) => void>()

  constructor(options: WallCustomizerOptions) {
    this.faction = options.faction
    this.storage = options.storage === undefined ? defaultStorage() : options.storage
    const { active, slots } = loadWallStyles(this.faction, this.storage)
    this.slots = slots
    this.at = options.slot === undefined ? active : safeSlot(options.slot)
  }

  get style(): WallStyle { return this.slots[this.at] }
  get slot(): number { return this.at }
  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }
  /** False if the last change could not be stored: the looks then last until the page closes. */
  get stored(): boolean { return this.kept }
  styleIn(slot: number): WallStyle { return this.slots[safeSlot(slot)] }

  /** Changes part of the look and stores it. */
  choose(patch: StylePatch): void {
    const next = normalizeWallStyle({ ...this.style, ...patch }, this.faction)
    if (sameStyle(next, this.style)) return
    this.past = [...this.past, this.style].slice(-UNDO_STEPS)
    this.future = []
    this.show(next)
  }

  shuffle(seed = Math.floor(Math.random() * 1e9)): void { this.choose({ ...shuffledStyle(this.faction, seed) }) }
  reset(): void { this.choose({ ...defaultWallStyle(this.faction) }) }

  undo(): void {
    const back = this.past.pop()
    if (!back) return
    this.future.push(this.style)
    this.show(back)
  }

  redo(): void {
    const next = this.future.pop()
    if (!next) return
    this.past.push(this.style)
    this.show(next)
  }

  /** Another base becomes the active one, wearing its own look. Undo does not reach across bases. */
  useSlot(slot: number): void {
    const to = safeSlot(slot)
    if (to === this.at) return
    this.at = to
    this.past = []
    this.future = []
    this.show(this.style)
  }

  /** Hears every change until the returned function is called. */
  onChange(listener: (style: WallStyle) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private show(style: WallStyle): void {
    this.slots[this.at] = style
    this.kept = saveWallStyle(this.at, style, this.storage)
    for (const l of [...this.listeners]) l(style)
  }
}
