// The Marketplace joined up: the screen, the rules and the save. The host only opens
// it. Everything is read from storage again for each press, so no other page's or screen's trade is lost.
import { joinPurse } from '../../../progression/purse.ts'
import type { FactionId } from '../../core/index.ts'
import { BUILDING_NAMES } from '../../economy/upgrades/index.ts'
import { loadBasesSave } from '../../factions/save/index.ts'
import { costText } from '../../integration/stage2/words.ts'
import { SLOT_OF, buyLook, equipLook, lookOf, shopPurse, unequipSlot } from '../../progression/cosmetics/index.ts'
import { commit, readMarket } from './marketStore.ts'
import { createShopModal, saleName, type ShopAct, type ShopModal, type ShopTab } from './shopModal.ts'
import { buyGoods, buyUpgrade, quoteBuy, quoteSell, sellGoods, type Market } from './trade.ts'

export interface MarketplaceHost {
  /** Whose market it is; the base save's faction by default. */
  faction?: () => FactionId | null
  /** The screen was closed: the walk can go on. */
  onClose?: () => void
  /** Something was traded and stored. */
  onTrade?: () => void
  parent?: HTMLElement
}

export interface Marketplace {
  /** False while no faction is chosen, or when it is open already. */
  open(tab?: ShopTab): boolean
  close(): void
  readonly isOpen: boolean
  destroy(): void
}

const NOT_KEPT = 'This device does not keep saves, so nothing was traded.'
const CHANGED = 'That changed in the meantime. Look again.'

export function createMarketplace(host: MarketplaceHost = {}): Marketplace {
  const faction = host.faction ?? ((): FactionId | null => loadBasesSave().faction)

  function keep(was: Market, next: Market, say: string): string {
    if (next === was) return CHANGED
    if (!commit(was, next)) return NOT_KEPT
    host.onTrade?.()
    return say
  }

  function act(a: ShopAct): string {
    const f = faction()
    if (!f) return CHANGED
    const m = readMarket()
    const { cosmetics } = m.profile
    const wearing = (next: typeof cosmetics): Market => (next === cosmetics ? m : { ...m, profile: { ...m.profile, cosmetics: next } })
    switch (a.do) {
      case 'upgrade': {
        const next = buyUpgrade(m, a.id, a.useMaterials)
        return keep(m, next, `${BUILDING_NAMES[a.id]} is now level ${next.profile.levels[a.id]}.`)
      }
      case 'buy': return keep(m, buyGoods(m, f, a.id, a.n), `Bought ${a.n} ${saleName(a.id)} for ${costText(quoteBuy(m, f, a.id, a.n).cost)}.`)
      case 'sell': return keep(m, sellGoods(m, a.id, a.n), `Sold ${a.n} ${saleName(a.id)} for ${costText(quoteSell(m, a.id, a.n).gain)}.`)
      case 'buy-look': {
        const r = buyLook(cosmetics, a.id, shopPurse)
        if (!r.ok) return r.error === 'purse' ? NOT_KEPT : CHANGED
        const say = keep(m, wearing(equipLook(r.state, a.id)), `${lookOf(a.id)!.name} is yours, and on.`)
        if (say === NOT_KEPT) shopPurse.change(r.shards)
        // (the menu's wallet is told of every change)
        joinPurse()
        return say
      }
      case 'wear': return keep(m, wearing(equipLook(cosmetics, a.id)), `${lookOf(a.id)?.name} is on.`)
      case 'take-off': {
        const look = lookOf(a.id)
        return look ? keep(m, wearing(unequipSlot(cosmetics, look.faction, SLOT_OF[look.kind])), `${look.name} is off.`) : CHANGED
      }
    }
  }

  // (made when it is first opened)
  let modal: ShopModal | null = null
  const theModal = (): ShopModal => (modal ??= createShopModal({
    parent: host.parent,
    view: () => ({ faction: faction() ?? 'stone', market: readMarket(), shards: shopPurse.shards() }),
    act,
    onClose: () => host.onClose?.(),
  }))

  return {
    open(tab) {
      if (modal?.isOpen || !faction()) return false
      theModal().open(tab)
      return true
    },
    close: () => modal?.close(),
    get isOpen() { return !!modal?.isOpen },
    destroy() {
      modal?.destroy()
      modal = null
    },
  }
}
