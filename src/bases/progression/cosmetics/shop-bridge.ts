// Between these looks and the shop (`src/shop`), which knows nothing of them: one purse of Shards for both, the looks
// in the shop's own words, and what a hero shows when something of each is worn. Tests in cosmetics.test.ts.

import { itemOf, type Dye, type ShopItem, type Slot, type TrailKind } from '../../../shop/catalog.ts'
import { SHOP_KEY, type ShopState } from '../../../shop/economy.ts'
import { readShop } from '../../../shop/store.ts'
import type { RoleId } from '../../../game/motion-roles.ts'
import { toElement, type FactionId } from '../../core/index.ts'
import { wornLooks, type CosmeticLook, type CosmeticsState, type Hood, type LookKind, type ShardPurse } from './cosmetics.ts'

const SHOP_SLOT: Readonly<Record<LookKind, Slot>> = { skin: 'outfit', robe: 'outfit', trail: 'trail', victory: 'stance' }

/**
 * The shop's Shards as our purse. The shop has no call that changes them, so this changes that one number in what it
 * stored and has it read again; the rest (Coins above all, which may be another module's) stays as it was. A shop
 * panel that is open is not told and shows the new count when it is next painted.
 */
export const shopPurse: ShardPurse = {
  shards: () => readShop().shards,
  change(by) {
    const shop = readShop()
    const shards = shop.shards + by
    if (!Number.isSafeInteger(by) || !Number.isSafeInteger(shards) || shards < 0) return false
    try {
      const text = localStorage.getItem(SHOP_KEY)
      // (nothing stored yet: the shop's fresh state, without Coins that a joined purse keeps itself)
      const stored: object = text ? JSON.parse(text) : { ...shop, coins: 0 }
      localStorage.setItem(SHOP_KEY, JSON.stringify({ ...stored, shards }))
    } catch {
      return false // private mode, storage full, or not JSON
    }
    return readShop().shards === shards
  },
}

/** A look as an item the shop's panel could list; null for one that no Shards can buy. Buying goes through `buyLook`:
 *  the shop's own `buy` knows only its own catalog. */
export function toShopItem(look: CosmeticLook): ShopItem | null {
  if (look.shards === undefined) return null
  const { id, name, note, swatch } = look
  const item: ShopItem = { id, name, note, swatch, el: toElement(look.faction), slot: SHOP_SLOT[look.kind], price: look.shards, money: 'shards' }
  if (look.kind === 'trail') return { ...item, trail: look.trail }
  if (look.kind === 'victory') return { ...item, stance: look.stance }
  return { ...item, dye: { ...look.dye } }
}

/** What to draw on a hero, in the words of the shop's `dyeBody`, `Trail` and `stance`. */
export interface HeroLook {
  /** In the order `dyeBody` takes them: the clothes, then the shop's armour finish. */
  dyes: Readonly<Dye>[]
  hood: Hood | null
  trail: TrailKind | null
  stance: RoleId | null
}

/** What a faction's hero looks like. In each slot a look from here goes before the shop's; the shop's armour finish,
 *  which has no rival here, stays on over either. */
export function heroLook(s: CosmeticsState, faction: FactionId, shop: Pick<ShopState, 'worn'>): HeroLook {
  const worn = shop.worn[toElement(faction)]
  let dye = itemOf(worn.outfit)?.dye
  let hood: Hood | null = null
  let trail = itemOf(worn.trail)?.trail ?? null
  let stance = itemOf(worn.stance)?.stance ?? null
  for (const look of wornLooks(s, faction)) {
    if (look.kind === 'trail') trail = look.trail
    else if (look.kind === 'victory') stance = look.stance
    else {
      dye = look.dye
      hood = look.kind === 'robe' ? look.hood : null
    }
  }
  return { dyes: [dye, itemOf(worn.armor)?.dye].filter((d): d is Dye => d !== undefined), hood, trail, stance }
}
