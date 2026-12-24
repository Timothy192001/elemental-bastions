// The Marketplace's economy (pure): what is in stock, what it costs right now, and a trade that goes through whole or
// not at all. No clock, no storage, no DOM: `now` is passed in, and every change gives back a new state.
//
// Why it cannot be milked: a merchant buys at 70% of worth and sells at 100% or more, every load moves the price
// against whoever trades it, and the day's drift is smaller than the margin (market.test.ts walks random traders
// through hundreds of days, and none ends richer). Why it is fair: banners are the only things with a price in Cosmetic
// Shards, and `spend` refuses Shards for anything that is not a look.

import { clamp, makeRng, type FactionId, type Resources } from '../../core/index.ts'
import { MAX_BALANCE, credit, spend, type Amounts, type Balances, type Wallet } from '../../economy/wallet/index.ts'
import { BANNERS, bannerById } from './banners.ts'
import { MATERIAL_IDS, packItem, planId, wareById, waresOf, type MerchantId, type PackItem, type Ware } from './goods.ts'

/** Every tuning number of the market. */
export const MARKET = {
  /** Hours between two restocks. All merchants restock together, at the same moments for everybody. */
  restockHours: 6,
  /** A ware's worth drifts this much either way from one restock to the next. */
  drift: 0.08,
  /** What the player pays and is paid, against worth. */
  margin: { quartermaster: 1, broker: 1.1, alchemist: 1, trader: 1.1, buysAt: 0.7 },
  /** Trade Post: each load bought or sold moves its price this much, at most this many loads' worth. */
  demand: { step: 0.03, most: 10 },
  /** The share of that demand left after each restock. */
  demandKept: 0.5,
  /** Receipts kept. */
  history: 40,
  /** Most of one thing the pack holds. */
  packMost: 99,
  /** Plans and materials never pay for more than this share of a piece at the forge. */
  forgeShare: 0.5,
} as const

export const RESTOCK_MS = MARKET.restockHours * 3600_000
export const MARKET_VERSION = 1

export type TradeSide = 'buy' | 'sell'

export interface MarketReceipt {
  /** 1 for the first trade, then one more each time. */
  readonly seq: number
  /** ms */
  readonly at: number
  readonly merchant: MerchantId
  readonly side: TradeSide
  /** Ware or banner id. */
  readonly item: string
  readonly name: string
  readonly qty: number
  readonly paid: Readonly<Balances>
  readonly got: Readonly<Balances>
}

/** Plain JSON: what a save keeps of the market. */
export interface MarketState {
  readonly version: number
  readonly faction: FactionId
  readonly seed: number
  /** The restock the clock is in, and the one the stock on the shelves is from. */
  readonly cycle: number
  readonly roll: number
  /** Since that restock: how many of each ware were bought from, and sold to, the merchants. */
  readonly bought: Readonly<Record<string, number>>
  readonly sold: Readonly<Record<string, number>>
  /** Loads by which demand is up (or down) at the Trade Post. */
  readonly demand: Readonly<Record<string, number>>
  /** What was bought and not used yet, by pack id. */
  readonly pack: Readonly<Record<string, number>>
  readonly banners: readonly string[]
  /** The banner that hangs over the gate. */
  readonly hung: string | null
  /** Newest last. */
  readonly history: readonly MarketReceipt[]
}

const ZERO: Readonly<Balances> = Object.freeze({ gold: 0, essence: 0, shards: 0 })
const amounts = (a: Amounts): Readonly<Balances> => ({ ...ZERO, ...a })
const at = (r: Readonly<Record<string, number>>, id: string): number => (Object.hasOwn(r, id) ? r[id] : 0)

export const cycleAt = (now: number): number => Math.max(0, Math.floor((Number.isFinite(now) ? now : 0) / RESTOCK_MS))

export function newMarket(faction: FactionId, seed: number, now: number): MarketState {
  const cycle = cycleAt(now)
  return {
    version: MARKET_VERSION, faction, seed: seed >>> 0, cycle, roll: cycle,
    bought: {}, sold: {}, demand: {}, pack: {}, banners: [], hung: null, history: [],
  }
}

