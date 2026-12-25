// What is chosen and how many purses were paid today (localStorage `elemental-bases-arena-modifiers-v1`).
import { readProgression, saveProgression } from '../../progression/store.ts'
import { PURSE, payout, tidy, type ModifierId, type Payout } from './rules.ts'

export const KEY = 'elemental-bases-arena-modifiers-v1'

export interface Saved { on: ModifierId[]; day: string; paid: number }

export function normalize(v: unknown): Saved {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const paid = typeof o.paid === 'number' && Number.isFinite(o.paid) ? Math.max(0, Math.floor(o.paid)) : 0
  return { on: tidy(o.on), day: typeof o.day === 'string' ? o.day : '', paid }
}

let kept: Saved | null = null

export function read(): Saved {
  try {
    const s = localStorage.getItem(KEY)
    if (s || !kept) kept = normalize(s ? JSON.parse(s) : null)
  } catch {
    kept ??= normalize(null)
  }
  return kept
}

function write(s: Saved): void {
  kept = s
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* private mode: until the page is closed */
  }
}

/** The player's own day. */
const today = (): string => new Date().toDateString()

export const choose = (on: readonly ModifierId[]): void => write({ ...read(), on: tidy(on) })

export const pursesLeft = (day = today()): number => {
  const s = read()
  return s.day === day ? Math.max(0, PURSE.perDay - s.paid) : PURSE.perDay
}

/** Pays a duel out into the Mastery Coins. Null: today's purses are spent. */
export function pay(on: readonly ModifierId[], won: boolean, rounds: number, earned: number, day = today()): (Payout & { total: number }) | null {
  if (pursesLeft(day) <= 0) return null
  const got = payout(on, won, rounds, earned)
  const s = read()
  write({ ...s, day, paid: s.day === day ? s.paid + 1 : 1 })
  const p = readProgression()
  const total = p.coins + got.coins
  saveProgression({ ...p, coins: total })
  return { ...got, total }
}
