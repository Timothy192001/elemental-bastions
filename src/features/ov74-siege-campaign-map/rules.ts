// The campaign as one road from stage to stage (pure: no DOM, no storage). The twelve strongholds, their stars, locks and
// save are the siege campaign's own (`single-player-campaign`); here is only what a siege has opened and where to go next.
import {
  MISSIONS, MOST_STARS, REGIONS, STAR_IDS, TIERS, campaignWon, missionLock, missionOf, nextMission, regionTaken, starCount, starsHeld,
  type CampaignMission, type MissionId, type Stars,
} from '../../bases/city-expansion/single-player-campaign/index.ts'

/** The campaign at one moment. What is open is kept too, for a new campaign rank changes what a Grand Citadel asks. */
export interface Standing {
  readonly stars: Stars
  readonly open: readonly MissionId[]
}

export const standingOf = (stars: Stars): Standing => ({ stars, open: MISSIONS.filter((m) => !missionLock(stars, m)).map((m) => m.id) })

export interface WayOn {
  /** What has changed on the map, or what the land's next stronghold still asks; empty when there is nothing to say. */
  news: string
  /** The button's word. */
  label: string
  /** The stronghold the map opens at. */
  to: MissionId
}

const both = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)
const taken = (s: Stars, m: CampaignMission): boolean => starsHeld(s, m.id).length > 0

/** After a siege of `at`. `was`: before it; null if nobody looked, and then nothing is called new. */
export function wayOn(was: Standing | null, stars: Stars, at: MissionId | null, won: boolean): WayOn {
  const here = missionOf(at)
  const next = nextMission(stars)
  if (!won) return { news: '', label: 'Campaign map', to: here?.id ?? next.id }

  const fresh = was ? MISSIONS.filter((m) => !was.open.includes(m.id) && !missionLock(stars, m)) : []
  const to = fresh.find((m) => m.faction === here?.faction) ?? next
  const lines: string[] = []
  if (was && campaignWon(stars) && !campaignWon(was.stars)) lines.push('All four lands are yours.')
  else if (was && here && regionTaken(stars, here.faction) && !regionTaken(was.stars, here.faction)) lines.push(`All of ${REGIONS[here.faction]} is yours.`)
  if (fresh.length) lines.push(`Now open: ${both(fresh.map((m) => m.name))}.`)
  else if (here) {
    const after = MISSIONS.find((m) => m.faction === here.faction && m.tier === TIERS[TIERS.indexOf(here.tier) + 1])
    const lock = after && missionLock(stars, after)
    if (lock) lines.push(`${after.name}: ${lock[0].toLowerCase()}${lock.slice(1)}.`)
  }
  return { news: lines.join(' '), label: taken(stars, to) ? 'Campaign map' : 'Next stage', to: to.id }
}

/** For the War Gate: "5/36", and the same for a screen reader. */
export function tally(stars: Stars): { text: string; spoken: string } {
  const n = starCount(stars)
  const left = MISSIONS.filter((m) => !taken(stars, m)).length
  return {
    text: `${n}/${MOST_STARS}`,
    spoken: `Campaign map: ${n} of ${MOST_STARS} stars, ${left ? `${left} of ${MISSIONS.length} strongholds left to take` : n < MISSIONS.length * STAR_IDS.length ? 'every stronghold taken' : 'every star won'}`,
  }
}
