// The player's own bases: up to five, kept on this device, one of them the base that is defended. The rules are pure;
// only `read` and `write` touch storage. Every change reads the stored bases first, so two open tabs do not undo each
// other's work.
import type { BaseLayout } from './baseLayout.ts'
import { packLayout, unpackLayout } from './baseLayout.ts'

export const BASE_SLOTS_KEY = 'elemental-bases-presets-v1'
export const MAX_BASES = 5
export const NAME_MAX = 24
const STORE_VERSION = 1
/** What an exported file calls itself. */
const FILE_FORMAT = 'elemental-bases-designs'
/** Longer than any five bases can be; anything beyond is not worth parsing. */
const IMPORT_MAX = 400_000

export interface SavedBase {
  readonly id: string
  readonly name: string
  /** The blueprint it began as, if any. */
  readonly from: string | null
  readonly layout: BaseLayout
}

export interface BaseSlots {
  readonly bases: readonly SavedBase[]
  /** The base that is defended; null only while there is none. */
  readonly active: string | null
  /** Goes up with every base made, so an id is never used twice. */
  readonly next: number
}

export type SlotRefusal =
  /** All five slots are taken. */
  | 'full'
  | 'missing'
  /** No letters left in the name. */
  | 'name'
  /** Not an export of bases. */
  | 'unreadable'
  /** A newer version of the game wrote the stored bases: they are left alone. */
  | 'newer'

export type SlotResult = { ok: true; base: SavedBase } | { ok: false; reason: SlotRefusal }

export interface ImportResult {
  added: readonly SavedBase[]
  /** Sound bases there was no free slot for. */
  noRoom: number
  /** Pieces left out because they could not stand where the file put them. */
  dropped: number
}

/** The part of `localStorage` the store uses. */
export type SlotStorage = Pick<Storage, 'getItem' | 'setItem'>

export interface BaseSlotStore {
  slots(): BaseSlots
  get(id: string): SavedBase | null
  active(): SavedBase | null
  /** False once the device would not store the last change: it then lasts until the page closes. */
  readonly persisted: boolean
  /** A new base from a layout. The first one is defended at once. */
  create(layout: BaseLayout, name: string, from?: string | null): SlotResult
  save(id: string, change: { layout?: BaseLayout; name?: string }): SlotResult
  rename(id: string, name: string): SlotResult
  duplicate(id: string): SlotResult
  /** The base next to a defended one takes over from it. */
  remove(id: string): SlotResult
  setActive(id: string): SlotResult
  /** One base, or all of them, as text for a file or a message. */
  export(id?: string): string
  import(text: string): ({ ok: true } & ImportResult) | { ok: false; reason: SlotRefusal }
  /** Told after every change, here or in another tab. Returns how to stop. */
  onChange(listener: () => void): () => void
  dispose(): void
}

/** One line, no control characters, no longer than a card has room for. Empty if nothing is left. */
export function tidyName(name: string): string {
  return [...name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim()
}

/** `name`, or `name 2`, `name 3` ... while another base has it. */
export function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name
  const stem = name.replace(/ \d+$/, '')
  for (let n = 2; ; n++) {
    const tail = ` ${n}`
    const next = [...stem].slice(0, NAME_MAX - tail.length).join('').trimEnd() + tail
    if (!taken.includes(next)) return next
  }
}

const NONE: BaseSlots = { bases: [], active: null, next: 1 }

type Raw = Record<string, unknown>
const record = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null)
const text = (v: unknown): string => (typeof v === 'string' ? v : '')

function parse(json: string): unknown {
  try {
    return JSON.parse(json)
  } catch {
    return null
  }
}

const packBase = (b: SavedBase): Raw => ({ name: b.name, from: b.from, layout: packLayout(b.layout) })

function readBase(raw: unknown): { name: string; from: string | null; layout: BaseLayout; dropped: number } | null {
  const r = record(raw)
  const read = r && unpackLayout(r.layout)
  if (!r || !read) return null
  const from = text(r.from)
  return { name: tidyName(text(r.name)) || 'Base', from: /^[a-z0-9-]{1,40}$/.test(from) ? from : null, ...read }
}

/** Stored text made safe: broken bases are left out. 'newer' if a later version of the game wrote it. */
export function readSlots(json: string | null): BaseSlots | 'newer' {
  const raw = json ? record(parse(json)) : null
  if (!raw) return NONE
  if (typeof raw.v === 'number' && raw.v > STORE_VERSION) return 'newer'
  const bases: SavedBase[] = []
  let next = 1
  for (const entry of Array.isArray(raw.bases) ? (raw.bases as unknown[]) : []) {
    const base = readBase(entry)
    const id = text(record(entry)?.id)
    const n = Number(/^base-(\d{1,9})$/.exec(id)?.[1])
    if (!base || !n || bases.length >= MAX_BASES || bases.some((b) => b.id === id)) continue
    bases.push({ id, name: base.name, from: base.from, layout: base.layout })
    next = Math.max(next, n + 1)
  }
  if (typeof raw.next === 'number' && Number.isSafeInteger(raw.next) && raw.next < 1e9) next = Math.max(next, raw.next)
  const active = bases.find((b) => b.id === raw.active) ?? bases[0]
  return { bases, active: active?.id ?? null, next }
}

export function writeSlots(slots: BaseSlots): string {
  return JSON.stringify({
    v: STORE_VERSION, active: slots.active, next: slots.next,
    bases: slots.bases.map((b) => ({ id: b.id, ...packBase(b) })),
  })
}

