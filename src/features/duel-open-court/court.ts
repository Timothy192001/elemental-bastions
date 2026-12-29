// Pure but for the scene's objects: takes the Heartstone off a duel's court, stone, light and what fighters bump into.
import type { Object3D } from 'three'
import { CORE_BODY } from '../../game/arena.ts'

interface Circle { x: number; z: number; r: number }

/** Where its circle waits meanwhile: far outside every map (`placeCores` in world.ts brings it back for each match). */
export const AWAY = 4000

/** Every core of the world that stands (four: the one shown is the player's, the others wait hidden outside the walls). */
const coresOf = (scene: Object3D): Object3D[] => scene.getObjectsByProperty('name', CORE_BODY)

export class OpenCourt {
  private cores: Object3D[] = []
  private readonly gone = new Set<Object3D>()

  constructor(private readonly scene: Object3D) {}

  /** Each frame of a duel: a round never brings it back, but a rematch and a new map do. */
  clear(): void {
    if (!this.cores[0]?.parent) {
      this.gone.clear()
      this.cores = coresOf(this.scene)
    }
    for (let i = 0; i < this.cores.length; i++) {
      const core = this.cores[i]
      if (!core.visible) continue
      const solid = core.userData.solid as Circle | undefined
      if (!solid) continue // (seen and not solid would be as wrong as the other way round)
      // (the game puts out the light of a core that is not shown, and leaves it in the scene: no shader is made again)
      core.visible = false
      solid.x = solid.z = AWAY
      this.gone.add(core)
    }
  }

  /** The duel is over: whatever the next match has not set down again itself goes back where it stood. */
  restore(): void {
    for (const core of this.gone) {
      const solid = core.userData.solid as Circle
      if (solid.x !== AWAY) continue
      solid.x = core.position.x
      solid.z = core.position.z
      core.visible = true
    }
    this.gone.clear()
    this.cores = []
  }
}
