// What each of the four builders is handed, and what it hands back.
import type * as THREE from 'three'
import type { Rng } from '../../core/index.ts'
import type { Palette } from './materials.ts'
import type { CenterpieceQuality } from './specs.ts'

/** Where light comes from, for a host that places lamps of its own: a centrepiece adds none, for a changed number of
 *  lights makes three.js compile every shader anew. */
export interface GlowSpot { x: number; y: number; z: number; color: number; radius: number }

/** A column of hot air, in the shape `PostFX.setHeat` takes for its `fires`. */
export interface HeatSpot { x: number; y: number; z: number; r: number; h: number }

export interface BuildContext {
  /** everything goes in here, at scale 1 */
  root: THREE.Group
  palette: Palette
  rnd: Rng
  quality: CenterpieceQuality
  shadows: boolean
  /** one of three numbers, by quality */
  pick(low: number, medium: number, high: number): number
  /** called every frame with the time (s) */
  onMove(move: (time: number) => void): void
  /** the light it throws on its own stone: where, how far, its colour times its strength */
  lamp(x: number, y: number, z: number, reach: number, color: number, strength: number): void
  lights: GlowSpot[]
  heat: HeatSpot[]
}
