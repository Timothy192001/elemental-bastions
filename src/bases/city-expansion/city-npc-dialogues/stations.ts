// Where the four stations are and who may speak there (pure). Metres, as in the base's layout.
import type { BaseLayout, ZoneId } from '../../layout/index.ts'
import type { StationId } from './factionNpcLines.ts'

export interface Spot {
  x: number
  z: number
}

export interface CalloutStation {
  id: StationId
  /** coming near any of these is walking up to the station */
  spots: readonly Spot[]
  /** where its people stand; the callout floats over the nearest one */
  voices: readonly Spot[]
}

/** The names other modules have for the same four places. */
const ALIAS: Readonly<Record<string, StationId>> = {
  blacksmith: 'blacksmith', workshop: 'blacksmith',
  marketplace: 'marketplace',
  training: 'training', 'training-ground': 'training', army: 'training',
  'war-gate': 'war-gate',
}

/** The station behind a layout's zone, a walker's prompt or a hub's station; null for any other place. */
export const stationOf = (place: string): StationId | null => (Object.hasOwn(ALIAS, place) ? ALIAS[place] : null)

/** The four stations of a starter base (`starterBaseLayout`). */
export function stationsFromLayout(layout: Pick<BaseLayout, 'interactions' | 'npcs'>): CalloutStation[] {
  const zones: readonly ZoneId[] = ['workshop', 'marketplace', 'training-ground', 'war-gate']
  return zones.map((zone) => {
    const at = (list: readonly (Spot & { zone: ZoneId })[]): Spot[] => list.filter((p) => p.zone === zone).map(({ x, z }) => ({ x, z }))
    const voices = at(layout.npcs)
    return { id: stationOf(zone)!, spots: [...at(layout.interactions), ...voices], voices }
  })
}
