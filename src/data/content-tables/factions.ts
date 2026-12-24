// The four factions, one entry each, joined from what the game already says about them.
import { FACTION_COLORS, FACTION_IDS, FACTION_NAMES, toElement, type FactionColors, type FactionId, type StatBlock } from '../../bases/core/index.ts'
import { FACTION_STATS, STAT_TOTAL, STRENGTHS, WEAKNESSES, statTotal } from '../../bases/factions/stats/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { checkTable, color, lookup, oneOf, shape, text, whole } from './schema.ts'

export interface FactionEntry {
  readonly id: FactionId
  readonly element: ElementId
  readonly name: string
  readonly colors: Readonly<FactionColors>
  readonly stats: Readonly<StatBlock>
  readonly strengths: string
  readonly weaknesses: string
}

export const FACTIONS: readonly FactionEntry[] = FACTION_IDS.map((id) => ({
  id, element: toElement(id), name: FACTION_NAMES[id], colors: FACTION_COLORS[id], stats: FACTION_STATS[id], strengths: STRENGTHS[id], weaknesses: WEAKNESSES[id],
}))

export const factionById = lookup(FACTIONS)
export const factionId = oneOf(FACTION_IDS)

const bar = whole(0, 100)
const faction = shape<FactionEntry>({
  id: factionId,
  element: oneOf(['earth', 'fire', 'air', 'water']),
  name: text(24),
  colors: shape<FactionColors>({ main: color, dark: color, accent: color }),
  stats: shape<StatBlock>({ power: bar, defense: bar, agility: bar, health: bar, recovery: bar, endurance: bar }),
  strengths: text(),
  weaknesses: text(),
})

export function checkFactions(entries: readonly FactionEntry[]): string[] {
  const wrong = checkTable('faction', entries, faction, (f, path) => [
    ...(toElement(f.id) === f.element ? [] : [`${path}.element: the game's ${f.id} is ${toElement(f.id)}`]),
    ...(statTotal(f.stats) === STAT_TOTAL ? [] : [`${path}.stats: ${statTotal(f.stats)} points, every faction has ${STAT_TOTAL}`]),
  ])
  for (const id of FACTION_IDS) if (!entries.some((f) => f?.id === id)) wrong.push(`faction '${id}': is missing`)
  return wrong
}
