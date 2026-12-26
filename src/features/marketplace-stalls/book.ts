// What the player has bought at the stall today, and what is in their pouch (localStorage, one key). Pure but for the
// store it is handed; in private mode it lasts until the page is closed.
import { FEAST, SUPPLIES, type FestId } from './stock.ts'

export const BOOK_KEY = 'elemental-bases-daily-stall-v1'
/** The most of one thing the pouch holds. */
export const POUCH = 30

export type Store = Pick<Storage, 'getItem' | 'setItem'>

export interface Page {
  v: 1
  /** the local date `bought` is for */
  day: string
  /** how many of a ware were bought on that day */
  bought: Readonly<Record<string, number>>
  pouch: Readonly<Partial<Record<FestId, number>>>
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const whole = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, Math.floor(v))) : 0)

/** Whatever was stored, made safe: only wares there are, as many as there can be. */
export function normalizePage(raw: unknown): Page {
  const o = record(raw)
  const bought = record(o.bought)
  const pouch = record(o.pouch)
  const some = (list: [string, number][]): Record<string, number> => Object.fromEntries(list.filter(([, n]) => n > 0))
  return {
    v: 1, day: typeof o.day === 'string' ? o.day : '',
    bought: some([...SUPPLIES, ...FEAST].map((w) => [w.id, whole(bought[w.id], w.limit)])),
    pouch: some(FEAST.map((w) => [w.id, whole(pouch[w.id], POUCH)])),
  }
}

export class Book {
  private readonly store: Store | null
  private last: Page = normalizePage(null)
  /** The device had no room for `last`: what is stored is older, and must not take its place. */
  private unsaved = false

  constructor(store: Store | null) {
    this.store = store
  }

  /** Read again each time, for another tab may have bought something. A new day starts with nothing bought. */
  read(day: string): Page {
    if (this.unsaved) this.write(this.last)
    try {
      const s = this.unsaved ? null : this.store?.getItem(BOOK_KEY)
      if (s) this.last = normalizePage(JSON.parse(s))
    } catch {
      /* damaged, or no storage: what is known here */
    }
    return this.last.day === day ? this.last : { ...this.last, day, bought: {} }
  }

  write(p: Page): void {
    this.last = p
    try {
      this.store?.setItem(BOOK_KEY, JSON.stringify(p))
      this.unsaved = false
    } catch {
      this.unsaved = true // (private mode, or full: tried again at the next look)
    }
  }
}
