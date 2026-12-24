// The yard's pay into the player's base: straight into the one saved profile, by its own rules (the vault is the cap).
// That profile is read from storage each time by everybody, so nothing open elsewhere is overwritten.
import type { Resources } from '../../core/index.ts'
import { loadProfile, saveProfile } from '../../integration/stage2/profile.ts'
import { earn } from '../../integration/stage2/rules.ts'

/** Adds what the vault has room for, and says how much that was. */
export function payIntoBase(gain: Readonly<Resources>, reason = 'Training yard drill'): Resources {
  if (gain.gold <= 0 && gain.essence <= 0) return { gold: 0, essence: 0 }
  const { profile, added } = earn(loadProfile(Date.now()), gain, reason)
  if (added.gold > 0 || added.essence > 0) saveProfile(profile)
  return added
}
