import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import { CHAMPIONS } from '../siege-champions/rules.ts'

export const NAMES: Readonly<Record<FactionId, string>> = {
  stone: 'Stone Colossus', flame: 'Flame Warlord', gale: 'Gale Tempest Warden', tide: 'Tide Leviathan Guard',
}

// Both hosts read these names when they construct the encounter and its bar.
// The lesser ranks keep their own titles. Leave any subsequent renaming alone.
export function nameChampions(): () => void {
  const restore: (() => void)[] = []
  for (const id of FACTION_IDS) {
    for (const entry of [SIEGE_BOSSES[id], CHAMPIONS[id]]) {
      const old = entry.name
      entry.name = NAMES[id]
      restore.push(() => { if (entry.name === NAMES[id]) entry.name = old })
    }
  }
  return () => { for (const undo of restore) undo() }
}
