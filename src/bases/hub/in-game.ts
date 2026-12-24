// The base's building screens in the running game. There is no base to walk about in yet, so only the test hook
// `openBase` opens them. What is ordered here lasts until the page closes: the Elemental Bases save has no place for
// camps or forged pieces yet, and keeping only the spent gold would cheat the player.
import { loadBasesSave } from '../factions/save/index.ts'
import { newHubState, type BuildingId, type HubState } from './buildings.ts'
import { createBaseHub, type BaseHub } from './hub.ts'

let hub: BaseHub | null = null
let state: HubState | null = null
let reduceMotion = false

const read = (): HubState => (state ??= newHubState(loadBasesSave().resources, Date.now()))

/** Open the screen at this place. False with no faction chosen, no such screen, or another one open. */
export function openBase(place: string, o: { reduceMotion?: boolean } = {}): boolean {
  reduceMotion = !!o.reduceMotion
  hub ??= createBaseHub({
    faction: () => loadBasesSave().faction,
    read,
    write: (s) => void (state = s),
    reduceMotion: () => reduceMotion,
  })
  return hub.open(place)
}

export const baseHubOpen = (): boolean => !!hub?.isOpen

export function closeBaseHub(): void {
  hub?.close()
}

/** For the test hook. */
export const baseHubInfo = (): { building: BuildingId | null; state: HubState } => ({ building: hub?.building ?? null, state: read() })
