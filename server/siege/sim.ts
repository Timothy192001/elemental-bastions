// Online sieges: what a room needs from the siege's rules. The room is the referee's table (seats, time, connections);
// the siege itself is whatever stands behind this interface.

import type { SiegeCommand, SiegePlayer, SiegeRole } from './protocol.ts'

export interface SiegeSetup {
  seed: number
  /** `loadout` came from a page: read it as carefully as anything else from there */
  sides: Record<SiegeRole, SiegePlayer & { loadout: unknown }>
}

export interface SiegeSim {
  /** One side's order. Null when it is taken, else why not. */
  command(by: SiegeRole, c: SiegeCommand): string | null
  /** One fixed step (`SIEGE_ROOM.tickHz`); returns what happened. */
  step(dt: number): readonly unknown[]
  /** Everything `role` may see, as plain JSON. A page that comes back gets nothing but this. */
  snapshot(role: SiegeRole): unknown
  outcome(): { winner: SiegeRole; detail?: unknown } | null
}

export type MakeSiegeSim = (setup: SiegeSetup) => SiegeSim
