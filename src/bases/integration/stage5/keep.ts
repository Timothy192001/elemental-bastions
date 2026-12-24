// What Stage 5 keeps on this device: the player's secret for other players (identity.ts), which trades have been put
// down, and the paid live duels of the day. Reading it back is pure; the two at the bottom are the only I/O.
import { normalizeLedger, type LiveLedger } from '../../social/arena-live/index.ts'
import { tradeInShop } from '../../social/trading/index.ts'
import { normalizeShop, type ShopState } from '../../../shop/economy.ts'
import { isSecret, makeSecret } from './identity.ts'
import type { Receipt } from './protocol.ts'

export const SOCIAL_KEY = 'elemental-bases-social-v1'
/** Ids of finished trades that are remembered, so that none is put down twice. */
const TRADES = 200

export interface SocialSave {
  secret: string
  trades: readonly string[]
  arena: LiveLedger
}

export function normalizeSocial(v: unknown): SocialSave {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Partial<SocialSave>
  return {
    secret: isSecret(o.secret) ? o.secret : makeSecret(),
    trades: Array.isArray(o.trades) ? o.trades.filter((x) => typeof x === 'string').slice(-TRADES) : [],
    arena: normalizeLedger(o.arena),
  }
}

/** The shop and the list after these trades, each counted once. */
export function bookTrades(shop: ShopState, done: readonly string[], trades: readonly Receipt[]): { shop: ShopState; done: readonly string[] } {
  let next = shop
  const ids = [...done]
  for (const t of trades) {
    if (ids.includes(t.id)) continue
    next = tradeInShop(next, t.gave, t.got)
    ids.push(t.id)
  }
  return { shop: next, done: ids.slice(-TRADES) }
}

/** The shop as it is stored, or null when this device keeps nothing. */
export function storedShop(text: string | null): ShopState {
  try {
    return normalizeShop(text ? JSON.parse(text) : null)
  } catch {
    return normalizeShop(null)
  }
}

let unsaved: SocialSave | null = null

/** Never throws. The first time it makes the secret and stores it. */
export function loadSocial(): SocialSave {
  if (unsaved) return unsaved
  let text: string | null = null
  let stored: unknown = null
  try {
    text = localStorage.getItem(SOCIAL_KEY)
    stored = JSON.parse(text ?? 'null')
  } catch {
    /* no storage, or damaged: a new secret */
  }
  const s = normalizeSocial(stored)
  if ((stored as Partial<SocialSave> | null)?.secret !== s.secret) saveSocial(s)
  return s
}

/** False if the device would not take it; it then lasts until the page closes. */
export function saveSocial(s: SocialSave): boolean {
  try {
    localStorage.setItem(SOCIAL_KEY, JSON.stringify(s))
    unsaved = null
  } catch {
    unsaved = s
  }
  return unsaved === null
}
