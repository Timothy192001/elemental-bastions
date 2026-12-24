// Where the Marketplace keeps things. Gold, essence, levels and looks are the base's own profile (`stage2/profile.ts`);
// only the store room is new: localStorage `elemental-bases-market-v1`. A trade touches both, so `commit` stores the two
// together or puts everything back: nobody pays for goods that are gone after a reload.
import { loadProfile, saveProfile } from '../../integration/stage2/profile.ts'
import { settleTime } from '../../integration/stage2/rules.ts'
import { goodOf } from './shopCatalog.ts'
import { normalizeStock, type Market, type Stock } from './trade.ts'

export const MARKET_KEY = 'elemental-bases-market-v1'
export const MARKET_VERSION = 1

/** Never throws, never writes. */
export function loadStock(): Stock {
  try {
    const raw = JSON.parse(localStorage.getItem(MARKET_KEY) ?? 'null') as { stock?: unknown } | null
    return normalizeStock(raw?.stock)
  } catch {
    return normalizeStock(null) // no storage, or damaged
  }
}

/** False if the device would not take it. */
export function saveStock(stock: Stock): boolean {
  try {
    localStorage.setItem(MARKET_KEY, JSON.stringify({ version: MARKET_VERSION, stock }))
    return true
  } catch {
    return false
  }
}

/** As it is now: read before every trade, so another open page's trade is never undone. The camps have trained up to
 *  now, so a faster training ground only counts from here on. */
export function readMarket(now = Date.now()): Market {
  return { profile: settleTime(loadProfile(now), now), stock: loadStock() }
}

/** Store a trade whole. False, and all as it was, if the device would not take it. */
export function commit(was: Market, next: Market): boolean {
  if (next.stock !== was.stock && !saveStock(next.stock)) return false
  if (saveProfile(next.profile)) return true
  if (next.stock !== was.stock) saveStock(was.stock)
  saveProfile(was.profile)
  return false
}

/** For the wall cannons: take up to `n` shots (or loads) out of the store room; how many there were to take. */
export function takeGoods(id: string, n: number): number {
  const g = goodOf(id)
  if (!g || !Number.isSafeInteger(n) || n <= 0) return 0
  const stock = loadStock()
  const took = Math.min(n, stock[g.id])
  return took && saveStock({ ...stock, [g.id]: stock[g.id] - took }) ? took : 0
}
