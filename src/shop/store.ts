// The player's shop state on this device (localStorage `eb_shop_v1`), and the few things that change it. In private
// mode it lasts until the page is closed.

import type { ElementId } from '../game/elements.ts'
import { getAds, getStore, type AdResult, type Purchase } from './adapters.ts'
import type { Slot } from './catalog.ts'
import { SHOP_KEY, buyItem, dayOf, normalizeShop, payMatch, payVideo, redeem, takeOff, videosLeft, wearItem, type Grant, type MatchEnd, type ShopState } from './economy.ts'

/** Somebody else's coins to spend instead of our own (src/progression's Mastery Coins: one wallet, not two). */
export interface Purse {
  coins(): number
  setCoins(n: number): void
  /** tell the shop when the coins change without it, so what shows them is painted again */
  onChange?(f: () => void): void
}
let purse: Purse | null = null
let now: ShopState | null = null
const heard = new Set<() => void>()

/** Use this purse from now on; what was in ours goes into it. */
export function usePurse(p: Purse | null): void {
  const s = readShop()
  if (p && p !== purse) p.onChange?.(() => purse === p && tell())
  if (p && !purse && s.coins > 0) p.setCoins(p.coins() + s.coins)
  purse = p
  if (p) saveShop({ ...s, coins: p.coins() })
}

/** As it was last read or saved (cheap: asked every frame). */
export function getShop(): ShopState {
  if (!now) return readShop()
  // (the purse is spent and filled elsewhere too)
  if (purse && purse.coins() !== now.coins) now = { ...now, coins: purse.coins() }
  return now
}

/** Read again: another tab may have played too. */
export function readShop(): ShopState {
  try {
    const s = localStorage.getItem(SHOP_KEY)
    if (s || !now) now = normalizeShop(s ? JSON.parse(s) : null)
  } catch {
    now ??= normalizeShop(null)
  }
  if (purse) now = { ...now, coins: purse.coins() }
  return now
}

function saveShop(s: ShopState): void {
  now = s
  // (with somebody else's purse the coins are kept there and nowhere else, so they are never counted twice)
  if (purse) purse.setCoins(s.coins)
  try {
    localStorage.setItem(SHOP_KEY, JSON.stringify(purse ? { ...s, coins: 0 } : s))
  } catch {
    /* private mode */
  }
  tell()
}

function tell(): void {
  for (const f of heard) f()
}

export function onShop(f: () => void): () => void {
  heard.add(f)
  return () => void heard.delete(f)
}

/** Change the state by a rule of economy.ts; false when the rule said no. */
function change(rule: (s: ShopState) => ShopState): boolean {
  const was = readShop()
  const next = rule(was)
  if (next === was) return false
  saveShop(next)
  return true
}

const today = (): string => dayOf(new Date())

export const buy = (id: string): boolean => change((s) => buyItem(s, id))
export const wear = (id: string): boolean => change((s) => wearItem(s, id))
export const unwear = (el: ElementId, slot: Slot): boolean => change((s) => takeOff(s, el, slot))

export function matchOver(m: MatchEnd, day = today()): Grant {
  const { state, grant } = payMatch(readShop(), m, day)
  saveShop(state)
  return grant
}

// ---- videos ---------------------------------------------------------------------------------------------------------

let watching = false
export const videosNow = (day = today()): number => (getAds().ready() && !watching ? videosLeft(getShop(), day) : 0)

/** Show a video and pay for it if it was watched to its end. One at a time. */
export async function watchVideo(day = today()): Promise<AdResult> {
  if (videosNow(day) <= 0) return 'failed'
  watching = true
  try {
    const r = await getAds().rewarded()
    if (r === 'watched') change((s) => payVideo(s, day))
    return r
  } catch {
    return 'failed'
  } finally {
    watching = false
  }
}

// ---- purchases ------------------------------------------------------------------------------------------------------

const handOver = (p: Purchase): boolean => change((s) => redeem(s, p.id, p.receipt))

/** Buy a product in the store of this build; true once its looks are the player's. */
export async function purchase(id: string): Promise<boolean> {
  try {
    const p = await getStore().buy(id)
    return !!p && p.id === id && handOver(p)
  } catch {
    return false
  }
}

/** Bring back earlier purchases; how many were new to this device. */
export async function restorePurchases(): Promise<number> {
  try {
    return (await getStore().restore()).filter(handOver).length
  } catch {
    return 0
  }
}