/** The market as it is at `now`: the very same state unless a restock has come since. A clock that was set back brings
 *  no new stock, and the next restock comes at that clock's own time. */
export function restock(m: MarketState, now: number): MarketState {
  const cycle = cycleAt(now)
  if (cycle === m.cycle) return m
  if (cycle < m.cycle) return { ...m, cycle }
  const kept = MARKET.demandKept ** (cycle - m.cycle)
  const demand: Record<string, number> = {}
  for (const [id, d] of Object.entries(m.demand)) {
    const left = Math.trunc(d * kept)
    if (left) demand[id] = left
  }
  return { ...m, cycle, roll: cycle, bought: {}, sold: {}, demand }
}

/** Seconds until the merchants restock. */
export function restockIn(now: number): number {
  const t = Number.isFinite(now) ? Math.max(0, now) : 0
  return Math.ceil(((cycleAt(t) + 1) * RESTOCK_MS - t) / 1000)
}

/** Three numbers in [0, 1) for a ware in one restock: is it there, how many, and its drift. */
function dice(m: Pick<MarketState, 'seed' | 'roll'>, id: string): readonly [number, number, number] {
  let h = (m.seed ^ Math.imul(m.roll + 1, 0x9e3779b1)) >>> 0
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0
  const rng = makeRng(h)
  return [rng(), rng(), rng()]
}

export interface Offer {
  readonly ware: Ware
  /** Left to buy, and how many more the merchant takes off you. */
  readonly stock: number
  readonly wanted: number
  /** Gold for the next one bought and the next one sold; null where the merchant does not do that. */
  readonly buy: number | null
  readonly sell: number | null
}

function unitPrice(m: MarketState, ware: Ware, side: TradeSide, demand: number): number {
  const drift = 1 + (dice(m, ware.id)[2] * 2 - 1) * MARKET.drift
  const pull = ware.merchant === 'trader' ? 1 + clamp(demand, -MARKET.demand.most, MARKET.demand.most) * MARKET.demand.step : 1
  const worth = ware.worth * drift * pull
  return side === 'buy' ? Math.ceil(worth * MARKET.margin[ware.merchant]) : Math.floor(worth * MARKET.margin.buysAt)
}

function offerOf(m: MarketState, ware: Ware): Offer {
  const [there, many] = dice(m, ware.id)
  const [least, most] = ware.stock ?? [0, 0]
  const brought = ware.stock && there < (ware.chance ?? 1) ? least + Math.floor(many * (most - least + 1)) : 0
  const demand = at(m.demand, ware.id)
  return {
    ware,
    stock: Math.max(0, brought - at(m.bought, ware.id)),
    wanted: Math.max(0, (ware.buys ?? 0) - at(m.sold, ware.id)),
    buy: brought > 0 ? unitPrice(m, ware, 'buy', demand) : null,
    sell: ware.buys ? unitPrice(m, ware, 'sell', demand) : null,
  }
}

/** What a merchant has out: sold out wares stay on the list until the restock, wares that did not come are left out. */
export function offersOf(m: MarketState, merchant: MerchantId): Offer[] {
  return waresOf(m.faction).filter((w) => w.merchant === merchant).map((w) => offerOf(m, w)).filter((o) => o.buy !== null || o.sell !== null)
}

export interface Quote {
  readonly side: TradeSide
  readonly qty: number
  /** Gold for all of them together. */
  readonly gold: number
}

/** What `qty` cost, or bring, together: at the Trade Post each load moves the price of the next. */
export function quote(m: MarketState, wareId: string, side: TradeSide, qty: number): Quote | null {
  const ware = wareById(m.faction, wareId)
  if (!ware || !Number.isSafeInteger(qty) || qty < 1 || qty > MARKET.packMost) return null
  let gold = 0
  let demand = at(m.demand, wareId)
  for (let i = 0; i < qty; i++) {
    gold += unitPrice(m, ware, side, demand)
    demand += side === 'buy' ? 1 : -1
  }
  return { side, qty, gold }
}

