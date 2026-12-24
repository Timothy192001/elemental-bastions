// Paying a bounty into the modules that hold a player's money and Skill Points (pure). For the host's `commit`.
import type { Resources } from '../../core/index.ts'
import { credit, type Wallet } from '../../economy/wallet/index.ts'
import { MASTERY, earnedPoints, type Mastery } from '../../progression/mastery/index.ts'
import type { BountyReward } from './bounties.ts'

/** The wallet's own storage table goes by base level; the vault's caps are the ones that count, so this is past it. */
const PAST_ITS_CAPS = 1e6

/** Gold and essence as far as the vault has room; a Skill Point as the insight that makes one (Mastery works its points
 *  out from insight, up to its lifetime limit). `paid` is what really went in. */
export function payBounty(
  purse: { wallet: Wallet; mastery: Mastery },
  reward: Readonly<BountyReward>,
  reason: string,
  caps?: Readonly<Partial<Resources>>,
): { wallet: Wallet; mastery: Mastery; paid: BountyReward } {
  const { wallet, mastery } = purse
  const fits = (c: 'gold' | 'essence'): number => Math.min(reward[c], Math.max(0, (caps?.[c] ?? Infinity) - wallet[c]))
  const gold = fits('gold')
  const essence = fits('essence')
  const { perPoint, mostPoints } = MASTERY.insight
  const next = { ...mastery, insight: Math.max(mastery.insight, Math.min(mostPoints * perPoint, mastery.insight + reward.skillPoints * perPoint)) }
  return {
    wallet: credit(wallet, { gold, essence }, reason, PAST_ITS_CAPS).wallet,
    mastery: next,
    paid: { gold, essence, skillPoints: earnedPoints(next) - earnedPoints(mastery) },
  }
}
