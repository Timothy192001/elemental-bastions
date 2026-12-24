// Every table of the game's content in one place. Import from here. How to add an entry: README.md.
import { BOSSES, checkBosses } from './bosses.ts'
import { BUILDINGS, checkBuildings } from './buildings.ts'
import { FACTIONS, checkFactions } from './factions.ts'
import { lookup } from './schema.ts'
import { TRAPS, checkTraps } from './traps.ts'
import { CAMPAIGN_WAVES, CHAPTERS, checkWaves } from './waves.ts'

export { BOSSES, NEW_BOSSES, bossById, bossEntryHealth, checkBosses, type BossEntry } from './bosses.ts'
export { BUILDINGS, NEW_BUILDINGS, buildingById, checkBuildings, type BuildingEntry } from './buildings.ts'
export { FACTIONS, checkFactions, factionById, type FactionEntry } from './factions.ts'
export { NEW_TRAPS, TRAPS, checkTraps, trapById, type TrapEntry } from './traps.ts'
export { CAMPAIGN_WAVES, CHAPTERS, chapterById, checkWaves, waveById, waveThreat, wavesOf, type ChapterEntry, type WaveEntry } from './waves.ts'

export const CONTENT = { factions: FACTIONS, buildings: BUILDINGS, traps: TRAPS, bosses: BOSSES, chapters: CHAPTERS, waves: CAMPAIGN_WAVES } as const
export type Content = typeof CONTENT

/** Everything that is wrong with the tables, one line each; empty when all is well. */
export function checkContent(c: Content = CONTENT): string[] {
  return [
    ...checkFactions(c.factions), ...checkBuildings(c.buildings), ...checkTraps(c.traps), ...checkBosses(c.bosses),
    ...checkWaves(c.waves, c.chapters, lookup(c.bosses.filter(Boolean))),
  ]
}
