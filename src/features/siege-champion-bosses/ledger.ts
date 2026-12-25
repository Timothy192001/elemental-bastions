// Pays a bounty into the one wallet (src/progression) and remembers, on this device, how much has been paid today.
import { readProgression, saveProgression } from '../../progression/store.ts'
import { readShop } from '../../shop/store.ts'
import { CHAMPIONS, bountyOf, type Rank } from './rules.ts'

export const LEDGER_KEY = 'eb_siege_champions_v1'

/** What the device would not store: kept until the page closes, so that the day's limit holds. */
let unsaved: { day: string; paid: number } | null = null

/** The player's own date. */
const dayOf = (d: Date): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`

export function paidToday(now = new Date()): number {
  let raw: unknown = unsaved
  try {
    raw ??= JSON.parse(localStorage.getItem(LEDGER_KEY) ?? 'null')
  } catch {
    /* no storage, or damaged: nothing paid yet */
  }
  const o = raw as { day?: unknown; paid?: unknown } | null
  if (o?.day !== dayOf(now) || typeof o.paid !== 'number' || !Number.isFinite(o.paid)) return 0
  return Math.min(CHAMPIONS.day, Math.max(0, Math.floor(o.paid)))
}

/** Pays for one fall; returns the Coins it was. */
export function payBounty(rank: Rank, now = new Date()): number {
  const today = paidToday(now)
  const coins = bountyOf(rank, today)
  if (coins <= 0) return 0
  const next = { day: dayOf(now), paid: today + coins }
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(next))
    unsaved = null
  } catch {
    unsaved = next
  }
  readShop() // (an old shop purse is joined to the Coins by it)
  const p = readProgression() // (read anew: another tab may have spent some)
  saveProgression({ ...p, coins: p.coins + coins })
  return coins
}
