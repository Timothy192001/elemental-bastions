// Takes the archer's shot down into the texture an element's soldiers are drawn from (crowd.ts), behind the pictures that are
// there: the same meshes, materials and shader, so a trench full of archers is drawn with the army and needs no draw of its own.
import * as THREE from 'three'
import type { ClipSpan } from '../../game/army.ts'
import { GRIPS } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { fingersOf } from '../hero-emotes/emotes.ts'
import { HELD, TALLEST, partsOf, takeGrips, takeSkin, type Vat } from '../siege-ranks-at-ease/bake.ts'
import { modelFor, type Model } from '../siege-ranks-at-ease/body.ts'
import { archerPose } from './pose.ts'
import { PICTURES } from './rules.ts'

/** Where hands and shoulders are in each picture, in the archer's own space: bow fist, string fist, between the shoulders, and
 *  the way from the right shoulder to the left. */
export const HANDS = 12
export interface Shooting {
  readonly span: ClipSpan
  readonly hands: Float32Array
}

/** A body that can be put into each picture. */
export interface Bowman {
  readonly root: THREE.Object3D
  pose(picture: number): void
}

const REST = 1.6
const TICK = 1 / 60

export function bowmanOf({ holder, body, state, step }: Model): Bowman {
  Object.assign(state, { alive: true, grounded: true, speed: 0, calm: false, foeDist: 2 })
  for (let t = 0; t < REST; t += TICK) step(TICK)
  const guard = copyPose(makePose(), body.graph.pose)
  const fist = fingersOf(body.rest).fist.slice()
  const p = makePose()
  return {
    root: holder,
    pose(i) {
      archerPose(p, i, guard, body.rest, fist)
      // (what is no bone of the pose, such as the robe's folds, comes to rest under it)
      step(TICK)
      copyPose(body.graph.pose, p)
      body.write(p, 0)
      body.root.position.set(0, 0, 0)
      body.writeFingers(1)
    },
  }
}
export const bowmanFor = async (el: ElementId): Promise<Bowman | null> => {
  const m = await modelFor(el)
  return m && bowmanOf(m)
}

/** Null, and nothing changed, when the body is not the soldier's or there is no room. */
export async function takeShot(b: Baked, who: Bowman, breath: () => Promise<void> = async () => {}): Promise<Shooting | null> {
  const vat = (b.bands[0]?.meshes[0]?.material as THREE.Material | undefined)?.userData.vat as Vat | undefined
  const now = (): THREE.DataTexture[] => [vat!.uVatPos.value, vat!.uVatNrm.value]
  if (!vat || !now().every((t) => t?.image?.data instanceof Uint16Array)) return null
  who.root.updateMatrixWorld(true)
  const parts = partsOf(b, who.root)
  if (!parts) return null
  await breath()

  const { width } = now()[0].image
  const rows = vat.uVatRows.value
  const row = rows * width * 4
  const mine = [new Uint16Array(PICTURES * row), new Uint16Array(PICTURES * row)]
  const held = new Float32Array(PICTURES * GRIPS * 16)
  const hands = new Float32Array(PICTURES * HANDS)
  const bones = HELD.map((n) => who.root.getObjectByName(n))
  const arms = ['upperarm_l', 'upperarm_r'].map((n) => who.root.getObjectByName(n))
  const l = new THREE.Vector3()
  const r = new THREE.Vector3()
  for (let i = 0; i < PICTURES; i++) {
    who.pose(i)
    who.root.updateMatrixWorld(true)
    takeSkin(parts, mine[0], mine[1], i * row)
    takeGrips(bones, held, i * GRIPS * 16)
    // (`takeGrips`: the right fist first, then the left; a place is the matrix's last column)
    const at = i * GRIPS * 16 + 12
    hands.set(held.subarray(at + 16, at + 19), i * HANDS)
    hands.set(held.subarray(at, at + 3), i * HANDS + 3)
    if (arms[0] && arms[1]) {
      l.setFromMatrixPosition(arms[0].matrixWorld)
      r.setFromMatrixPosition(arms[1].matrixWorld)
    }
    hands.set([(l.x + r.x) / 2, (l.y + r.y) / 2, (l.z + r.z) / 2], i * HANDS + 6)
    l.sub(r).normalize().toArray(hands, i * HANDS + 9)
    await breath()
  }

  // all at once, behind whatever is there by now: others may have added pictures of theirs meanwhile
  const old = now()
  const had = old[0].image.height / rows
  if ((had + PICTURES) * rows > TALLEST || vat.uVatRows.value !== rows || old[0].image.width !== width) return null
  const data = old.map((t, k) => {
    const d = new Uint16Array((had + PICTURES) * row)
    d.set(t.image.data as unknown as Uint16Array)
    d.set(mine[k], had * row)
    return d
  })
  ;[vat.uVatPos, vat.uVatNrm].forEach((u, k) => {
    const t = new THREE.DataTexture(data[k], width, (had + PICTURES) * rows, THREE.RGBAFormat, THREE.HalfFloatType)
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
  b.vatBytes = data[0].byteLength + data[1].byteLength
  return { span: { start: had, frames: PICTURES, loop: false }, hands }
}
