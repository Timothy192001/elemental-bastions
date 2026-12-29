// Soldiers and fighters without black and white patches: the lighter shapes that are drawn a few steps off have triangles
// lying the wrong way round, and here each is turned over once, when its shape is made. Nothing on the page. See README.md.
import { InstancedMesh, type BufferAttribute, type BufferGeometry, type Object3D } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { rewind } from './winding.ts'

/** What is read of a fighter's levels (private there; the test says so if it changes). The first is the shape as it was
 *  exported, which is never touched; a level that shows a part whole has that same shape in it. */
interface Levels {
  meshes: { geos: (BufferGeometry | null)[] }[]
  makeCrowd(this: Levels, set: unknown): void
}

/** Triangle lists that are right. They are shared: by every fighter of a kind, by faces and by gear. */
const right = new WeakSet<BufferAttribute>()

function repair(g: BufferGeometry): void {
  const { index } = g
  const { position, normal } = g.attributes
  if (!index || !position || !normal || right.has(index)) return
  right.add(index)
  if (rewind(index.array, position, normal)) index.needsUpdate = true
}

/** A part of the crowd's soldiers (`crowd.ts` numbers its corners in `aVid`). */
const soldier = (o: Object3D): void => {
  if (o instanceof InstancedMesh && o.geometry.attributes.aVid) repair(o.geometry)
}
const joined = ({ child }: { child: Object3D }): void => soldier(child)

const plugin: FeaturePlugin = {
  id: 'soldier-surface-repair',
  label: 'Clean soldier surfaces',

  mount(ctx) {
    // the soldiers, element by element as they are baked behind the menu
    const crowd = ctx.scene.children.find((o) => o.name === 'crowd')
    crowd?.children.forEach(soldier)
    crowd?.addEventListener('childadded', joined)

    // the fighters: this is called for each as soon as his levels are there, before one of them is shown
    const lod = CaptainLod.prototype as unknown as Levels
    const was = lod.makeCrowd
    const mine: Levels['makeCrowd'] = function (set) {
      for (const { geos } of this.meshes) for (const g of geos) if (g && g !== geos[0]) repair(g)
      was.call(this, set)
    }
    lod.makeCrowd = mine

    // (shapes that were put right stay so: there is nothing wrong to go back to)
    return () => {
      crowd?.removeEventListener('childadded', joined)
      if (lod.makeCrowd === mine) lod.makeCrowd = was
    }
  },
}

export default plugin
