// The War Gate's campaign (pure: no DOM, no storage). The twelve bastions, what opens them and which are taken are the
// siege campaign's own (`single-player-campaign`); here is only which of them an attack marches on, and the words for it.
import {
  MISSIONS, STAR_IDS, TIERS, TIER_NAMES, missionFacts, missionLock, missionOf, nextMission, starsHeld,
  type CampaignMission, type MissionTier, type Stars,
} from '../../bases/city-expansion/single-player-campaign/index.ts'
import type { FactionId } from '../../bases/core/index.ts'

/** 'rival': the search for any base, as the gate had it before. */
export type Pick = FactionId | 'rival'

/** From the easiest to the hardest, as the campaign has them. */
export const LANDS: readonly FactionId[] = MISSIONS.filter((m) => m.tier === TIERS[0]).map((m) => m.faction)
export const PICKS: readonly Pick[] = [...LANDS, 'rival']

const missionIn = (land: FactionId, tier: MissionTier): CampaignMission => missionOf(`${land}-${tier}`)!
const taken = (s: Stars, m: CampaignMission): boolean => starsHeld(s, m.id).length > 0

/** One land's three badges, outpost to citadel: is it won? */
export const badges = (s: Stars, land: FactionId): boolean[] => TIERS.map((t) => taken(s, missionIn(land, t)))
export const takenCount = (s: Stars): number => MISSIONS.filter((m) => taken(s, m)).length

/** Where an attack on this land goes: its first bastion not yet taken; while that is shut, or all are taken, the easiest
 *  open one with a star still to win; else the hardest open one. An outpost is always open, so there always is one. */
export function targetIn(s: Stars, land: FactionId): CampaignMission {
  const open = TIERS.map((t) => missionIn(land, t)).filter((m) => !missionLock(s, m))
  return open.find((m) => !taken(s, m)) ?? open.find((m) => starsHeld(s, m.id).length < STAR_IDS.length) ?? open[open.length - 1]
}

/** The land that is chosen when the player has chosen none: the one with the easiest bastion left. */
export const pickOr = (s: Stars, pick: Pick | null): Pick => pick ?? nextMission(s).faction

export function words(s: Stars, pick: Pick): { name: string; text: string } {
  const count = `${takenCount(s)} of ${MISSIONS.length} bastions taken`
  if (pick === 'rival') return { name: 'Any rival', text: `Search for a base at your trophies. ${count}` }
  const m = targetIn(s, pick)
  const shut = TIERS.map((t) => missionIn(pick, t)).find((x) => !taken(s, x))
  const why = shut && missionLock(s, shut)
  const { soldiers, walls } = missionFacts(m)
  return { name: m.name, text: `${TIER_NAMES[m.tier]}: ${soldiers} defenders, walls level ${walls}. ${why ? `For the ${TIER_NAMES[shut.tier]}: ${why[0].toLowerCase()}${why.slice(1)}` : count}` }
}

// ---- the save: only the choice ------------------------------------------------------------------------------------------

export const PICK_VERSION = 1

/** Whatever was stored, made safe. */
export function readPick(text: string | null): Pick | null {
  try {
    const v = JSON.parse(text ?? 'null') as { version?: unknown; pick?: unknown } | null
    return v?.version === PICK_VERSION ? PICKS.find((p) => p === v.pick) ?? null : null
  } catch {
    return null
  }
}