export interface MarketOrder {
  /** A ware's id, or a banner's. */
  readonly item: string
  /** Left out: buy. */
  readonly side?: TradeSide
  /** Left out: 1. */
  readonly qty?: number
  /** The total that was shown to the player. If it is another by now, nothing is traded. */
  readonly expect?: number
}

/** What a trade is made with. */
export interface MarketDesk {
  readonly market: MarketState
  readonly wallet: Wallet
  /** ms */
  readonly now: number
  /** What the base's stores hold; left out: no limit. */
  readonly caps?: Readonly<Partial<Resources>>
}

export type TradeError =
  | { readonly reason: 'unknown' | 'bad-quantity' | 'not-traded' | 'already-yours' | 'other-faction' | 'price-changed' }
  | { readonly reason: 'sold-out' | 'not-wanted' | 'not-in-pack' | 'pack-full'; readonly left: number }
  | { readonly reason: 'no-room'; readonly currency: keyof Resources; readonly room: number }
  | { readonly reason: 'funds'; readonly missing: Readonly<Balances> }

export type TradeResult =
  | { readonly ok: true; readonly market: MarketState; readonly wallet: Wallet; readonly receipt: MarketReceipt }
  /** `market` is restocked if it was time, otherwise as it was; the wallet is the one passed in. */
  | { readonly ok: false; readonly market: MarketState; readonly wallet: Wallet; readonly error: TradeError }

/** (past any cap of the wallet's own: room was looked at already, with the base's real stores) */
const NO_CAP = MAX_BALANCE

function withCount(r: Readonly<Record<string, number>>, id: string, by: number): Record<string, number> {
  const next = { ...r, [id]: at(r, id) + by }
  if (!next[id]) delete next[id]
  return next
}

/**
 * Buy from, or sell to, a merchant. All or nothing: on `ok` keep both `market` and `wallet`; otherwise the wallet is
 * untouched and `error` says why.
 */
export function executeMarketTrade(desk: MarketDesk, order: MarketOrder): TradeResult {
  const market = restock(desk.market, desk.now)
  const { wallet } = desk
  const no = (error: TradeError): TradeResult => ({ ok: false, market, wallet, error })
  const side = order.side ?? 'buy'
  const qty = order.qty ?? 1
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > MARKET.packMost) return no({ reason: 'bad-quantity' })

  const done = (next: Partial<MarketState>, purse: Wallet, r: Pick<MarketReceipt, 'merchant' | 'name' | 'paid' | 'got'>): TradeResult => {
    const receipt: MarketReceipt = { seq: (market.history.at(-1)?.seq ?? 0) + 1, at: desk.now, side, item: order.item, qty, ...r }
    return { ok: true, wallet: purse, receipt, market: { ...market, ...next, history: [...market.history, receipt].slice(-MARKET.history) } }
  }

  const banner = bannerById(order.item)
  if (banner) {
    if (side !== 'buy') return no({ reason: 'not-traded' })
    if (qty !== 1) return no({ reason: 'bad-quantity' })
    if (banner.faction !== market.faction) return no({ reason: 'other-faction' })
    if (market.banners.includes(banner.id)) return no({ reason: 'already-yours' })
    if (order.expect !== undefined && order.expect !== banner.shards) return no({ reason: 'price-changed' })
    const paid = spend(wallet, { shards: banner.shards }, `Banner: ${banner.name}`, 'cosmetic')
    if (!paid.ok) return no(paid.error === 'insufficient-funds' ? { reason: 'funds', missing: paid.missing } : { reason: 'unknown' })
    return done({ banners: [...market.banners, banner.id], hung: banner.id }, paid.wallet, {
      merchant: 'weaver', name: banner.name, paid: amounts({ shards: banner.shards }), got: ZERO,
    })
  }

  const ware = wareById(market.faction, order.item)
  const price = quote(market, order.item, side, qty)
  if (!ware || !price) return no({ reason: 'unknown' })
  const offer = offerOf(market, ware)
  if ((side === 'buy' ? offer.buy : offer.sell) === null) return no({ reason: 'not-traded' })
  if (side === 'buy' && offer.stock < qty) return no({ reason: 'sold-out', left: offer.stock })
  if (side === 'sell' && offer.wanted < qty) return no({ reason: 'not-wanted', left: offer.wanted })
  if (order.expect !== undefined && order.expect !== price.gold) return no({ reason: 'price-changed' })

  const essence = 'essence' in ware.gives ? ware.gives.essence * qty : 0
  const packId = 'pack' in ware.gives ? ware.gives.pack : null
  const held = packId ? at(market.pack, packId) : 0
  if (packId && side === 'buy' && held + qty > MARKET.packMost) return no({ reason: 'pack-full', left: MARKET.packMost - held })
  if (packId && side === 'sell' && held < qty) return no({ reason: 'not-in-pack', left: held })

  const paid = amounts(side === 'buy' ? { gold: price.gold } : { essence })
  const got = amounts(side === 'buy' ? { essence } : { gold: price.gold })
  const reason = `${ware.name}${qty > 1 ? ` x${qty}` : ''}`
  const spent = spend(wallet, paid, reason)
  if (!spent.ok) return no(spent.error === 'insufficient-funds' ? { reason: 'funds', missing: spent.missing } : { reason: 'unknown' })
  // (nobody pays for what the stores would spill)
  for (const c of ['gold', 'essence'] as const) {
    const room = Math.max(0, Math.min(MAX_BALANCE, desk.caps?.[c] ?? MAX_BALANCE) - spent.wallet[c])
    if (got[c] > room) return no({ reason: 'no-room', currency: c, room })
  }
  const purse = credit(spent.wallet, got, reason, NO_CAP)
  if (!purse.ok) return no({ reason: 'unknown' })

  const next: { -readonly [K in keyof MarketState]?: MarketState[K] } = {}
  if (side === 'buy') next.bought = withCount(market.bought, ware.id, qty)
  else next.sold = withCount(market.sold, ware.id, qty)
  if (packId) next.pack = withCount(market.pack, packId, side === 'buy' ? qty : -qty)
  if (ware.merchant === 'trader') {
    const { most } = MARKET.demand
    const demand = clamp(at(market.demand, ware.id) + (side === 'buy' ? qty : -qty), -most, most)
    next.demand = { ...market.demand, [ware.id]: demand }
  }
  return done(next, purse.wallet, { merchant: ware.merchant, name: ware.name, paid, got })
}

