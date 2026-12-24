// What can change hands (pure): looks from the shop's catalog, and gold and essence once trading them is opened.
import { CATALOG, itemOf, type ShopItem } from '../../../shop/catalog.ts'
import type { Resources } from '../../core/index.ts'

/** What somebody holds, or puts on the table. A look is owned once or not at all, as in the shop. */
export interface Goods {
  readonly looks: readonly string[]
  readonly resources: Readonly<Resources>
}

export const NOTHING: Goods = { looks: [], resources: { gold: 0, essence: 0 } }

/** Rough worth in Coins, only for the "this looks uneven" warning. */
export const WORTH = { coins: 1, shards: 25, gold: 1, essence: 5 }

export const lookOf = (id: unknown): ShopItem | null => itemOf(id)

export const isNothing = (g: Goods): boolean => !g.looks.length && !g.resources.gold && !g.resources.essence

export function worthOf(g: Goods): number {
  let sum = g.resources.gold * WORTH.gold + g.resources.essence * WORTH.essence
  for (const id of g.looks) {
    const i = lookOf(id)
    if (i) sum += i.price * WORTH[i.money]
  }
  return sum
}

export function addGoods(a: Goods, b: Goods): Goods {
  return {
    looks: [...new Set([...a.looks, ...b.looks])],
    resources: { gold: a.resources.gold + b.resources.gold, essence: a.resources.essence + b.resources.essence },
  }
}

/** Whole, not negative, and nothing else. */
export function isResources(v: unknown): v is Resources {
  const r = v as Resources | null
  return !!r && [r.gold, r.essence].every((n) => Number.isSafeInteger(n) && n >= 0)
}

/** Whatever was stored or sent, made safe: known looks, each once, and whole amounts. */
export function normalizeGoods(raw: unknown): Goods {
  const o = (raw ?? {}) as { looks?: unknown; resources?: unknown }
  const has: unknown[] = Array.isArray(o.looks) ? o.looks : []
  return {
    looks: CATALOG.filter((i) => has.includes(i.id)).map((i) => i.id),
    resources: isResources(o.resources) ? { gold: o.resources.gold, essence: o.resources.essence } : NOTHING.resources,
  }
}
