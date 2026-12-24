// Buying from a caravan (pure): whole or not at all. Every change gives back a new state and wallet; storing them is the
// host's job (`TradeHost`).
import type { FactionId, Resources } from '../../core/index.ts'
import { MAX_BALANCE, credit, spend, type Wallet } from '../../economy/wallet/index.ts'
import { dealPrice, getDailyDeals, isOpen, type BulkDeal, type PriceTag } from './deals.ts'
import { GOODS, type GoodId } from './goods.ts'
import { EXCHANGE, dayOf, essencePrice } from './prices.ts'

export const TRADE_VERSION = 1
/** Receipts, and days of purchases, that are kept. */
const KEPT = { receipts: 20, days: 8 }

export interface CaravanReceipt {
  readonly seq: number
  /** ms */
  readonly at: number
  readonly kind: 'deal' | 'exchange'
  /** A deal's id, or 'exchange'. */
  readonly item: string
  readonly name: string
  readonly gold: number
  readonly essence: number
  /** What the host puts into the player's pack (nothing for essence: that is in the wallet already). */
  readonly goods: readonly { readonly id: Exclude<GoodId, 'essence'>; readonly qty: number }[]
}

/** Plain JSON: what a save keeps of the caravans. */
export interface CaravanTrade {
  readonly version: number
  readonly faction: FactionId
  readonly seed: number
  /** Bundles bought, by deal id. Ids hold their day: turning the clock back brings nothing back. */
  readonly bought: Readonly<Record<string, number>>
  /** Essence weighed out, by day. */
  readonly weighed: Readonly<Record<string, number>>
  readonly history: readonly CaravanReceipt[]
}

export interface TradeHost {
  /** What the player has now. `caps`: what the base's stores hold (left out: no limit). `trade`: null the first time. */
  read(): { readonly wallet: Wallet; readonly trade: CaravanTrade | null; readonly caps?: Readonly<Partial<Resources>> }
  /** Store both and put `receipt.goods` into the pack, or do none of it and return false: then nothing was bought. */
  commit(next: { readonly wallet: Wallet; readonly trade: CaravanTrade }, receipt: CaravanReceipt): boolean
}

export type CaravanError =
  | { readonly reason: 'unknown' | 'closed' | 'sold-out' | 'price-changed' | 'bad-amount' | 'no-caravan' | 'not-stored' }
  | { readonly reason: 'daily-limit'; readonly left: number }
  | { readonly reason: 'funds'; readonly missing: number }
  | { readonly reason: 'no-room'; readonly room: number }

export type CaravanResult =
  | { readonly ok: true; readonly wallet: Wallet; readonly trade: CaravanTrade; readonly receipt: CaravanReceipt }
  | { readonly ok: false; readonly error: CaravanError }

export interface CaravanDesk {
  readonly trade: CaravanTrade
  readonly wallet: Wallet
  /** ms */
  readonly now: number
  readonly caps?: Readonly<Partial<Resources>>
  /** Whose caravan is in town. */
  readonly visitor?: FactionId | null
}

export const newTrade = (faction: FactionId, seed: number): CaravanTrade =>
  ({ version: TRADE_VERSION, faction, seed: seed >>> 0, bought: {}, weighed: {}, history: [] })

const count = (r: Readonly<Record<string, number>>, id: string): number => (Object.hasOwn(r, id) ? r[id] : 0)
const refuse = (error: CaravanError): CaravanResult => ({ ok: false, error })

export interface DealOffer extends BulkDeal, PriceTag {
  readonly open: boolean
  /** Bundles left. */
  readonly left: number
}

/** The day's deals with what each costs this player now. */
export function offersAt(t: CaravanTrade, now: number, visitor?: FactionId | null): DealOffer[] {
  return getDailyDeals(t.faction, t.seed, now).map((d) => {
    const bought = count(t.bought, d.id)
    return { ...d, ...dealPrice(t.faction, t.seed, d, now, bought, visitor), open: isOpen(d, now), left: Math.max(0, d.bundles - bought) }
  })
}

/** Only the newest days stay. */
function trimmed(r: Readonly<Record<string, number>>, dayOfKey: (k: string) => number, today: number): Record<string, number> {
  return Object.fromEntries(Object.entries(r).filter(([k]) => dayOfKey(k) > today - KEPT.days))
}
const dealDay = (id: string): number => Number(/^d(\d+)-/.exec(id)?.[1] ?? -1)