/** The most of a ware that a trade would go through for right now (0: none), for a quantity stepper. */
export function mostOf(desk: MarketDesk, item: string, side: TradeSide): number {
  const market = restock(desk.market, desk.now)
  const ware = wareById(market.faction, item)
  if (!ware) return 0
  const offer = offerOf(market, ware)
  let n = Math.min(side === 'buy' ? offer.stock : offer.wanted, MARKET.packMost)
  while (n > 0 && !executeMarketTrade({ ...desk, market }, { item, side, qty: n }).ok) n--
  return n
}

// ---- the pack and the banners ----

export interface PackEntry extends PackItem {
  readonly count: number
}

export function packOf(m: MarketState): PackEntry[] {
  return Object.keys(m.pack).flatMap((id) => {
    const item = packItem(id)
    return item ? [{ ...item, count: m.pack[id] }] : []
  })
}

/** Takes things out of the pack to be used; null, and nothing used, if there are not that many. */
export function takeFromPack(m: MarketState, id: string, qty = 1): MarketState | null {
  if (!Number.isSafeInteger(qty) || qty < 1 || at(m.pack, id) < qty) return null
  return { ...m, pack: withCount(m.pack, id, -qty) }
}

export interface ForgeDiscount {
  readonly cost: Readonly<Resources>
  /** What would be used up, by pack id. */
  readonly used: Readonly<Record<string, number>>
}

/** What a piece costs at the forge with the pack's plan and materials put towards it: the plan first, then whatever is
 *  used up whole, and never more than `MARKET.forgeShare` of the price. */
