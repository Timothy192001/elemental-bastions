// Faces keep their own colour in coloured light: no scarlet skin under Flame's sky, no hairline that shines in the side's
// colour. A layer on the skin, hair and eyes of every full fighter, in a match and in the walkable base alike. See README.md.
import { Material, type MeshStandardMaterial } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { trueSkin } from './shading.ts'

const KEY = '|hero-true-skin'
/** Read as three.js draws: a number, so switching it never makes a shader. */
const on = { value: 0 }
const fitted = new WeakSet<Material>()

/** character-forge's names; hats, cloth and armour keep the edge light as it was */
export const isHead = (name: string): boolean => /^(skin|hair|eyes)$/.test(name)

function fit(m: MeshStandardMaterial): void {
  if (!m.isMeshStandardMaterial || !isHead(m.name) || fitted.has(m)) return
  fitted.add(m)
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    trueSkin(sh, on)
  }
  m.customProgramCacheKey = () => `${base ?? oldKey.call(m)}${KEY}`
  m.needsUpdate = true
}

const plugin: FeaturePlugin = {
  id: 'hero-true-skin',
  label: 'Faces in coloured light',
  mount() {
    on.value = 1
    // every renderer gets its captains' meshes through `parts` in its warm-up, or `set` as they are first shown
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (on.value && !seen.has(this)) {
        seen.add(this)
        for (const { mesh } of all) fit(mesh.material as MeshStandardMaterial)
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (on.value && !seen.has(this)) read.call(this)
      set.call(this, n)
    })
    return () => {
      on.value = 0 // (heads are drawn as they were)
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
    }
  },
}

export default plugin
