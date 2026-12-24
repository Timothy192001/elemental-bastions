// What is thrown or shot from the upper wall (pure data). Metres, seconds, radians.
import type { FactionId } from '../../core/index.ts'

export type WallShotKind = 'ability' | 'cannon'

export interface WallShotSpec {
  faction: FactionId
  kind: WallShotKind
  /** The fastest it leaves, and the pull on it. Its level reach is about speed² / gravity. */
  speed: number
  gravity: number
  /** Radius of the splash: what the reticle shows and what the blow should use. */
  radius: number
  /** How far down and up it can be let go. */
  pitch: readonly [down: number, up: number]
  /** The angle it is let go at where nothing is in the way. Hands only: they throw as softly as the arc asks. */
  loose: number
  /** Always leaves at full speed (a cannon's charge): then only two angles reach a spot. */
  fixedCharge: boolean
  /** Share of speed gained for each metre the mark lies below, up to `PLUNGE.loftMost`. 0: only what falling gives. */
  loft: number
}

const throwOf = (faction: FactionId, speed: number, gravity: number, radius: number, loose: number): WallShotSpec => ({
  faction, kind: 'ability', speed, gravity, radius, loose, pitch: [-1.2, 1.25], fixedCharge: false, loft: 0.012,
})
const shellOf = (faction: FactionId, radius: number): WallShotSpec => ({
  faction, kind: 'cannon', speed: 34, gravity: 14, radius, loose: 0, pitch: [-0.5, 0.6], fixedCharge: true, loft: 0,
})

export const WALL_SHOTS: Readonly<Record<FactionId, Readonly<Record<WallShotKind, Readonly<WallShotSpec>>>>> = {
  // a lobbed ball of fire
  flame: { ability: throwOf('flame', 24, 16, 3.2, 0.5), cannon: shellOf('flame', 4.6) },
  // a lance, nearly straight
  tide: { ability: throwOf('tide', 28, 17, 2.4, 0.05), cannon: shellOf('tide', 5.4) },
  // the heaviest and the shortest
  stone: { ability: throwOf('stone', 25, 20, 3, 0.62), cannon: shellOf('stone', 3.8) },
  gale: { ability: throwOf('gale', 25, 14, 3.6, 0.2), cannon: shellOf('gale', 6.5) },
}
