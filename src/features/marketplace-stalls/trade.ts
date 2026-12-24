// Buying at the stall. Every rule is here; the wallet, the shop's looks and the base's stores are behind `Till` (till.ts),
// so the tests bring their own. A purchase happens whole or not at all: goods first, then the Coins, both at once.
import type { FactionId } from '../../bases/core/index.ts'
import { POUCH, type Book } from './book.ts'
import { FEAST, dailyStock, untilMidnight, untilText, type FestId, type Offer, type Ware } from './stock.ts'

/** The rest of the game's purses and shelves. */
export interface Till {
  coins(): number
  setCoins(n: number): void
  owns(look: string): boolean
  wears(look: string): boolean
  /** Take the shop's full price for a look and hand it over; false if the shop said no. */
  buyLook(look: string): boolean
  wear(look: string): boolean
  /** Put a supply where it belongs; a sentence for the player if it could not be, and then nothing has changed. */
  deliver(ware: Ware): string | null
}

export type OfferState = 'buy' | 'short' | 'sold' | 'owned' | 'worn'
export interface OfferView extends Offer {
  state: OfferState
  /** how many are left today; looks are always one */
  left: number
  /** Coins still missing */
  lack: number
}
export interface StallView {
  faction: FactionId
  day: string
  coins: number
  until: string
  offers: OfferView[]
  pouch: { ware: Ware; n: number }[]
}
export interface Said {
  ok: boolean
  text: string
}

export class Dealer {
  private readonly till: Till
  private readonly book: Book
  private readonly now: () => Date
  private readonly dayOf: (d: Date) => string

  constructor(till: Till, book: Book, dayOf: (d: Date) => string, now: () => Date = () => new Date()) {
    this.till = till
    this.book = book
    this.dayOf = dayOf
    this.now = now
  }

  view(faction: FactionId): StallView {
    const now = this.now()
    const day = this.dayOf(now)
    const page = this.book.read(day)
    const coins = this.till.coins()
    return {
      faction, day, coins, until: untilText(untilMidnight(now)),
      offers: dailyStock(faction, day).map((o) => {
        const { ware, cost } = o
        const owned = !!ware.look && this.till.owns(ware.id)
        const left = ware.look ? (owned ? 0 : 1) : ware.limit - (page.bought[ware.id] ?? 0)
        const lack = Math.max(0, cost - coins)
        const state = owned ? (this.till.wears(ware.id) ? 'worn' : 'owned') : left <= 0 ? 'sold' : lack ? 'short' : 'buy'
        return { ...o, left, lack, state }
      }),
      pouch: FEAST.flatMap((ware) => {
        const n = page.pouch[ware.fest!.id] ?? 0
        return n ? [{ ware, n }] : []
      }),
    }
  }

  /** `cost`: the price the player saw. A stall that has changed since (midnight) sells nothing by surprise. */
  buy(faction: FactionId, id: string, cost: number): Said {
    const view = this.view(faction)
    const o = view.offers.find((x) => x.ware.id === id)
    if (!o || o.cost !== cost) return { ok: false, text: 'The stock has just changed. Have another look.' }
    const { ware } = o
    if (o.state === 'short') return { ok: false, text: `You need ${o.lack} more Coins.` }
    if (o.state !== 'buy') return { ok: false, text: o.state === 'sold' ? 'Sold out until tomorrow.' : 'You have it already.' }
    if (ware.look) {
      // the shop takes its own price, so what is off comes first; and goes back if the shop says no
      this.till.setCoins(view.coins + ware.price - cost)
      if (!this.till.buyLook(id)) {
        this.till.setCoins(view.coins)
        return { ok: false, text: 'The shop could not hand it over.' }
      }
      return { ok: true, text: `${ware.name} is yours, and on in your next fight.` }
    }
    const page = this.book.read(view.day)
    const have = ware.fest ? (page.pouch[ware.fest.id] ?? 0) : 0
    if (ware.fest && have + ware.fest.uses > POUCH) return { ok: false, text: 'Your pouch is full. Use some first.' }
    const wrong = ware.supply ? this.till.deliver(ware) : null
    if (wrong) return { ok: false, text: wrong }
    this.book.write({
      ...page, bought: { ...page.bought, [id]: (page.bought[id] ?? 0) + 1 },
      pouch: ware.fest ? { ...page.pouch, [ware.fest.id]: have + ware.fest.uses } : page.pouch,
    })
    this.till.setCoins(view.coins - cost)
    return { ok: true, text: ware.fest ? `${ware.name}: ${have + ware.fest.uses} in your pouch.` : `${ware.name} delivered.` }
  }

  wear(id: string): Said {
    return this.till.wear(id) ? { ok: true, text: 'On in your next fight.' } : { ok: false, text: 'It could not be put on.' }
  }

  /** Take one out of the pouch; false when there is none. */
  use(id: FestId): boolean {
    const page = this.book.read(this.dayOf(this.now()))
    const n = page.pouch[id] ?? 0
    if (!n) return false
    const pouch = { ...page.pouch, [id]: n - 1 }
    if (n === 1) delete pouch[id]
    this.book.write({ ...page, pouch })
    return true
  }
}
