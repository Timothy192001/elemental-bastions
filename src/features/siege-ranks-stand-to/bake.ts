// Puts the figures into the texture an element's soldiers are drawn from (crowd.ts), behind the pictures that are there, with the
// tools of `siege-ranks-at-ease`. A body that is not the soldier's changes nothing.
import * as THREE from 'three'
import { ARMY } from '../../game/army.ts'
import { GRIPS } from '../../game/crowd.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { copyPose, makePose, type Pose } from '../../game/motion-pose.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { fingersOf } from '../hero-emotes/emotes.ts'
import { HELD, TALLEST, partsOf, takeGrips, takeSkin, type Clip, type Vat } from '../siege-ranks-at-ease/bake.ts'
import { strikingHand } from '../siege-soldier-arms/arms.ts'
import { figurePose } from './poses.ts'
import { FIGURES, FIGURE_IDS, PICTURES, type FigureId } from './rules.ts'

export type Clips = Readonly<Record<FigureId, Clip>>

/** The fighter a crowd's soldier was taken from (`modelFor` of `siege-ranks-at-ease`). */
export interface Body {
  readonly holder: THREE.Object3D
  readonly body: MotionBody
  readonly state: CaptainState
  step(dt: number): void
}

/** Seconds until a stance has come to rest, and one tick. */
const REST = 1.6
const TICK = 1 / 60

/** Null, and nothing changed, when the body is not the soldier's or there is no room. `breath` lets the page draw in between. */
export async function takeFigures(b: Baked, who: Body, breath: () => Promise<void> = async () => {}): Promise<Clips | null> {
  const vat = (b.bands[0]?.meshes[0]?.material as THREE.Material | undefined)?.userData.vat as Vat | undefined
  const now = (): THREE.DataTexture[] => [vat!.uVatPos.value, vat!.uVatNrm.value]
  if (!vat || !now().every((t) => t?.image?.data instanceof Uint16Array)) return null
  const { holder, body, state, step } = who
  const { rest } = body
  const stand = (calm: boolean): Pose => {
    Object.assign(state, { alive: true, grounded: true, speed: 0, calm, foeDist: calm ? Infinity : 2 })
    for (let t = 0; t < REST; t += TICK) step(TICK)
    return copyPose(makePose(), body.graph.pose)
  }
  const st = { guard: stand(false), calm: stand(true), rest, fist: fingersOf(rest).fist.slice() }
  holder.updateMatrixWorld(true)
  const parts = partsOf(b, holder)
  if (!parts) return null
  await breath()

  const hand = strikingHand(b) as 0 | 1
  const rows = vat.uVatRows.value
  const row = rows * now()[0].image.width * 4
  const mine = [new Uint16Array(PICTURES * row), new Uint16Array(PICTURES * row)]
  const held = new Float32Array(PICTURES * GRIPS * 16)
  const bones = HELD.map((n) => holder.getObjectByName(n))
  const p = makePose()
  let n = 0
  for (const id of FIGURE_IDS) {
    for (let i = 0; i < FIGURES[id].pictures; i++, n++) {
      figurePose(p, id, i, st, hand)
      // (what is no bone of the pose, such as the robe's own folds, comes to rest under it as in play)
      step(TICK)
      copyPose(body.graph.pose, p)
      body.write(p, 0)
      body.root.position.set(0, 0, 0)
      body.writeFingers(1)
      holder.updateMatrixWorld(true)
      takeSkin(parts, mine[0], mine[1], n * row)
      takeGrips(bones, held, n * GRIPS * 16)
      await breath()
    }
  }

  // all at once, behind whatever is there by now: somebody else may have added pictures of theirs meanwhile
  const old = now()
  const had = old[0].image.height / rows
  if ((had + PICTURES) * rows > TALLEST || vat.uVatRows.value !== rows) return null
  const all = old.map((t, k) => {
    const d = new Uint16Array((had + PICTURES) * row)
    d.set(t.image.data as unknown as Uint16Array)
    d.set(mine[k], had * row)
    return d
  })
  ;[vat.uVatPos, vat.uVatNrm].forEach((u, k) => {
    const t = new THREE.DataTexture(all[k], old[k].image.width, (had + PICTURES) * rows, THREE.RGBAFormat, THREE.HalfFloatType)
    t.magFilter = t.minFilter = THREE.NearestFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    u.value = t
    old[k].dispose()
  })
  const grips = new Float32Array((had + PICTURES) * GRIPS * 16)
  grips.set(b.grips)
  grips.set(held, had * GRIPS * 16)
  b.grips = grips
  b.vatBytes = all[0].byteLength + all[1].byteLength

  let start = had
  return Object.fromEntries(FIGURE_IDS.map((id) => {
    const { pictures: frames, loop } = FIGURES[id]
    const clip: Clip = { span: { start, frames, loop }, dur: (loop ? frames : frames - 1) / ARMY.bakeFps }
    start += frames
    return [id, clip]
  })) as unknown as Clips
}
