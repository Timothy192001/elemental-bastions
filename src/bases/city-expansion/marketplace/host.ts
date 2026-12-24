// How the Marketplace reaches the player's purse and save. It keeps nothing itself: it reads, trades (market.ts) and
// hands back what is to be stored. Pure.

import type { Resources } from '../../core/index.ts'
import type { Wallet } from '../../economy/wallet/index.ts'
import type { ShardPurse } from '../../progression/cosmetics/index.ts'
import type { MarketReceipt, MarketState } from './market.ts'

export interface MarketHolding {
  readonly wallet: Wallet
  /** null: this player has not been to a market yet. */
  readonly market: MarketState | null
}

export interface MarketHost {
  /** What the player has now, Shards included. `caps`: what the base's stores hold (left out: no limit). */
  read(): MarketHolding & { readonly caps?: Readonly<Partial<Resources>> }
  /** Store both, or neither and return false: the trade then never happened. `receipt` is null when only the hung
   *  banner changed. */
  commit(next: { readonly wallet: Wallet; readonly market: MarketState }, receipt: MarketReceipt | null): boolean
  /** ms; the device's clock by default. */
  now?(): number
}

/** A host for a game whose Shards live in another purse than its gold and essence (the shop's `shopPurse`). A wallet
 *  given to `write` always has 0 Shards, and a purchase that one side will not store is taken back on the other. */
export function purseHost(o: {
  read: MarketHost['read']
  write: MarketHost['commit']
  shards: ShardPurse
  now?: () => number
}): MarketHost {
  return {
    read: () => {
      const held = o.read()
      return { ...held, wallet: { ...held.wallet, shards: o.shards.shards() } }
    },
    commit(next, receipt) {
      const by = next.wallet.shards - o.shards.shards()
      if (by !== 0 && !o.shards.change(by)) return false
      if (o.write({ ...next, wallet: { ...next.wallet, shards: 0 } }, receipt)) return true
      if (by !== 0) o.shards.change(-by)
      return false
    },
    now: o.now,
  }
}
