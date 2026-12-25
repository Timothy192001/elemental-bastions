// Pays a raid's Coins into the one wallet (src/progression, which the shop spends from) and remembers how many raids have
// paid today, on this device.
import { readProgression, saveProgression } from '../../progression/store.ts'
import { PAY, payout, type Payout, type RaidScore } from './rules.ts'

export const LEDGER_KEY = 'eb_siege_victory_v1'

/** What the device would not store: kept until the page closes, so that the day's limit holds. */
let unsaved: { day: string; paid: number } | null = null

/** The player's own date. */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Coins paid on that day so far. Never throws. */
export function paidOn(day: string): number {
  let raw: unknown = unsaved
  try {
    raw ??= JSON.parse(localStorage.getItem(LEDGER_KEY) ?? 'null')
  } catch {
    /* no storage, or damaged: nothing paid yet */
  }
  const o = raw as { day?: unknown; paid?: unknown } | null
  if (o?.day !== day || typeof o.paid !== 'number' || !Number.isFinite(o.paid)) return 0
  return Math.min(PAY.day, Math.max(0, Math.floor(o.paid)))
}

/** Works out what this raid pays and pays it: call it once a raid. `purse`: the Coins there are now. */
export function settle(score: RaidScore, now = new Date()): Payout & { purse: number } {
  const day = dayOf(now)
  const today = paidOn(day)
  const pay = payout(score, today)
  // (read anew: another tab may have spent some)
  const p = readProgression()
  if (pay.total <= 0) return { ...pay, purse: p.coins }
  const next = { day, paid: today + pay.total }
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(next))
    unsaved = null
  } catch {
    unsaved = next
  }
  saveProgression({ ...p, coins: p.coins + pay.total })
  return { ...pay, purse: p.coins + pay.total }
}