export function forgeDiscount(m: MarketState, recipe: string, cost: Readonly<Resources>): ForgeDiscount {
  const most = { gold: Math.floor(cost.gold * MARKET.forgeShare), essence: Math.floor(cost.essence * MARKET.forgeShare) }
  const off = { gold: 0, essence: 0 }
  const used: Record<string, number> = {}
  for (const id of [planId(recipe), ...MATERIAL_IDS]) {
    const effect = packItem(id)?.effect
    if (effect?.kind !== 'forge') continue
    for (let n = at(m.pack, id); n > 0; n--) {
      const room = { gold: most.gold - off.gold, essence: most.essence - off.essence }
      // (a plan is for this piece alone, so it is used even where a small piece does not need all of it)
      const fits = effect.recipe ? room.essence > 0 && !used[id] : effect.off.gold <= room.gold && effect.off.essence <= room.essence
      if (!fits) break
      off.gold += Math.min(room.gold, effect.off.gold)
      off.essence += Math.min(room.essence, effect.off.essence)
      used[id] = (used[id] ?? 0) + 1
    }
  }
  return { cost: { gold: cost.gold - off.gold, essence: cost.essence - off.essence }, used }
}

/** Hangs a banner that is owned (null: the faction's own cloth); the very same state for any other. */
export function hangBanner(m: MarketState, id: string | null): MarketState {
  return id === m.hung || (id !== null && !m.banners.includes(id)) ? m : { ...m, hung: id }
}

// ---- stored values ----

type Raw = Record<string, unknown>
const record = (v: unknown): Raw => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : {})
const whole = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 0, most) : 0)

function counts(v: unknown, known: (id: string) => boolean, most: number, least = 0): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, n] of Object.entries(record(v))) {
    if (!known(id) || typeof n !== 'number' || !Number.isFinite(n)) continue
    const c = clamp(Math.trunc(n), least, most)
    if (c) out[id] = c
  }
  return out
}

const readAmounts = (v: unknown): Readonly<Balances> => {
  const r = record(v)
  return { gold: whole(r.gold, MAX_BALANCE), essence: whole(r.essence, MAX_BALANCE), shards: whole(r.shards, MAX_BALANCE) }
}

/** A stored value made safe, field by field. Bought banners and the pack are kept even when the stock is not readable. */
export function normalizeMarket(value: unknown, faction: FactionId, seed: number, now: number): MarketState {
  const v = record(value)
  const fresh = newMarket(faction, seed, now)
  // (one save, four factions: the pack and the banners are the player's, the shelves are the city's)
  const same = v.faction === faction && v.seed === fresh.seed && Number.isSafeInteger(v.cycle) && Number.isSafeInteger(v.roll) && (v.cycle as number) >= 0 && (v.roll as number) >= 0
  const mine = (id: string): boolean => wareById(faction, id) !== undefined
  const owned = Array.isArray(v.banners) ? v.banners : []
  const banners = BANNERS.filter((b) => owned.includes(b.id)).map((b) => b.id)
  const history: MarketReceipt[] = []
  for (const item of Array.isArray(v.history) ? v.history.slice(-MARKET.history) : []) {
    const r = record(item)
    const merchant = typeof r.item === 'string' ? (bannerById(r.item) ? 'weaver' : (['stone', 'flame', 'gale', 'tide'] as const).map((f) => wareById(f, r.item as string)).find(Boolean)?.merchant) : undefined
    if (!merchant || typeof r.name !== 'string' || (r.side !== 'buy' && r.side !== 'sell')) continue
    history.push({
      seq: Math.max(whole(r.seq, 1e12), (history.at(-1)?.seq ?? 0) + 1), at: whole(r.at, MAX_BALANCE), merchant, side: r.side,
      item: r.item as string, name: r.name.slice(0, 60), qty: Math.max(1, whole(r.qty, MARKET.packMost)), paid: readAmounts(r.paid), got: readAmounts(r.got),
    })
  }
  const { most } = MARKET.demand
  return restock({
    ...fresh,
    ...(same && {
      cycle: v.cycle as number, roll: v.roll as number,
      bought: counts(v.bought, mine, MARKET.packMost), sold: counts(v.sold, mine, MARKET.packMost), demand: counts(v.demand, mine, most, -most),
    }),
    pack: counts(v.pack, (id) => packItem(id) !== undefined, MARKET.packMost),
    banners,
    hung: typeof v.hung === 'string' && banners.includes(v.hung) ? v.hung : null,
    history,
  }, now)
}
