// When the Arena's result offers its two ways on, and what is left to do on the way back to the doors. Pure.

/** A press this soon (ms) after the end was still meant for the fight; the game holds its own rematch back as long. */
export const EARLY = 500

/** What is read of the base's fight (`baseInfo().fight`). */
export interface Fight {
  state: string
  what: { kind: string; config?: { mode: string } }
}

/** Is this the end of a 1v1, 2v2 or 3v3 that was entered through the Arena doors? Free Training has no result, and a
 *  Restart passes through 'ended' with its next match queued already: only a fight that was settled counts. */
export function isArenaResult(mode: string, phase: string, fight: Fight | null): boolean {
  if (mode !== 'duel' || phase !== 'ended' || fight?.state !== 'over' || fight.what.kind !== 'arena') return false
  const size = fight.what.config?.mode
  return size === '1v1' || size === '2v2' || size === '3v3'
}

/** On the way to the doors: 'open' them, 'wait' for the city to be built, or 'drop' it, for the player went elsewhere. */
export function toDoors(phase: string, mode: string, cityReady: boolean): 'open' | 'wait' | 'drop' {
  if (phase !== 'menu') return 'drop'
  if (mode !== 'city') return 'drop'
  return cityReady ? 'open' : 'wait'
}
