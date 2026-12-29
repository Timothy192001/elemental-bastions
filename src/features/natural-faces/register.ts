// Faces that look healthy and alive up close: no sunburnt cheeks and ears, no eyes that glow white, no black lids when they
// blink. The last word on the skin and eyes of every full fighter, in a match and in the walkable base alike. See README.md.
import { Material, type MeshStandardMaterial } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import type { FeaturePlugin } from '../types.ts'
import { naturalFace } from './shading.ts'

const KEY = '|natural-faces'
/** Read as three.js draws: a number, so switching it never makes a shader. */
const on = { value: 0 }
/** 1 in the walkable base and on a visit: the only places whose heroes wear `astra-character-realism`'s portrait layer */
const home = { value: 0 }
const fitted = new WeakSet<Material>()

/** Only character-forge's fighters (hero-skin.ts): the samurai's faces are made another way and have none of these layers. */
export function kindOf(m: Material): 'skin' | 'eyes' | null {
  return m.userData.heroSkin ? 'skin' : m.userData.heroEyes ? 'eyes' : null
}

function fit(m: MeshStandardMaterial): void {
  const kind = m.isMeshStandardMaterial ? kindOf(m) : null
  if (!kind || fitted.has(m)) return
  fitted.add(m)
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    naturalFace(sh, kind, on, home)
  }
  m.customProgramCacheKey = () => `${base ?? oldKey.call(m)}${KEY}`
  m.needsUpdate = true
}

const plugin: FeaturePlugin = {
  id: 'natural-faces',
  label: 'Healthy skin and living eyes',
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
      on.value = 0 // (faces are drawn as they were)
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
    }
  },
  onModeChange(_ctx, mode) {
    home.value = mode === 'city' || mode === 'visit' ? 1 : 0
  },
}

export default plugin
