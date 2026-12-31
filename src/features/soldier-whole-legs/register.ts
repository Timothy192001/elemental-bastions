// Soldiers a few steps off have legs again: their lighter shape had lost its shins, and here it gets those of the near shape
// back, once, when it is made behind the menu. Nothing on the page. See README.md.
import { BufferAttribute, DataUtils, InstancedMesh, type BufferGeometry, type DataTexture, type Material, type Object3D } from 'three'
import type { FeaturePlugin } from '../types.ts'
import { wholeLegs } from './legs.ts'

/** The robe is no leg: its far shape covers what it should. */
const ROBE = 'coat'

/** The baked places of a soldier's corners (`crowd.ts`): four half floats a corner, the first pose (the stance) first. */
interface Baked { uVatPos: { value: DataTexture } }

const plugin: FeaturePlugin = {
  id: 'soldier-whole-legs',
  label: 'Whole legs for soldiers further off',

  mount(ctx) {
    const crowd = ctx.scene.children.find((o) => o.name === 'crowd')
    /** the near shape of each part, by the corners it shares with the far one; `crowd.ts` adds it first */
    const near = new WeakMap<object, BufferGeometry>()

    const see = (o: Object3D): void => {
      if (!(o instanceof InstancedMesh)) return
      const g = o.geometry as BufferGeometry
      const corners = g.attributes.aVid
      const material = o.material as Material
      if (!corners || !g.index || material.name === ROBE) return
      const whole = near.get(corners)
      if (!whole) {
        near.set(corners, g)
        return
      }
      const places = (material.userData.vat as Baked | undefined)?.uVatPos.value.image.data
      // (a part too small to be made lighter is the same in both)
      if (!places || whole === g || whole.index!.count <= g.index.count) return
      const height = (i: number): number => DataUtils.fromHalfFloat(places[corners.getX(i) * 4 + 1])
      g.setIndex(new BufferAttribute(wholeLegs(whole.index!.array, g.index.array, height), 1))
    }
    const joined = ({ child }: { child: Object3D }): void => see(child)
    crowd?.children.forEach(see)
    crowd?.addEventListener('childadded', joined)

    // (shapes that were put right stay so: there is nothing wrong to go back to)
    return () => crowd?.removeEventListener('childadded', joined)
  },
}

export default plugin
