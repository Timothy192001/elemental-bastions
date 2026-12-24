// Between the shop's state and a trade (pure).
import { productOf } from '../../../shop/catalog.ts'
import { normalizeShop, type ShopState } from '../../../shop/economy.ts'
import { lookOf, type Goods } from './goods.ts'
import type { Resources } from '../../core/index.ts'

/** Looks that came with a purchase. They stay with the buyer: "restore purchases" would hand them out a second time. */
export function boughtLooks(s: ShopState): string[] {
  // (a receipt is kept as `product:receipt`)
  return s.receipts.flatMap((r) => productOf(r.slice(0, r.indexOf(':')))?.items ?? [])
}

/** What a player can bring to a trade. */
export function goodsFromShop(s: ShopState, resources: Resources = { gold: 0, essence: 0 }): Goods {
  const kept = boughtLooks(s)
  return { looks: s.owned.filter((id) => !kept.includes(id)), resources: { ...resources } }
}

/** The shop after a finished trade: what was given is gone and taken off. The same state if the trade does not fit it,
 *  so the same trade is never booked twice. */
export function tradeInShop(s: ShopState, gave: readonly string[], got: readonly string[]): ShopState {
  const { looks } = goodsFromShop(s)
  if (!gave.length && !got.length) return s
  if (gave.some((id) => !looks.includes(id)) || got.some((id) => !lookOf(id) || s.owned.includes(id))) return s
  return normalizeShop({ ...s, owned: [...s.owned.filter((id) => !gave.includes(id)), ...got] })
}
