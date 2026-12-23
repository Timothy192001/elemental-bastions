// What the game sees of an arena made through the Map Forge loader: `MapDef.forge` (map-defs.ts). Everything here is
// asked for by the few wiring points in the game (terrain.ts, world.ts, game.ts); how it is made is this folder's own.
import type * as THREE from 'three'
import type { SkyLook } from '../game/sky.ts'
import type { ConcreteTier } from '../game/perf.ts'
import type { Surface } from '../game/footsteps.ts'
import type { Circle } from './layout.ts'
import type { ArenaStarts } from './spawns.ts'

export interface ForgeArena {
  /** The arena's own light (in place of one of sky.ts `SKIES`). */
  readonly sky: SkyLook
  /** Fetch and work out everything heavy. Once it has resolved the arena can be played; again costs nothing. */
  load(): Promise<void>
  readonly ready: boolean
  /** Mountains past the edge (known once it is loaded). */
  readonly ridges: boolean
  heightAt(x: number, z: number): number
  /** Circles that block (empty until it is loaded). */
  readonly colliders: readonly Circle[]
  /** Where duels start and the horde comes in. */
  readonly starts: ArenaStarts
  /** Standing in its water. */
  wetAt(x: number, z: number): boolean
  /** The ground underfoot, for footsteps. */
  surfaceAt(x: number, z: number): Surface
  /** The ground's colour (0xRRGGBB), for dust and thrown earth. */
  colorAt(x: number, z: number): number
  /** Put it in the scene. */
  build(scene: THREE.Scene, tier: ConcreteTier): ArenaLooks
  /** Let go of what `load` made (another map is being played). */
  release(): void
}

export interface ArenaLooks {
  readonly group: THREE.Group
  /** Hot spots for the heat shimmer. */
  readonly heat: { x: number; y: number; z: number; r: number }[]
  /** Once a frame, after the camera has been placed. */
  update(time: number, camera: THREE.Camera): void
  setTier(tier: ConcreteTier): void
  /** Take the picture that still water mirrors (once, after the sky is set). */
  photograph(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: THREE.Object3D): void
  /** Triangles, instances and draw calls of the assets, for the test hook. */
  info(): Record<string, number>
  dispose(): void
}
