// What the Daily Stall sells and when (pure: no DOM, no storage, no clock of its own). Three looks out of the shop's own
// catalogue, two supplies for the base and one thing for a feast, changed at the player's own midnight and the same for
// everybody who opens the same faction's city on that date.
import { FACTION_NAMES, makeRng, toElement, type FactionId } from '../../bases/core/index.ts'
import type { MaterialId } from '../../bases/city-expansion/marketplace-shop/shopCatalog.ts'
import { CATALOG, FAMILY, type ShopItem } from '../../shop/catalog.ts'

export type FestId = 'flower-rocket' | 'gold-rain' | 'sky-lantern'
export type Icon = 'outfit' | 'trail' | 'stance' | 'gold' | 'essence' | MaterialId | 'rocket' | 'lantern'

export interface Ware {
  id: string
  name: string
  /** what it is, in a word or two */
  sort: string
  note: string
  icon: Icon
  /** its colour on the counter and in the sheet */
  swatch: number
  /** Coins, before any deal */
  price: number
  /** how many a player can buy in a day */
  limit: number
  /** a look of the shop's: worn, and bought once for good */
  look?: ShopItem
  /** goes straight into the base's vault or store room */
  supply?: { gold?: number; essence?: number; material?: MaterialId; count?: number }
  /** goes into the player's pouch, `uses` at a time */
  fest?: { id: FestId; uses: number }
}

/** Looks that cost Shards stay the main shop's: Shards are won in fights, and nothing else buys them. */
const LOOKS: readonly Ware[] = CATALOG.filter((i) => i.money === 'coins').map((i) => ({
  id: i.id, name: i.name, note: i.note, price: i.price, limit: 1, swatch: i.swatch, look: i, icon: i.slot as Icon,
  sort: `${FAMILY[i.el]} ${i.slot === 'stance' ? 'victory stance' : i.slot}`,
}))

export const SUPPLIES: readonly Ware[] = [
  { id: 'gold-pouch', name: 'Pouch of Gold', sort: 'Supply', note: '80 gold, straight into your vault.', icon: 'gold', swatch: 0xe2b84a, price: 40, limit: 2, supply: { gold: 80 } },
  { id: 'essence-vial', name: 'Essence Vial', sort: 'Supply', note: '15 essence, straight into your vault.', icon: 'essence', swatch: 0x7fd8d0, price: 45, limit: 2, supply: { essence: 15 } },
  { id: 'timber-stack', name: 'Timber Stack', sort: 'Supply', note: '3 timber for building upgrades.', icon: 'timber', swatch: 0x9a6b3f, price: 30, limit: 2, supply: { material: 'timber', count: 3 } },
  { id: 'stone-stack', name: 'Dressed Blocks', sort: 'Supply', note: '3 stone for building upgrades.', icon: 'stone', swatch: 0xa39c90, price: 45, limit: 2, supply: { material: 'stone', count: 3 } },
  { id: 'iron-stack', name: 'Iron Bars', sort: 'Supply', note: '2 iron for building upgrades.', icon: 'iron', swatch: 0x7f8b96, price: 60, limit: 2, supply: { material: 'iron', count: 2 } },
]

export const FEAST: readonly Ware[] = [
  { id: 'flower-rocket', name: 'Flower Rockets', sort: 'Feast', note: 'Three rockets that open like a flower over your city.', icon: 'rocket', swatch: 0xff7a6a, price: 15, limit: 3, fest: { id: 'flower-rocket', uses: 3 } },
  { id: 'gold-rain', name: 'Golden Rain', sort: 'Feast', note: 'Three rockets that come down as a curtain of gold.', icon: 'rocket', swatch: 0xffc84a, price: 20, limit: 3, fest: { id: 'gold-rain', uses: 3 } },
  { id: 'sky-lantern', name: 'Sky Lanterns', sort: 'Feast', note: 'Three paper lanterns that rise and drift away.', icon: 'lantern', swatch: 0xffb060, price: 15, limit: 3, fest: { id: 'sky-lantern', uses: 3 } },
]

/** The deal of the day: this much off one of the looks, to a whole five Coins. */
export const DEAL = 0.25

export interface Offer {
  ware: Ware
  /** what it costs today */
  cost: number
  deal: boolean
}

/** Whole days of a local date (YYYY-MM-DD) since 1970; 0 for something that is no date. */
export function dayNumber(day: string): number {
  const at = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(at) ? Math.floor(at / 864e5) : 0
}

/** Seconds until the player's own midnight. */
export const untilMidnight = (now: Date): number => Math.max(0, (new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime()) / 1000)

export function untilText(seconds: number): string {
  const m = Math.max(1, Math.ceil(seconds / 60))
  return m < 60 ? `New stock in ${m} min` : `New stock in ${Math.floor(m / 60)} h ${m % 60} min`
}

function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list]
  const rnd = makeRng(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** `n` a day off a list that goes round: all of it is seen before anything comes back, and nothing stays overnight. */
const turn = <T>(list: readonly T[], day: number, n: number): T[] => Array.from({ length: n }, (_, i) => list[(day * n + i) % list.length])

/** Six wares, always in the same order: this faction's own look, two of the others', two supplies, one for a feast. */
export function dailyStock(faction: FactionId, day: string): Offer[] {
  const n = dayNumber(day)
  const seed = Object.keys(FACTION_NAMES).indexOf(faction) * 101 + 17
  const own = toElement(faction)
  const wares = [
    ...turn(shuffled(LOOKS.filter((w) => w.look!.el === own), seed), n, 1),
    ...turn(shuffled(LOOKS.filter((w) => w.look!.el !== own), seed + 1), n, 2),
    ...turn(shuffled(SUPPLIES, seed + 2), n, 2),
    ...turn(shuffled(FEAST, seed + 3), n, 1),
  ]
  const deal = Math.floor(makeRng(n * 31 + seed)() * 3)
  return wares.map((ware, i) => ({ ware, deal: i === deal, cost: i === deal ? Math.round((ware.price * (1 - DEAL)) / 5) * 5 : ware.price }))
}
