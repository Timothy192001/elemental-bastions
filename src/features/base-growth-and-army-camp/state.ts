// Reads how far the player's base has come. It only reads: the Citadel's level and the soldiers from the base's own
// profile, the victories from the save slot of the base in use, where the garrison's squads count them.
import { troopTotal } from '../../bases/army/roster/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { activeBase, loadBaseSlots } from '../../bases/city-expansion/base-save-slots/index.ts'
import type { Profile } from '../../bases/integration/stage2/profile.ts'
import type { FeatureContext } from '../types.ts'
import { growthOf, type Growth } from './rules.ts'

/** Among a base's extras: `{ wins }`, one for each match won and each raid held. */
const VICTORIES = 'garrison-squad-banner'

const attempt = <T>(read: () => T): T | undefined => {
  try {
    return read()
  } catch {
    return undefined
  }
}

/** Never throws: what cannot be read is a starter's. */
export function readGrowth(ctx: Pick<FeatureContext, 'hook'>, faction: FactionId): Growth {
  const profile = attempt(() => ctx.hook<{ profile?: Profile } | null>('baseInfo')?.profile)
  const roster = profile?.rosters?.[faction]
  return growthOf(
    profile?.levels?.['citadel-vault'],
    attempt(() => (activeBase(loadBaseSlots()).extras[VICTORIES] as { wins?: unknown } | undefined)?.wins),
    attempt(() => (roster ? troopTotal(roster.troops) : 0)),
  )
}
