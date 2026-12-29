// The body that stands for the figures: a fresh fighter of the element on the motion library, moved by the same
// `CaptainAnimator` that moves the hero, so guard, carriage, robe and hands are the game's own.
import * as THREE from 'three'
import { loadCaptain, makeCaptainState, type CaptainState } from '../../game/captain.ts'
import type { ElementId } from '../../game/elements.ts'
import { gameShelf, wearMotion, type MotionBody } from '../../game/motion-body.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { forgeManifest, forgeReady, forgeSources, forgeStatus } from '../../game/motion-loader.ts'
import { copyPose, makePose, type Pose } from '../../game/motion-pose.ts'
import { fingersOf } from '../hero-emotes/emotes.ts'
import type { Sitter } from './bake.ts'
import { figurePose, type Stances } from './poses.ts'

/** Seconds until a stance has come to rest, and one tick. */
const REST = 1.6
const TICK = 1 / 60

/** `step` moves the body on by a tick with that state; `root` holds it. */
export function sitterOf(root: THREE.Object3D, body: MotionBody, state: CaptainState, step: (dt: number) => void): Sitter {
  const { rest } = body
  const stand = (calm: boolean): Pose => {
    Object.assign(state, { alive: true, grounded: true, speed: 0, calm, foeDist: calm ? Infinity : 2 })
    for (let t = 0; t < REST; t += TICK) step(TICK)
    return copyPose(makePose(), body.graph.pose)
  }
  const guard = stand(false)
  const calm = stand(true)
  const { fist } = fingersOf(rest)
  const st: Stances = { guard, calm, rest, fist: fist.slice() }
  const p = makePose()
  return {
    root,
    pose(id, i) {
      figurePose(p, id, i, st)
      // (what is no bone of the pose, such as the robe's own folds, comes to rest under it as in play)
      step(TICK)
      copyPose(body.graph.pose, p)
      body.write(p, id === 'fist' || id === 'arms' ? 0 : body.graph.loose)
      body.root.position.set(0, 0, 0)
      body.writeFingers(1)
    },
  }
}

/** The fighter the crowd's soldier of an element was taken from, on the motion library and with nothing under way. */
export interface Model {
  readonly holder: THREE.Group
  readonly body: MotionBody
  readonly state: CaptainState
  step(dt: number): void
}

/** Null when there is no such body or it cannot be put on the library. */
export async function modelFor(el: ElementId): Promise<Model | null> {
  const cap = await loadCaptain(el)
  if (!cap) return null
  // (whom crowd.ts baked: `MotionStage` asks for the fighter in the same way)
  const id = pickCharacter(forgeStatus().characters, el, 'trial')
  await forgeReady(id)
  const shelf = await gameShelf()
  const drive = shelf && wearMotion(cap, shelf, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
  if (!drive) return null
  const holder = new THREE.Group()
  holder.add(cap.root)
  const state = Object.assign(makeCaptainState(), { groundAt: () => 0 })
  return { holder, body: drive.body, state, step: (dt) => cap.animator.update(dt, state) }
}

/** Null when there is no such body (then the soldiers keep their guard). */
export async function sitterFor(el: ElementId): Promise<Sitter | null> {
  const m = await modelFor(el)
  return m && sitterOf(m.holder, m.body, m.state, m.step)
}
