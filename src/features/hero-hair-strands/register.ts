// The fighters' hair as strands and locks instead of a smooth cap (README.md): a layer on the hair's own material, for the
// heroes of a match, the designer and the walkable city alike.
import { Material, type MeshStandardMaterial } from 'three'
import { CaptainLod, COAT } from '../../game/captain.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { shadeHair } from './shading.ts'

/** Read by three.js as it draws. A number, not another program: Auto may change its mind in the middle of a fight. */
const on = {
  mounted: false,
  cityLow: false,
  quality: getSettings().quality,
  get value(): number {
    return !this.mounted || this.cityLow || this.quality === 'low' || (this.quality === 'auto' && !COAT.strength.value) ? 0 : 1
  },
}
onSettingsChange((s) => { on.quality = s.quality })

const fitted = new WeakSet<Material>()

/** Gives a fighter's hair the layer; whatever else has a hand in its shader keeps it. */
function fit(m: MeshStandardMaterial): void {
  // (character-forge's fighters: cut-out hair on the sheet `shading.ts` knows)
  if (!m.isMeshStandardMaterial || m.name !== 'hair' || !m.map || !(m.alphaTest > 0) || fitted.has(m)) return
  fitted.add(m)
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    shadeHair(sh, on)
  }
  m.customProgramCacheKey = () => `${base ?? oldKey.call(m)}|eb-hair-strands`
  m.needsUpdate = true
}

const plugin: FeaturePlugin = {
  id: 'hero-hair-strands',
  label: 'Hair as strands',
  mount() {
    on.mounted = true
    // every renderer gets its captains' meshes through `parts` in its warm-up, or `set` as they are first shown
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (on.mounted && !seen.has(this)) {
        seen.add(this)
        for (const { mesh } of all) fit(mesh.material as MeshStandardMaterial)
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (on.mounted && !seen.has(this)) read.call(this)
      set.call(this, n)
    })
    return () => {
      on.mounted = false // (the hair is drawn as it was)
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
    }
  },
  onModeChange(ctx, mode) {
    on.cityLow = mode === 'city' && ctx.hook<{ quality: string } | null>('cityInfo')?.quality === 'low'
  },
}

export default plugin