/** The device's own storage; null where a page may not have any. */
function deviceStorage(): SlotStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function createBaseSlotStore(storage: SlotStorage | null = deviceStorage()): BaseSlotStore {
  /** The last text that was read, and what it says: reading five bases anew each time would be waste. */
  let seen: { text: string | null; slots: BaseSlots | 'newer' } = { text: null, slots: NONE }
  /** Set while the device refuses to store: the bases as they are in this page. */
  let unsaved: string | null = null
  const listeners = new Set<() => void>()

  function read(): BaseSlots | 'newer' {
    let stored = unsaved
    if (stored === null) {
      try {
        stored = storage?.getItem(BASE_SLOTS_KEY) ?? null
      } catch {
        /* storage is shut: nothing is kept there */
      }
    }
    if (stored !== seen.text) seen = { text: stored, slots: readSlots(stored) }
    return seen.slots
  }

  function write(slots: BaseSlots): void {
    const out = writeSlots(slots)
    try {
      if (!storage) throw new Error('no storage')
      storage.setItem(BASE_SLOTS_KEY, out)
      unsaved = null
    } catch {
      unsaved = out
    }
    for (const l of [...listeners]) l()
  }

  const now = (): BaseSlots => {
    const slots = read()
    return slots === 'newer' ? NONE : slots
  }

  const no = (reason: SlotRefusal): { ok: false; reason: SlotRefusal } => ({ ok: false, reason })

  /** One change to one base that is there. */
  function change(id: string, make: (base: SavedBase, slots: BaseSlots) => { slots: BaseSlots; base: SavedBase } | SlotRefusal): SlotResult {
    const slots = read()
    if (slots === 'newer') return no('newer')
    const base = slots.bases.find((b) => b.id === id)
    if (!base) return no('missing')
    const made = make(base, slots)
    if (typeof made === 'string') return no(made)
    write(made.slots)
    return { ok: true, base: made.base }
  }

  function add(layout: BaseLayout, name: string, from: string | null): SlotResult {
    const slots = read()
    if (slots === 'newer') return no('newer')
    if (slots.bases.length >= MAX_BASES) return no('full')
    const tidy = tidyName(name)
    if (!tidy) return no('name')
    const base: SavedBase = { id: `base-${slots.next}`, name: freeName(tidy, slots.bases.map((b) => b.name)), from, layout }
    write({ bases: [...slots.bases, base], active: slots.active ?? base.id, next: slots.next + 1 })
    return { ok: true, base }
  }

  function save(id: string, to: { layout?: BaseLayout; name?: string }): SlotResult {
    return change(id, (old, slots) => {
      const name = to.name === undefined ? old.name : tidyName(to.name)
      if (!name) return 'name'
      const others = slots.bases.filter((b) => b.id !== id).map((b) => b.name)
      const base: SavedBase = { ...old, layout: to.layout ?? old.layout, name: freeName(name, others) }
      return { base, slots: { ...slots, bases: slots.bases.map((b) => (b.id === id ? base : b)) } }
    })
  }

  const onStorage = (e: StorageEvent): void => {
    if (e.key === BASE_SLOTS_KEY || e.key === null) for (const l of [...listeners]) l()
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)

  return {
    slots: now,
    get: (id) => now().bases.find((b) => b.id === id) ?? null,
    active() {
      const s = now()
      return s.bases.find((b) => b.id === s.active) ?? null
    },
    get persisted() {
      return unsaved === null
    },
    create: (layout, name, from = null) => add(layout, name, from),
    save,
    rename: (id, name) => save(id, { name }),
    duplicate(id) {
      if (read() === 'newer') return no('newer')
      const base = now().bases.find((b) => b.id === id)
      return base ? add(base.layout, base.name, base.from) : no('missing')
    },
    remove: (id) =>
      change(id, (base, slots) => {
        const at = slots.bases.indexOf(base)
        const bases = slots.bases.filter((b) => b !== base)
        const heir = bases[Math.min(at, bases.length - 1)]?.id ?? null
        return { base, slots: { ...slots, bases, active: slots.active === id ? heir : slots.active } }
      }),
    setActive: (id) => change(id, (base, slots) => ({ base, slots: { ...slots, active: id } })),
    export(id) {
      const { bases } = now()
      const out = id === undefined ? bases : bases.filter((b) => b.id === id)
      return JSON.stringify({ format: FILE_FORMAT, v: STORE_VERSION, bases: out.map(packBase) })
    },
    import(file) {
      const slots = read()
      if (slots === 'newer') return no('newer')
      const raw = file.length <= IMPORT_MAX ? record(parse(file)) : null
      if (!raw) return no('unreadable')
      if (typeof raw.v === 'number' && raw.v > STORE_VERSION) return no('newer')
      // An export of ours, or one bare layout as the base builder keeps it.
      const entries: unknown[] = raw.format === FILE_FORMAT && Array.isArray(raw.bases) ? raw.bases : [{ name: 'Imported Base', layout: raw }]
      const bases = [...slots.bases]
      const added: SavedBase[] = []
      let { next } = slots
      let noRoom = 0
      let dropped = 0
      for (const entry of entries) {
        const read = readBase(entry)
        if (!read) continue
        if (bases.length >= MAX_BASES) {
          noRoom++
          continue
        }
        dropped += read.dropped
        // Whoever wrote the file did not pay for its pieces: none of them may be sold for gold.
        const layout: BaseLayout = { ...read.layout, pieces: read.layout.pieces.map((p) => ({ ...p, gift: true as const })) }
        const base: SavedBase = { id: `base-${next++}`, name: freeName(read.name, bases.map((b) => b.name)), from: read.from, layout }
        bases.push(base)
        added.push(base)
      }
      if (!added.length) return no(noRoom ? 'full' : 'unreadable')
      write({ bases, active: slots.active ?? added[0].id, next })
      return { ok: true, added, noRoom, dropped }
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      listeners.clear()
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
    },
  }
}
