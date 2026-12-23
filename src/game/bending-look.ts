// The seam between Trial 2's bending rules and everything that shows them. The rules (`bending-world.ts`) keep a plain
// list of things and a list of happenings; a `BendLook` draws them. Types only: nothing here runs.

import type * as THREE from 'three'
import type { AudioBus } from './audio.ts'
import type { AirVisuals } from './air-visuals.ts'
import type { EarthVisuals } from './earth-visuals.ts'
import type { FireVisuals } from './fire-visuals.ts'
import type { FxBus } from './fx.ts'
import type { WaterVisuals } from './water-visuals.ts'
import type { BendFx, BendThing } from './bending-world.ts'

/** A spot on a fighter's body. */
export type BendPart = 'handL' | 'handR' | 'elbowL' | 'elbowR' | 'chest' | 'head' | 'hips' | 'footL' | 'footR'

/** Where the fighters' bodies are right now, in world space. */
export interface BendBodies {
  /** The spot of a fighter's body as it is drawn; false (and `out` untouched) when there is no such fighter. */
  part(id: number, part: BendPart, out: THREE.Vector3): boolean
}

/** What a look may draw with (all shared with the rest of the game, so none of it needs warming up again). */
export interface BendKit {
  scene: THREE.Scene
  /** additive particles: light, spray, glints */
  fx: FxBus
  /** normal-blend particles: dust, smoke, mist, grit */
  smoke: FxBus
  earth: EarthVisuals
  water: WaterVisuals
  fire: FireVisuals
  air: AirVisuals
}

export interface BendLook {
  /** Something happened: called once for each, in the tick it happened in, before that tick's `sync`. */
  event(e: BendFx, bodies: BendBodies): void
  /** Every tick: draw exactly the things in the list (a thing that has left the list is gone). `time` is game time (s). */
  sync(things: readonly BendThing[], bodies: BendBodies, dt: number, time: number): void
  /** Take everything away at once (a new round, leaving the mode). */
  clear(): void
  /** Quality tier: how much of a burst to draw. */
  setTier(tier: 'low' | 'medium' | 'high'): void
  /** Compile every shape's shader ahead of the fight, so the first use of a move does not stall a phone. */
  warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void>
  /** counts for the test hook */
  info(): Record<string, number>
}

export type BendAudio = Pick<AudioBus, 'element'>
