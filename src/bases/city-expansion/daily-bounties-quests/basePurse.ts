// The player's own purse for the board: gold into the base's vault, Shards into the shop's purse, where they live.
import { joinPurse } from '../../../progression/purse.ts'
import { getBuildingStats } from '../../economy/upgrades/index.ts'
import { stage2 } from '../../integration/stage2/index.ts'
import { shopPurse } from '../../progression/cosmetics/index.ts'
import type { BountyPurse } from './bountyStore.ts'

export const basePurse: BountyPurse = {
  room() {
    const { levels, wallet } = stage2.load()
    return Math.max(0, getBuildingStats('citadel-vault', levels['citadel-vault']).goldCap - wallet.gold)
  },
  pay({ gold, shards }, reason) {
    // (Shards first: only they can be refused, for the caller has asked for `room`)
    if (shards > 0) {
      if (!shopPurse.change(shards)) return false
      joinPurse() // (tells the menu's wallet)
    }
    if (gold > 0) stage2.earn({ gold, essence: 0 }, reason)
    return true
  },
}
