// Pure but for the scene's objects: takes what is left of the match field's cores out of the way of a base siege.
import type { Object3D } from 'three'
import { CORE_BODY } from '../../game/arena.ts'
import type { Circle } from '../../game/sim.ts'

/** Where their circles wait meanwhile: far outside every map. (Not where `duel-open-court` leaves its own: that feature takes a
 *  circle at its own place for one it has to bring back, and would show the crystal in a siege that follows a duel.) */
export const OUT = 5000

/** Makes every core that is not shown stop being solid. Returns how many. */
export function clearYard(scene: Object3D): number {
  let n = 0
  for (const core of scene.getObjectsByProperty('name', CORE_BODY)) {
    const solid = core.userData.solid as Circle | undefined
    if (core.visible || !solid) continue
    solid.x = solid.z = OUT
    n++
  }
  return n
}

/** Back to where the cores stand, but for those the game has set down again itself (`placeCores` in world.ts). */
export function restoreYard(scene: Object3D): void {
  for (const core of scene.getObjectsByProperty('name', CORE_BODY)) {
    const solid = core.userData.solid as Circle | undefined
    if (solid?.x !== OUT) continue
    solid.x = core.position.x
    solid.z = core.position.z
  }
}
