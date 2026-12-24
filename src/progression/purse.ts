// One wallet: the shop (src/shop) spends the Mastery Coins earned here. What was in the shop's own purse moves over once.

import { usePurse, type Purse } from '../shop/store.ts'
import { getProgression, onProgression, readProgression, saveProgression } from './store.ts'

const purse: Purse = {
  coins: () => getProgression().coins,
  setCoins(n) {
    const p = readProgression()
    if (p.coins !== n) saveProgression({ ...p, coins: n })
  },
  onChange: onProgression,
}

export function joinPurse(): void {
  readProgression()
  usePurse(purse)
}
