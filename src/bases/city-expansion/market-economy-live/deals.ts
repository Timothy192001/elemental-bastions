// The day's bulk deals (pure). Three stay up all day; four more take turns, six hours each, at a deeper cut. They change at
// midnight UTC, the same for everybody with this faction and seed.
import { makeRng, type FactionId } from '../../core/index.ts'
import { GOODS, GOOD_IDS, type CaravanGood, type GoodId } from './goods.ts'
import { DAY, HOUR, dayOf, hashOf, priceIndex, visitorCut } from './prices.ts'

export const DEALS = {
  allDay: 3,
  flashHours: 6,
  /** Off the worth of the pieces, least and most. */
  cut: { allDay: [0.1, 0.16], flash: [0.2, 0.28] },
  /** Bundles a player can have of one deal. */
  bundles: { allDay: [2, 4], flash: [1, 2] },
  /** Each bundle bought makes the next this much dearer. */
  surge: 0.05,
} as const

export interface BulkDeal {
  /** Holds its day, so what was bought of it is never counted for another day's. */
  readonly id: string
  readonly good: GoodId
  readonly name: string
  readonly kind: 'all-day' | 'flash'
  /** Pieces in one bundle (for essence: how much essence). */
  readonly qty: number
  /** Bundles there are of it. */
  readonly bundles: number
  readonly cut: number
  /** Open from, and until (ms). */
  readonly from: number
  readonly until: number
}

/** Every deal of the day that `now` (ms) is in, the all-day ones first, then by the hour. */
export function getDailyDeals(faction: FactionId, seed: number, now: number = Date.now()): readonly BulkDeal[] {
  const day = dayOf(now)
  const rng = makeRng(hashOf('deals', faction, seed >>> 0, day))
  const pool = [...GOOD_IDS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const flashes = 24 / DEALS.flashHours
  return pool.slice(0, DEALS.allDay + flashes).map((id, i): BulkDeal => {
    const flash = i >= DEALS.allDay
    const g: CaravanGood = GOODS[id]
    const between = ([lo, hi]: readonly [number, number]): number => lo + (hi - lo) * rng()
    const [least, most, step] = g.lot
    const start = day * DAY + (flash ? (i - DEALS.allDay) * DEALS.flashHours * HOUR : 0)
    return {
      id: `d${day}-${id}`, good: id, name: g.bundle, kind: flash ? 'flash' : 'all-day',
      qty: least + step * Math.floor(rng() * ((most - least) / step + 1)),
      bundles: Math.round(between(flash ? DEALS.bundles.flash : DEALS.bundles.allDay)),
      cut: Math.round(between(flash ? DEALS.cut.flash : DEALS.cut.allDay) * 100) / 100,
      from: start, until: start + (flash ? DEALS.flashHours * HOUR : DAY),
    }
  })
}

export const isOpen = (d: BulkDeal, now: number): boolean => now >= d.from && now < d.until

export interface PriceTag {
  /** Gold for one bundle, and what the pieces are worth by themselves. */
  readonly gold: number
  readonly worth: number
  /** Whole percent under (or, below 0, over) that worth. */
  readonly saves: number
}

/** What the next bundle costs: the cut, the day's price, a visitor's own discount and what was bought already. */
export function dealPrice(faction: FactionId, seed: number, d: BulkDeal, now: number, bought = 0, visitor?: FactionId | null): PriceTag {
  const g = GOODS[d.good]
  const worth = g.worth * d.qty
  const share = (1 - d.cut) * priceIndex(faction, seed, d.good, now) * visitorCut(visitor, d.good) * (1 + DEALS.surge * Math.max(0, bought))
  const gold = Math.ceil(worth * Math.max(g.floor, share) - 1e-9)
  return { gold, worth, saves: Math.round((1 - gold / worth) * 100) }
}
