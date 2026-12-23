// The shop's rules (pure: no DOM, no storage, no clock): what a match pays, buying and wearing, the day's videos, and
// what a store purchase hands over. store.ts keeps the state. Tests in shop.test.ts.

import type { ElementId } from '../game/elements.ts'
import { CATALOG, itemOf, productOf, type Money, type ShopItem, type Slot } from './catalog.ts'

export const SHOP_KEY = 'eb_shop_v1'

export const PAY = {
  finish: 15,
  win: 20,
  winShards: 1,
  /** the day's first win */
  firstWin: { coins: 30, shards: 2 },
  /** the Mastery Pass: more Shards a win */
  passShards: 1,
  /** matches a day that pay, and the shortest that does (nobody has to grind, and nobody can farm) */
  perDay: 15,
  minSeconds: 20,
}
export const VIDEO = { coins: 40, perDay: 3 }

export type Worn = Partial<Record<Slot, string>>
export interface ShopState {
  v: 1
  coins: number
  shards: number
  owned: string[]
  /** what each element's fighter wears */
  worn: Record<ElementId, Worn>
  pass: boolean
  /** the local date the three counts below are for */
  day: string
  paid: number
  won: number
  videos: number
  /** store purchases already handed over */
  receipts: string[]
}

const ELS: readonly ElementId[] = ['earth', 'fire', 'air', 'water']
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0)
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Whatever was stored, made safe: only items that exist, and nothing worn that is not owned or not this fighter's. */
export function normalizeShop(raw: unknown): ShopState {
  const o = record(raw)
  const has = Array.isArray(o.owned) ? o.owned : []
  const owned = CATALOG.filter((i) => has.includes(i.id)).map((i) => i.id)
  const worn = record(o.worn)
  const dress = (el: ElementId): Worn => {
    const out: Worn = {}
    for (const id of Object.values(record(worn[el]))) {
      const i = itemOf(id)
      if (i && i.el === el && owned.includes(i.id)) out[i.slot] = i.id
    }
    return out
  }
  return {
    v: 1, coins: count(o.coins), shards: count(o.shards), owned,
    worn: Object.fromEntries(ELS.map((el) => [el, dress(el)])) as Record<ElementId, Worn>,
    pass: o.pass === true, day: typeof o.day === 'string' ? o.day : '', paid: count(o.paid), won: count(o.won), videos: count(o.videos),
    receipts: (Array.isArray(o.receipts) ? o.receipts : []).filter((r): r is string => typeof r === 'string').slice(-200),
  }
}

/** The local date as YYYY-MM-DD: a new day starts at the player's own midnight. */
export function dayOf(d: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
export const rollDay = (s: ShopState, day: string): ShopState => (s.day === day ? s : { ...s, day, paid: 0, won: 0, videos: 0 })

// ---- earning --------------------------------------------------------------------------------------------------------

export interface MatchEnd {
  won: boolean
  seconds: number
  /** practice against somebody who does not fight back */
  practice?: boolean
}
export interface Grant {
  coins: number
  shards: number
  firstWin: boolean
}

export function payMatch(was: ShopState, m: MatchEnd, day: string): { state: ShopState; grant: Grant } {
  const s = rollDay(was, day)
  if (m.practice || m.seconds < PAY.minSeconds || s.paid >= PAY.perDay) return { state: s, grant: { coins: 0, shards: 0, firstWin: false } }
  const firstWin = m.won && s.won === 0
  const coins = PAY.finish + (m.won ? PAY.win : 0) + (firstWin ? PAY.firstWin.coins : 0)
  const shards = m.won ? PAY.winShards + (firstWin ? PAY.firstWin.shards : 0) + (s.pass ? PAY.passShards : 0) : 0
  return { state: { ...s, coins: s.coins + coins, shards: s.shards + shards, paid: s.paid + 1, won: s.won + (m.won ? 1 : 0) }, grant: { coins, shards, firstWin } }
}

export const videosLeft = (s: ShopState, day: string): number => Math.max(0, VIDEO.perDay - rollDay(s, day).videos)

/** A video was watched to its end. The same state when the day's are used up. */
export function payVideo(was: ShopState, day: string): ShopState {
  const s = rollDay(was, day)
  return s.videos >= VIDEO.perDay ? s : { ...s, coins: s.coins + VIDEO.coins, videos: s.videos + 1 }
}

// ---- buying and wearing ---------------------------------------------------------------------------------------------

/** How much of its money is still missing for an item (0: it can be had now). */
export const missing = (s: ShopState, i: ShopItem): number => Math.max(0, i.price - s[i.money])
export const isWorn = (s: ShopState, i: ShopItem): boolean => s.worn[i.el][i.slot] === i.id

/** Pay for an item and put it on; the same state when it cannot be had. */
export function buyItem(s: ShopState, id: string): ShopState {
  const i = itemOf(id)
  if (!i || s.owned.includes(id) || missing(s, i) > 0) return s
  const money: Money = i.money
  return wearItem({ ...s, [money]: s[money] - i.price, owned: [...s.owned, id] }, id)
}

/** Put an owned item on, in place of what was there. */
export function wearItem(s: ShopState, id: string): ShopState {
  const i = itemOf(id)
  if (!i || !s.owned.includes(id) || isWorn(s, i)) return s
  return { ...s, worn: { ...s.worn, [i.el]: { ...s.worn[i.el], [i.slot]: id } } }
}

export function takeOff(s: ShopState, el: ElementId, slot: Slot): ShopState {
  if (!s.worn[el][slot]) return s
  const w = { ...s.worn[el] }
  delete w[slot]
  return { ...s, worn: { ...s.worn, [el]: w } }
}

// ---- real money -----------------------------------------------------------------------------------------------------

/** Hand over what a store says was bought. A receipt counts once, however often the store repeats it. */
export function redeem(s: ShopState, product: string, receipt: string): ShopState {
  const p = productOf(product)
  const key = `${product}:${receipt}`
  if (!p || !receipt || s.receipts.includes(key)) return s
  return { ...s, owned: CATALOG.filter((i) => s.owned.includes(i.id) || p.items.includes(i.id)).map((i) => i.id), pass: s.pass || p.pass, receipts: [...s.receipts, key] }
}
