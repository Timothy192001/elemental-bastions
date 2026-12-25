// Sees defenses end (pure): the raid on the walkable city's walls, and the base's own siege with the player behind its walls.
// It only looks. Practice, matches from the menu and a siege that was given up are no reason to celebrate.
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { BaseFight } from '../../bases/integration/stage2/index.ts'
import type { RaidState } from './fair.ts'
import type { Won } from './rules.ts'

export type RaidLook = Pick<CityDefense, 'report'> & { raid: Pick<CityDefense['raid'], 'over' | 'phase'> }
export interface SiegeLook {
  o: { player?: string | null }
  result: { winner: string } | null
  /** how much of the base was brought down, 0..1 */
  destroyed?: number
}

export interface Ends {
  /** `gate`: how much of it still stands, 0..1 */
  held(faction: FactionId, won: Won, gate: number): void
  lost(faction: FactionId): void
}

export class DefenseWatch {
  private readonly ends: Ends
  private seen: RaidLook | null = null
  private done = false

  constructor(ends: Ends) {
    this.ends = ends
  }

  /** Every frame in the city. */
  raid(now: RaidLook | null, faction: () => FactionId): RaidState {
    if (!now) {
      this.seen = null
      return 'none'
    }
    const { over, phase } = now.raid
    if (!over) return 'fighting'
    const held = phase === 'held'
    if (now !== this.seen) {
      this.seen = now
      if (held) this.ends.held(faction(), 'raid', now.report().gate)
      else this.ends.lost(faction())
    }
    return held ? 'held' : 'lost'
  }

  /** Every frame of a match. */
  siege(phase: string, match: () => SiegeLook | null, fight: () => BaseFight | null): void {
    if (phase !== 'ending' && phase !== 'ended') {
      this.done = false
      return
    }
    if (this.done) return
    this.done = true
    const m = match()
    if (!m?.result || m.o.player !== 'defender') return
    const what = fight()
    if (what?.kind !== 'siege' || what.side !== 'defender') return
    if (m.result.winner === 'defender') this.ends.held(what.faction, 'siege', 1 - (m.destroyed ?? 0))
    else this.ends.lost(what.faction)
  }

  away(): void {
    this.seen = null
    this.done = false
  }
}
