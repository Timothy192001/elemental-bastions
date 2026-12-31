// A soldier who is hit, burns or freezes keeps the colour and folds of what they wear: the light falls on their cloth and round
// their edge. The whole body used to turn into one flat shape of one colour. Looks only. See README.md.
import { InstancedMesh, Material, type MeshStandardMaterial, type Object3D } from 'three'
import type { FeaturePlugin } from '../types.ts'
import { fall } from './shading.ts'

const KEY = '|struck-soldiers'
/** Read as three.js draws: a number, so switching it never makes a shader. */
const on = { value: 0 }
const fitted = new WeakSet<Material>()

function fit(m: MeshStandardMaterial): void {
  if (!m.isMeshStandardMaterial || fitted.has(m)) return
  fitted.add(m)
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  // (three.js's own key is the text of `onBeforeCompile`, which is ours from here on)
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    fall(sh, on)
  }
  m.customProgramCacheKey = () => `${base ?? oldKey.call(m)}${KEY}`
  m.needsUpdate = true
}

/** A part of the crowd's soldiers (`crowd.ts` names them so). */
const soldier = (o: Object3D): void => {
  if (o instanceof InstancedMesh && o.name.startsWith('crowd-')) fit(o.material as MeshStandardMaterial)
}
const joined = ({ child }: { child: Object3D }): void => soldier(child)

const plugin: FeaturePlugin = {
  id: 'struck-soldiers',
  label: 'Soldiers who are struck keep their colours',

  mount(ctx) {
    on.value = 1
    // element by element, as they are baked behind the menu and before they are first drawn
    const crowd = ctx.scene.children.find((o) => o.name === 'crowd')
    crowd?.children.forEach(soldier)
    crowd?.addEventListener('childadded', joined)
    return () => {
      on.value = 0 // (everybody is drawn as before)
      crowd?.removeEventListener('childadded', joined)
    }
  },
}

export default plugin
