// The player's shelf of saved designs: save, copy to another faction, share and load. Each is kept as its own code.
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'
import { BLUEPRINT, cloneLayoutToFaction, type Blueprint, type BlueprintLayout } from './blueprint.ts'
import { decodeBlueprint, encodeBlueprint, type CodeFault } from './code.ts'

export const BLUEPRINT_STORE_KEY = 'elemental-bases-blueprints-v1'
export const BLUEPRINT_SLOTS = 12
const STORE_VERSION = 1

export interface SavedBlueprint extends Blueprint {
  readonly id: number
  readonly code: string
}

/** `full`: every slot taken. `missing`: no such design. `storage`: the device would not keep it; nothing changed. */
export type ShelfFault = 'full' | 'missing' | 'storage'

export type ShelfResult<F = ShelfFault> =
  | { readonly ok: true; readonly saved: SavedBlueprint; /** Pieces left out because they could not stand there. */ readonly dropped: number }
  | { readonly ok: false; readonly reason: F }

export type BlueprintStorage = Pick<Storage, 'getItem' | 'setItem'>

export interface BaseBlueprintCodecOptions {
  /** The device's localStorage when left out; kept in memory only where there is none, or with null. */
  storage?: BlueprintStorage | null
  /** The designer's placement rules (OV-6 `layoutProblems`): the pieces that may not stand where they do. A code can be
   *  made by hand, so without this an imported city may hold pieces inside each other. */
  problems?: (layout: BlueprintLayout) => readonly { id: number }[]
}

interface Slot {
  id: number
  code: string
}

interface Shelf {
  next: number
  slots: Slot[]
}

function memoryStorage(): BlueprintStorage {
  const held = new Map<string, string>()
  return { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v) }
}

function deviceStorage(): BlueprintStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

const isSlot = (v: unknown): v is Slot => {
  const s = v as Partial<Slot> | null
  return typeof s === 'object' && s !== null && Number.isSafeInteger(s.id) && typeof s.code === 'string'
}

/** Null when what is stored was not written by this version: it is then left alone. */
function parseShelf(json: string | null): Shelf | null {
  if (json === null) return { next: 1, slots: [] }
  try {
    const raw = JSON.parse(json) as { v?: unknown; next?: unknown; slots?: unknown } | null
    if (raw?.v !== STORE_VERSION || !Array.isArray(raw.slots)) return null
    const slots = raw.slots.filter(isSlot)
    const next = Number.isSafeInteger(raw.next) ? (raw.next as number) : 1
    return { slots, next: Math.max(next, 1, ...slots.map((s) => s.id + 1)) }
  } catch {
    return null
  }
}

/** A copy's name taken apart: "Trade City (Tide) 2" is "Trade City", marked, number 2. */
const COPY_NAME = new RegExp(`^(.+?)( \\((?:${Object.values(FACTION_NAMES).join('|')})\\))?(?: (\\d{1,3}))?$`, 'u')

export class BaseBlueprintCodec {
  private readonly storage: BlueprintStorage
  private readonly problems: BaseBlueprintCodecOptions['problems']
  /** Codes already read, so a list can be redrawn without reading them all again. */
  private readonly read = new Map<string, Blueprint | null>()

  constructor(options: BaseBlueprintCodecOptions = {}) {
    this.storage = (options.storage === undefined ? deviceStorage() : options.storage) ?? memoryStorage()
    this.problems = options.problems
  }

  /** Every design this version can read, oldest first. One it cannot read keeps its slot and stays stored. */
  list(): SavedBlueprint[] {
    return (this.load()?.slots ?? []).flatMap((s) => this.open(s) ?? [])
  }

  get(id: number): SavedBlueprint | null {
    return this.list().find((s) => s.id === id) ?? null
  }

  /** Keeps a design in a new slot, or in the slot `id` in place of what is there. Throws a RangeError for a broken layout. */
  save(name: string, layout: BlueprintLayout, id?: number): ShelfResult {
    const code = encodeBlueprint({ name, layout })
    let slot: Slot = { id: 0, code }
    const fault = this.write((shelf) => {
      if (id === undefined) {
        if (shelf.slots.length >= BLUEPRINT_SLOTS) return 'full'
        slot = { id: shelf.next++, code }
        shelf.slots.push(slot)
        return null
      }
      const old = shelf.slots.find((s) => s.id === id)
      if (!old) return 'missing'
      old.code = code
      slot = old
      return null
    })
    if (fault) return { ok: false, reason: fault }
    const saved = this.open(slot)
    if (!saved) throw new Error('A blueprint that cannot be read back')
    return { ok: true, saved, dropped: 0 }
  }

