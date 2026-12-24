// The Marketplace's rules (pure): buying and selling goods, and a building upgrade paid partly in materials. Every trade
// gives back a new market, or the very same one when it is refused. Tests in marketplace.test.ts.
import type { FactionId, Resources } from '../../core/index.ts'
import { getUpgradeCost, upgradeBlock, type BuildingId, type UpgradeBlock } from '../../economy/upgrades/index.ts'
import type { Profile } from '../../integration/stage2/profile.ts'
import { earn, pay, vaultOf } from '../../integration/stage2/rules.ts'
import { BUILT_OF, ESSENCE_GOLD, GOODS, MATERIAL_SHARE, ROOM, goodOf, sellPrice, type GoodId, type MaterialId } from './shopCatalog.ts'

/** How many of each good are in the store room. */
export type Stock = Readonly<Record<GoodId, number>>

export interface Market {
  /** The purse and the structures, as the rest of the base keeps them. */
  profile: Profile
  stock: Stock
}

/** What can be sold: every good, and essence. */
export type SaleId = GoodId | 'essence'

/** A stored stock made safe: whole numbers within the store room, unknown goods left out. */
export function normalizeStock(value: unknown): Stock {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  const count = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(0, Math.floor(v))) : 0)
  return Object.fromEntries(GOODS.map((g) => [g.id, count(raw[g.id], ROOM[g.shelf])])) as Stock
}

const isCount = (n: number): boolean => Number.isSafeInteger(n) && n > 0
const times = (r: Readonly<Resources>, n: number): Resources => ({ gold: r.gold * n, essence: r.essence * n })

// ---- buying goods ----

export type BuyRefusal = 'unknown' | 'other-faction' | 'room' | 'gold' | 'essence'

export interface BuyQuote {
  cost: Resources
  /** Why it cannot be bought now; null when it can. */
  refusal: BuyRefusal | null
}

export function quoteBuy(m: Market, faction: FactionId, id: string, n: number): BuyQuote {
  const g = goodOf(id)
  if (!g || !isCount(n)) return { cost: { gold: 0, essence: 0 }, refusal: 'unknown' }
  const cost = times(g.price, n)
  const { wallet } = m.profile
  const refusal = g.faction && g.faction !== faction ? 'other-faction'
    : m.stock[g.id] + n > ROOM[g.shelf] ? 'room'
    : wallet.gold < cost.gold ? 'gold'
    : wallet.essence < cost.essence ? 'essence' : null
  return { cost, refusal }
}

/** How many could be bought at once: what the purse and the store room allow. */
export function mostToBuy(m: Market, id: string): number {
  const g = goodOf(id)
  if (!g) return 0
  const { gold, essence } = m.profile.wallet
  const pays = (have: number, price: number): number => (price ? Math.floor(have / price) : Infinity)
  return Math.max(0, Math.min(ROOM[g.shelf] - m.stock[g.id], pays(gold, g.price.gold), pays(essence, g.price.essence)))
}

export function buyGoods(m: Market, faction: FactionId, id: string, n: number): Market {
  const g = goodOf(id)
  const q = quoteBuy(m, faction, id, n)
  if (!g || q.refusal) return m
  const profile = pay(m.profile, q.cost, `Market: ${n} ${g.name}`)
  return profile ? { profile, stock: { ...m.stock, [g.id]: m.stock[g.id] + n } } : m
}

// ---- selling ----

/** 'vault': the vault has no room for the whole payment, and the rest would be lost. */
export type SellRefusal = 'unknown' | 'none' | 'vault'

export interface SellQuote {
  gain: Resources
  refusal: SellRefusal | null
}

/** What one brings, and how many there are; null for something the Marketplace does not take. */
function saleOf(m: Market, id: string): { each: Resources; have: number; name: string } | null {
  if (id === 'essence') return { each: { gold: ESSENCE_GOLD, essence: 0 }, have: m.profile.wallet.essence, name: 'Elemental Essence' }
  const g = goodOf(id)
  return g && { each: sellPrice(g), have: m.stock[g.id], name: g.name }
}

