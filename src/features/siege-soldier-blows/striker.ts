// Who strikes the blows that are taken down: a fresh fighter of the element on the motion library, moved by the same
// `CaptainAnimator` that moves the hero.
import * as THREE from 'three'
import { loadCaptain, makeCaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { gameShelf, wearMotion } from '../../game/motion-body.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { forgeManifest, forgeReady, forgeSources, forgeStatus } from '../../game/motion-loader.ts'
import type { Striker } from './bake.ts'
import { lasts } from './rules.ts'

/** Null when there is no such body or it cannot be put on the library (then the soldiers keep their one punch). */
export async function strikerFor(el: ElementId): Promise<Striker | null> {
  const cap = await loadCaptain(el)
  if (!cap) return null
  // (whom crowd.ts baked: `MotionStage` asks for the fighter in the same way)
  const id = pickCharacter(forgeStatus().characters, el, 'trial')
  await forgeReady(id)
  const shelf = await gameShelf()
  if (!shelf || !wearMotion(cap, shelf, { id, sources: forgeSources(id), manifest: forgeManifest(id) })) return null
  const holder = new THREE.Group()
  holder.add(cap.root)
  const state = Object.assign(makeCaptainState(), { alive: true, grounded: true, foeDist: 2, groundAt: () => 0 })
  return {
    root: holder,
    pose(step, t, dt) {
      state.comboStep = step
      state.comboT = t
      state.comboDur = step < 0 ? 0.5 : lasts(el, step)
      cap.animator.update(dt, state)
    },
  }
}