function settle(desk: CaravanDesk, gold: number, essence: number, what: Pick<CaravanReceipt, 'kind' | 'item' | 'name' | 'goods'>, change: Partial<CaravanTrade>): CaravanResult {
  const paid = spend(desk.wallet, { gold }, `Caravan: ${what.name}`)
  if (!paid.ok) return refuse(paid.error === 'insufficient-funds' ? { reason: 'funds', missing: paid.missing.gold } : { reason: 'unknown' })
  let { wallet } = paid
  if (essence > 0) {
    // (nobody pays for what the stores would spill)
    const room = Math.max(0, Math.min(MAX_BALANCE, desk.caps?.essence ?? MAX_BALANCE) - wallet.essence)
    if (essence > room) return refuse({ reason: 'no-room', room })
    // (the base's real stores were looked at just now: the wallet's own cap is set past them)
    const got = credit(wallet, { essence }, `Caravan: ${what.name}`, 1e7)
    if (!got.ok || got.added.essence !== essence) return refuse({ reason: 'no-room', room })
    wallet = got.wallet
  }
  const receipt: CaravanReceipt = { seq: (desk.trade.history.at(-1)?.seq ?? 0) + 1, at: desk.now, gold, essence, ...what }
  const history = [...desk.trade.history, receipt].slice(-KEPT.receipts)
  return { ok: true, wallet, receipt, trade: { ...desk.trade, ...change, history } }
}

/** Buy one bundle. `expect`: the price the player was shown; if it is another by now, nothing happens. */
export function buyDeal(desk: CaravanDesk, dealId: string, expect?: number): CaravanResult {
  const { trade, now } = desk
  const d = offersAt(trade, now, desk.visitor).find((x) => x.id === dealId)
  if (!d) return refuse({ reason: 'unknown' })
  if (!d.open) return refuse({ reason: 'closed' })
  if (d.left < 1) return refuse({ reason: 'sold-out' })
  if (expect !== undefined && expect !== d.gold) return refuse({ reason: 'price-changed' })
  const goods = d.good === 'essence' ? [] : [{ id: d.good, qty: d.qty }]
  const bought = { ...trimmed(trade.bought, dealDay, dayOf(now)), [d.id]: count(trade.bought, d.id) + 1 }
  return settle(desk, d.gold, d.good === 'essence' ? d.qty : 0, { kind: 'deal', item: d.id, name: d.name, goods }, { bought })
}

export interface ExchangeQuote {
  readonly essence: number
  readonly gold: number
  /** Essence that can still be had today. */
  readonly left: number
}

export function exchangeQuote(t: CaravanTrade, essence: number, now: number, visitor?: FactionId | null): ExchangeQuote | null {
  if (!Number.isSafeInteger(essence) || essence < EXCHANGE.step || essence > EXCHANGE.daily || essence % EXCHANGE.step) return null
  const taken = count(t.weighed, String(dayOf(now)))
  return { essence, gold: essencePrice(t.faction, t.seed, now, essence, taken, visitor), left: Math.max(0, EXCHANGE.daily - taken) }
}

/** Turn Base Gold into `essence` (a multiple of `EXCHANGE.step`). */
export function exchangeGold(desk: CaravanDesk, essence: number, expect?: number): CaravanResult {
  const q = exchangeQuote(desk.trade, essence, desk.now, desk.visitor)
  if (!q) return refuse({ reason: 'bad-amount' })
  if (essence > q.left) return refuse({ reason: 'daily-limit', left: q.left })
  if (expect !== undefined && expect !== q.gold) return refuse({ reason: 'price-changed' })
  const day = String(dayOf(desk.now))
  const weighed = { ...trimmed(desk.trade.weighed, Number, dayOf(desk.now)), [day]: count(desk.trade.weighed, day) + essence }
  return settle(desk, q.gold, essence, { kind: 'exchange', item: 'exchange', name: 'Essence Exchange', goods: [] }, { weighed })
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function counts(v: unknown, key: RegExp): Record<string, number> {
  if (!isRecord(v)) return {}
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => key.test(e[0]) && Number.isSafeInteger(e[1]) && (e[1] as number) > 0).slice(-100))
}

/** A stored value made safe; a new record for another base's, or for what is no record at all. */
export function normalizeTrade(value: unknown, faction: FactionId, seed: number): CaravanTrade {
  const fresh = newTrade(faction, seed)
  if (!isRecord(value) || value.faction !== faction || value.seed !== fresh.seed) return fresh
  const history: CaravanReceipt[] = []
  for (const r of Array.isArray(value.history) ? value.history : []) {
    if (!isRecord(r) || !Number.isSafeInteger(r.seq) || (r.seq as number) <= (history.at(-1)?.seq ?? 0)) continue
    if (![r.at, r.gold, r.essence].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) continue
    if (typeof r.item !== 'string' || typeof r.name !== 'string' || (r.kind !== 'deal' && r.kind !== 'exchange')) continue
    const goods = (Array.isArray(r.goods) ? r.goods : []).filter((g) => isRecord(g) && Object.hasOwn(GOODS, String(g.id)) && Number.isSafeInteger(g.qty))
    history.push({ seq: r.seq as number, at: r.at as number, kind: r.kind, item: r.item, name: r.name.slice(0, 60), gold: r.gold as number, essence: r.essence as number, goods })
  }
  return { ...fresh, bought: counts(value.bought, /^d\d+-[a-z-]+$/), weighed: counts(value.weighed, /^\d+$/), history: history.slice(-KEPT.receipts) }
}
