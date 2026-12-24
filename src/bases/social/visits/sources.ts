// Where other players' bases come from. It can only read: there is no way to send anything back to a base.
import { FACTION_IDS, FACTION_NAMES } from '../../core/index.ts'
import { SNAPSHOT_VERSION, readBaseSnapshot, type BaseSnapshot } from './snapshot.ts'

export interface VisitSource {
  /** The base with this id as it was received (it is checked by `readBaseSnapshot`), or null if there is none. */
  load(id: string, signal: AbortSignal): Promise<unknown>
}

/** Four computer-made bases, one a faction, for as long as no server keeps the players' own. */
export const NEIGHBOURS: readonly BaseSnapshot[] = FACTION_IDS.map((faction, i) => {
  const base = readBaseSnapshot({
    version: SNAPSHOT_VERSION,
    id: `neighbour-${faction}`,
    owner: `${FACTION_NAMES[faction]} Outpost`,
    faction,
    seed: 101 + i,
    level: i + 1,
  })
  if (!base) throw new Error(`No neighbour for ${faction}`)
  return base
})

export const neighbourSource: VisitSource = {
  load: async (id) => NEIGHBOURS.find((b) => b.id === id) ?? null,
}
