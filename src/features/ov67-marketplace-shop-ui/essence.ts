// Buying Elemental Essence with gold (pure): the one resource the Marketplace took in and never gave out. As in its own
// trade.ts a trade gives back a new market, or the very same one when it is refused.
import type { Market } from '../../bases/city-expansion/marketplace-shop/index.ts'
import { earn, pay, vaultOf } from '../../bases/integration/stage2/rules.ts'

/** Gold for one. A siege pays six gold to one essence, and the merchants give 2 for it: dear, and no way to make a profit. */
export const ESSENCE_PRICE = 8

export type EssenceRefusal = 'unknown' | 'vault' | 'gold'

const roomFor = (m: Market): number => Math.max(0, vaultOf(m.profile).essence - m.profile.wallet.essence)

/** Why `n` cannot be bought now; null when they can. */
export function essenceRefusal(m: Market, n: number): EssenceRefusal | null {
  if (!Number.isSafeInteger(n) || n <= 0) return 'unknown'
  return n > roomFor(m) ? 'vault' : m.profile.wallet.gold < n * ESSENCE_PRICE ? 'gold' : null
}

/** How many could be bought at once: what the purse pays and the vault holds. */
export const mostEssence = (m: Market): number => Math.min(roomFor(m), Math.floor(m.profile.wallet.gold / ESSENCE_PRICE))

export function buyEssence(m: Market, n: number): Market {
  if (essenceRefusal(m, n)) return m
  const reason = `Market: ${n} Elemental Essence`
  const paid = pay(m.profile, { gold: n * ESSENCE_PRICE }, reason)
  return paid ? { ...m, profile: earn(paid, { gold: 0, essence: n }, reason).profile } : m
}