  rename(id: number, name: string): ShelfResult {
    const saved = this.get(id)
    return saved ? this.save(name, saved.layout, id) : { ok: false, reason: 'missing' }
  }

  remove(id: number): boolean {
    return this.write((shelf) => {
      const at = shelf.slots.findIndex((s) => s.id === id)
      if (at < 0) return 'missing'
      shelf.slots.splice(at, 1)
      return null
    }) === null
  }

  /** A copy in a new slot, for another faction, with another seed, or exactly as it is. */
  duplicate(id: number, change: { faction?: FactionId; seed?: number; name?: string } = {}): ShelfResult {
    const from = this.get(id)
    if (!from) return { ok: false, reason: 'missing' }
    const layout = cloneLayoutToFaction(from.layout, change.faction ?? from.layout.faction, change.seed)
    return this.save(change.name ?? this.copyName(from, layout.faction), layout)
  }

  /** The code to share, or null for no such design. */
  exportCode(id: number): string | null {
    return this.get(id)?.code ?? null
  }

  /** Reads a pasted code without keeping it, for a look before saving. */
  inspect(text: string): { ok: true; blueprint: Blueprint; dropped: number } | { ok: false; reason: CodeFault } {
    const got = decodeBlueprint(text)
    if (!got.ok) return got
    const { name, layout } = got.blueprint
    const bad = new Set(this.problems?.(layout).map((p) => p.id))
    if (bad.size === 0) return { ok: true, blueprint: got.blueprint, dropped: 0 }
    const pieces = layout.pieces.filter((p) => !bad.has(p.id))
    return { ok: true, blueprint: { name, layout: { ...layout, pieces } }, dropped: layout.pieces.length - pieces.length }
  }

  /** Reads a pasted code and keeps it in a new slot, remapped to `faction` if one is given. */
  importCode(text: string, faction?: FactionId): ShelfResult<ShelfFault | CodeFault> {
    const got = this.inspect(text)
    if (!got.ok) return got
    const { name, layout } = got.blueprint
    const kept = this.save(name, faction ? cloneLayoutToFaction(layout, faction) : layout)
    return kept.ok ? { ...kept, dropped: got.dropped } : kept
  }

  /** Lets go of what was read. The stored designs stay. */
  dispose(): void {
    this.read.clear()
  }

  private open(slot: Slot): SavedBlueprint | null {
    let b = this.read.get(slot.code)
    if (b === undefined) {
      const got = decodeBlueprint(slot.code)
      b = got.ok ? got.blueprint : null
      if (this.read.size >= BLUEPRINT_SLOTS * 4) this.read.clear()
      this.read.set(slot.code, b)
    }
    return b && { id: slot.id, code: slot.code, ...b }
  }

  private load(): Shelf | null {
    try {
      return parseShelf(this.storage.getItem(BLUEPRINT_STORE_KEY))
    } catch {
      return null
    }
  }

  /** Reads the shelf afresh each time, so two open tabs do not undo each other's saves. */
  private write(change: (shelf: Shelf) => ShelfFault | null): ShelfFault | null {
    const shelf = this.load()
    if (!shelf) return 'storage'
    const fault = change(shelf)
    if (fault) return fault
    try {
      this.storage.setItem(BLUEPRINT_STORE_KEY, JSON.stringify({ v: STORE_VERSION, next: shelf.next, slots: shelf.slots }))
      return null
    } catch {
      return 'storage'
    }
  }

  /** "Fortress (Tide)" for another faction, "Fortress 2" for the same one; the next number where that is taken. */
  private copyName(from: SavedBlueprint, faction: FactionId): string {
    const taken = new Set(this.list().map((s) => s.name))
    const [, stem = from.name, oldMark = '', number] = COPY_NAME.exec(from.name) ?? []
    const same = faction === from.layout.faction
    const mark = same ? oldMark : ` (${FACTION_NAMES[faction]})`
    // "District 9" for another faction is still District 9.
    const plain = !same && !oldMark && number ? `${stem} ${number}` : stem
    for (let n = same ? Number(number ?? 1) + 1 : 1; ; n++) {
      const end = `${mark}${n > 1 ? ` ${n}` : ''}`
      const name = [...plain].slice(0, BLUEPRINT.nameLength - end.length).join('').trimEnd() + end
      if (!taken.has(name)) return name
    }
  }
}
