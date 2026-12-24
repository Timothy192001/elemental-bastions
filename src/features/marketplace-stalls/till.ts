// The stall's `Till` in the running game: the one wallet of Coins (src/progression), the shop's looks, and the base's
// vault and store room, each changed only by its own rules.
import { ROOM, commit, readMarket } from '../../bases/city-expansion/marketplace-shop/index.ts'
import { earn, vaultOf } from '../../bases/integration/stage2/rules.ts'
import { getProgression, readProgression, saveProgression } from '../../progression/store.ts'
import { itemOf } from '../../shop/catalog.ts'
import { isWorn } from '../../shop/economy.ts'
import { buy, getShop, readShop, wear } from '../../shop/store.ts'
import type { Till } from './trade.ts'

export const gameTill: Till = {
  coins() {
    readShop() // (another tab may have spent some)
    return readProgression().coins
  },
  setCoins(n) {
    const p = getProgression()
    if (p.coins !== n) saveProgression({ ...p, coins: n })
  },
  owns: (id) => getShop().owned.includes(id),
  wears(id) {
    const i = itemOf(id)
    return !!i && isWorn(getShop(), i)
  },
  buyLook: buy,
  wear,
  deliver({ supply, name }) {
    if (!supply) return null
    const was = readMarket()
    const { gold = 0, essence = 0, material, count = 0 } = supply
    const cap = vaultOf(was.profile)
    const { wallet } = was.profile
    if ((gold && wallet.gold + gold > cap.gold) || (essence && wallet.essence + essence > cap.essence)) return 'Your vault has no room for it.'
    if (material && was.stock[material] + count > ROOM.materials) return 'Your store room has no room for it.'
    const next = {
      profile: gold || essence ? earn(was.profile, { gold, essence }, `Daily Stall: ${name}`).profile : was.profile,
      stock: material ? { ...was.stock, [material]: was.stock[material] + count } : was.stock,
    }
    return commit(was, next) ? null : 'This device could not keep it.'
  },
}
