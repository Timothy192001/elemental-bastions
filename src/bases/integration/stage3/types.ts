// What the siege of Stage 3 is told and what it tells. Pure.
import type { FactionId } from '../../core/index.ts'
import type { TroopCounts, TroopRole, TroopTier } from '../../army/roster/index.ts'
import type { SquadSetup } from '../../siege/defense/lanes/index.ts'
import type { Soldier, Steering } from '../../siege/squads/index.ts'
import type { SiegeEndReason, SiegePhase, SiegeSide } from '../../siege/core/index.ts'
import type { HeardFrom, SiegeHeard } from '../../siege/audio/index.ts'
import type { Sight } from '../../siege/counter-fire/index.ts'
import type { StanceId } from '../../war-gate/index.ts'

export type { SiegePhase, SiegeSide } from '../../siege/core/index.ts'

export interface MatchOptions {
  seed: number
  attacker: FactionId
  defender: FactionId
  /** Each side's soldiers, in squads of six at most. Too few are made up with levies, who are nobody's loss. */
  attackers: readonly SquadSetup[]
  defenders: readonly SquadSetup[]
  /** Levels of the base that is attacked, 1-10. */
  wallLevel: number
  turretLevel: number
  /** Whom a player leads; the computer leads the rest. Null: both, as in the simulations. */
  player: SiegeSide | null
  /** How well the computer plays its side(s). */
  trophies: { attack: number; defend: number }
  stance?: StanceId
  steering?: Steering
  /** What stands in the way of a shot; the simulation has its own. */
  sees?: Sight
  groundAt?: (x: number, z: number) => number
}

/** The player's own fighter, as the siege sees it: set it before every step. */
export interface HeroView {
  x: number
  z: number
  yaw: number
  up: boolean
}

/** Somebody to draw. The same objects every tick. */
export interface Figure {
  key: number
  side: SiegeSide
  /** The squad: its number picks details of the look. */
  squad: string
  role: TroopRole
  tier: TroopTier
  x: number
  z: number
  /** Height over the ground (the wall's top). */
  lift: number
  yaw: number
  scale: number
  /** m/s really covered; seconds into a blow, -1 none; seconds since a hit; seconds dead. */
  pace: number
  swing: number
  hitT: number
  alive: boolean
  deadT: number
  /** The squads' own soldier, whose clocks say more. */
  soldier: Soldier | null
}

/** Something the hero's blows can meet. */
export interface HeroTarget {
  id: number
  x: number
  z: number
  r: number
  tall: number
  thing: boolean
}

/** One of the modules' own events, as it came. */
export interface Happened {
  from: HeardFrom | 'traps' | 'stances' | 'inner' | 'shield' | 'champion'
  e: SiegeHeard
}

export interface MatchResult {
  winner: SiegeSide
  reason: SiegeEndReason | 'core-destroyed'
  endedIn: SiegePhase
  stage1Time: number
  stage2Time: number
  /** Of each side's own soldiers. */
  fallen: Record<SiegeSide, TroopCounts>
  deployed: Record<SiegeSide, number>
  survivors: Record<SiegeSide, number>
  turretsDestroyed: number
  /** The section that fell. */
  breached: string | null
  /** How much of the Citadel was taken, 0-1, and how much of the base was destroyed, 0-1. */
  captured: number
  destroyed: number
}
