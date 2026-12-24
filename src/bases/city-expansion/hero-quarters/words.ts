// What the courtyard says about itself. Pure.
import { useSpots, type UseSpot } from './plan.ts'
import {
  GRADE_NAMES, LEVEL_SPECS, shownTrophies, standState, standsOf, streakBanners, trophiesInStore, type CityLevel, type HeroWear, type TrophyRecord,
} from './rules.ts'
import type { OwnedGear } from '../../blacksmith/crafting/index.ts'
import { FACTION_NAMES, type FactionId } from '../../core/index.ts'

export interface Quarters {
  faction: FactionId
  level: CityLevel
  wear: HeroWear
  gear: OwnedGear
  record: TrophyRecord
}

/** The prompt at a spot. */
export function labelAt(s: UseSpot, q: Quarters): string {
  if (s.kind === 'stand') return standState(standsOf(q.faction)[s.index], q.wear, q.faction, q.gear).label
  if (s.kind === 'monument') return `Look at the ${LEVEL_SPECS[q.level].monument}`
  if (s.kind === 'banners') {
    const { streak } = q.record
    return streak ? `Win streak: ${streak}` : 'Win streak banners'
  }
  const { trophy, grade } = shownTrophies(q.record, q.level)[s.index]
  return `${trophy.name}: ${GRADE_NAMES[grade]}`
}

/** The card at a spot that is only looked at; null at a stand. */
export function cardAt(s: UseSpot, q: Quarters): { title: string; lines: string[] } | null {
  const { record: r, level } = q
  if (s.kind === 'stand') return null
  if (s.kind === 'trophy') {
    const { trophy: t, grade } = shownTrophies(r, level)[s.index]
    const next = (t.at as readonly number[])[grade] as number | undefined
    const goal = next === undefined ? 'Nothing left to prove here.' : `${GRADE_NAMES[grade + 1]}: ${t.goal(next)} (${Math.min(t.count(r), next)} of ${next}).`
    return { title: grade ? `${t.name}, ${GRADE_NAMES[grade]}` : t.name, lines: grade ? [t.lore, goal] : [goal] }
  }
  if (s.kind === 'banners') {
    const { hung, poles } = streakBanners(r, level)
    return {
      title: r.streak ? `${r.streak} ${r.streak === 1 ? 'win' : 'wins'} in a row` : 'No streak yet',
      lines: [
        r.streak ? `${hung} of ${poles} poles fly your colours.` : 'Every siege won in a row hangs one more banner. A defeat takes them down.',
        `Best streak: ${r.bestStreak}.`,
      ],
    }
  }
  const stored = trophiesInStore(r, level)
  const lines = [level < 5 ? `City level ${level}. At level ${level + 1} the ${LEVEL_SPECS[(level + 1) as CityLevel].monument} stands here.` : 'City level 5. It can be seen from every gate.']
  if (stored) lines.push(`${stored} more ${stored === 1 ? 'trophy waits' : 'trophies wait'} for a plinth.`)
  return { title: `${FACTION_NAMES[q.faction]} ${LEVEL_SPECS[level].monument}`, lines }
}

export const spotOf = (faction: FactionId, level: CityLevel, zoneId: string): UseSpot | undefined => useSpots(faction, level).find((s) => s.zoneId === zoneId)
