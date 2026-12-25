// Which pages this player has found (localStorage, one key), and the Coins for a new one: each page pays once.
import { PAGES, REWARD, pagesOf, type Page } from './lore.ts'

export const BOOK_KEY = 'elemental-bases-chronicle-v1'
export type Store = Pick<Storage, 'getItem' | 'setItem'>

/** Whatever was stored, made safe: only pages there are, each once. */
export function normalizeFound(raw: unknown): Set<string> {
  const list = raw && typeof raw === 'object' ? (raw as { found?: unknown }).found : null
  return new Set(Array.isArray(list) ? PAGES.filter((p) => list.includes(p.id)).map((p) => p.id) : [])
}

export interface Claim {
  /** Coins paid; 0 when there were none to pay */
  coins: number
  /** it was the last one of its chapter */
  chapter: boolean
  /** the device could not keep it, so nothing was paid */
  failed?: true
}

export class Book {
  private readonly store: Store | null
  private readonly pay: (coins: number) => void
  private last: Set<string> = new Set()

  constructor(store: Store | null, pay: (coins: number) => void) {
    this.store = store
    this.pay = pay
  }

  /** Read again each time, for another tab may have found some. */
  read(): ReadonlySet<string> {
    try {
      const s = this.store?.getItem(BOOK_KEY)
      this.last = normalizeFound(s ? JSON.parse(s) : null)
    } catch {
      /* damaged, or no storage: what is known here */
    }
    return this.last
  }

  /** Kept first and paid after: a page that could not be kept would pay again on the next visit. */
  claim(page: Page): Claim {
    const was = this.read()
    if (was.has(page.id)) return { coins: 0, chapter: false }
    const found = new Set(was).add(page.id)
    try {
      if (!this.store) throw new Error('no storage')
      this.store.setItem(BOOK_KEY, JSON.stringify({ v: 1, found: [...found] }))
    } catch {
      return { coins: 0, chapter: false, failed: true }
    }
    this.last = found
    const chapter = pagesOf(page.faction).every((p) => found.has(p.id))
    const coins = REWARD.page + (chapter ? REWARD.chapter : 0)
    this.pay(coins)
    return { coins, chapter }
  }
}
