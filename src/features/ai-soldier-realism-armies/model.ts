// The body whose stride is taken down: a fresh fighter of the element, on the motion library, moved by the same
// `CaptainAnimator` that moves the hero, robe and hands and all. Only while the crowd is baked.
import * as THREE from 'three'
import { loadCaptain, makeCaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { gameShelf, wearMotion, type LibraryShelf } from '../../game/motion-body.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import type { MotionGraph } from '../../game/motion-types.ts'
import { forgeManifest, forgeReady, forgeSources, forgeStatus } from '../../game/motion-loader.ts'
import type { Model } from './refit.ts'

/** From this pace on the hero is told to sprint (m/s). */
const SPRINT = 4.4

/** The left boot of a graph that knows its feet carries weight. */
export function leftStands(graph: MotionGraph): boolean {
  return !!(graph as { legs?: { stands(side: 0 | 1): boolean } }).legs?.stands(0)
}

let shelf: Promise<LibraryShelf | null> | null = null

/** Null when there is no such body or it cannot be put on the library (then the soldier keeps his old clips). */
export async function walkerFor(el: ElementId): Promise<Model | null> {
  const cap = await loadCaptain(el)
  if (!cap) return null
  // (whom crowd.ts baked: `MotionStage` asks for the fighter in the same way)
  const id = pickCharacter(forgeStatus().characters, el, 'trial')
  await forgeReady(id)
  const clips = await (shelf ??= gameShelf().catch(() => null))
  const drive = clips && wearMotion(cap, clips, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
  if (!drive) return null
  const holder = new THREE.Group()
  holder.add(cap.root)
  // (as the hero in a match with a foe about: the same carriage, no idling)
  const state = Object.assign(makeCaptainState(), { alive: true, grounded: true, foeDist: 4, groundAt: () => 0 })
  return {
    root: cap.root,
    holder,
    step(speed, dt) {
      holder.position.z += speed * dt
      holder.updateMatrixWorld(true)
      state.speed = speed
      drive.wish(0, 1, speed >= SPRINT)
      cap.animator.update(dt, state)
    },
    stands: () => leftStands(drive.body.graph),
  }
}

/** The clips that were read for this are let go once every soldier has his. */
export const doneWalking = (): void => {
  shelf = null
}