export function quoteSell(m: Market, id: string, n: number): SellQuote {
  const s = saleOf(m, id)
  if (!s || !isCount(n)) return { gain: { gold: 0, essence: 0 }, refusal: 'unknown' }
  const gain = times(s.each, n)
  return { gain, refusal: s.have < n ? 'none' : fits(m, gain) ? null : 'vault' }
}

function fits(m: Market, gain: Readonly<Resources>): boolean {
  const cap = vaultOf(m.profile)
  const { gold, essence } = m.profile.wallet
  return (!gain.gold || gold + gain.gold <= cap.gold) && (!gain.essence || essence + gain.essence <= cap.essence)
}

/** How many could be sold at once with nothing lost: what there is and what the vault still holds. */
export function mostToSell(m: Market, id: string): number {
  const s = saleOf(m, id)
  if (!s) return 0
  const cap = vaultOf(m.profile)
  const { gold, essence } = m.profile.wallet
  const holds = (free: number, each: number): number => (each ? Math.floor(free / each) : Infinity)
  return Math.max(0, Math.min(s.have, holds(cap.gold - gold, s.each.gold), holds(cap.essence - essence, s.each.essence)))
}

export function sellGoods(m: Market, id: string, n: number): Market {
  const s = saleOf(m, id)
  const q = quoteSell(m, id, n)
  if (!s || q.refusal) return m
  const reason = `Market sale: ${n} ${s.name}`
  if (id === 'essence') {
    const paid = pay(m.profile, { essence: n }, reason)
    return paid ? { ...m, profile: earn(paid, q.gain, reason).profile } : m
  }
  return { profile: earn(m.profile, q.gain, reason).profile, stock: { ...m.stock, [id]: m.stock[id as GoodId] - n } }
}

// ---- building upgrades ----

export interface UpgradeOffer {
  /** The level it goes up to; null at the top. */
  next: number | null
  /** What is left to pay from the purse. */
  cost: Resources
  /** Materials that go into it, and the gold they stand in for. */
  materials: Readonly<Partial<Record<MaterialId, number>>>
  saved: number
  block: UpgradeBlock | null
}

/** The next level of a structure. Materials count at the full price paid for them, for at most `MATERIAL_SHARE` of the gold. */
export function upgradeOffer(m: Market, id: BuildingId, useMaterials: boolean): UpgradeOffer {
  const next = m.profile.levels[id] + 1
  const full = getUpgradeCost(id, next)
  const { levels, wallet } = m.profile
  if (!full) return { next: null, cost: { gold: 0, essence: 0 }, materials: {}, saved: 0, block: upgradeBlock({ levels, resources: wallet }, id) }
  const materials: Partial<Record<MaterialId, number>> = {}
  let saved = 0
  if (useMaterials) {
    for (const what of BUILT_OF[id]) {
      const { gold } = goodOf(what)!.price
      const n = Math.min(m.stock[what], Math.floor((full.gold * MATERIAL_SHARE - saved) / gold))
      if (n <= 0) continue
      materials[what] = n
      saved += n * gold
    }
  }
  const block = upgradeBlock({ levels, resources: { gold: wallet.gold + saved, essence: wallet.essence } }, id)
  return { next, cost: { gold: full.gold - saved, essence: full.essence }, materials, saved, block }
}

export function buyUpgrade(m: Market, id: BuildingId, useMaterials: boolean): Market {
  const o = upgradeOffer(m, id, useMaterials)
  if (o.next === null || o.block) return m
  const paid = pay(m.profile, o.cost, `Upgrade: ${id}`)
  if (!paid) return m
  const stock: Record<GoodId, number> = { ...m.stock }
  for (const [what, n] of Object.entries(o.materials) as [MaterialId, number][]) stock[what] -= n
  return { profile: { ...paid, levels: { ...paid.levels, [id]: o.next } }, stock }
}
