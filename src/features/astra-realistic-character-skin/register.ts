import { Material, MeshStandardMaterial } from 'three'
import { CaptainLod, COAT } from '../../game/captain.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { shade } from './shading.ts'

class Skin {
  private readonly undo = new Map<Material, () => void>()
  private quality = getSettings().quality
  private readonly unsubscribe = onSettingsChange(s => { this.quality = s.quality })
  cityLow = false

  // Three reads the uniform at draw time. Auto tracks the same adaptive
  // tier as the captain's lacquer, without polling or changing program keys.
  get value(): number {
    // A later paint hook can retain a compiled program across unmount.
    if (active !== this) return -1
    return this.cityLow || this.quality === 'low' || (this.quality === 'auto' && !COAT.strength.value) ? 0 : 1
  }

  fit(parts: ReturnType<CaptainLod['parts']>): void {
    const eyes = parts.find(p => (p.mesh.material as Material).userData?.heroEyes)
    if (!eyes) return
    const geo = eyes.geo
    if (!geo.boundingBox) geo.computeBoundingBox()
    const box = geo.boundingBox!
    const eye = (box.max.y + box.min.y)*500
    for (const { mesh } of parts) {
      const m = mesh.material
      if (!(m instanceof MeshStandardMaterial) || !m.userData.heroSkin || !m.map || this.undo.has(m)) continue
      const before = m.onBeforeCompile, oldKey = m.customProgramCacheKey
      const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
      let live = true
      const compile: Material['onBeforeCompile'] = (sh, renderer) => {
        before.call(m, sh, renderer)
        if (live) shade(sh, eye, this)
      }
      const key = () => (base ?? oldKey.call(m)) + (live ? '|astra-dermis' : '')
      const restore = () => {
        live = false
        if (m.onBeforeCompile === compile) m.onBeforeCompile = before
        if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
        m.removeEventListener('dispose', restore)
        this.undo.delete(m)
        m.needsUpdate = true
      }
      m.onBeforeCompile = compile
      m.customProgramCacheKey = key
      m.addEventListener('dispose', restore)
      this.undo.set(m, restore)
      m.needsUpdate = true
    }
  }

  dispose(): void {
    this.unsubscribe()
    for (const restore of this.undo.values()) restore()
  }
}

let active: Skin | undefined
const plugin: FeaturePlugin = {
  id: 'astra-realistic-character-skin',
  label: 'Skin translucency and fine pigment',
  mount() {
    const skin = active = new Skin()
    // Both renderers prepare captains through parts() during warm-up or
    // set() on first display. Fit once, after the portrait material hooks.
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (active === skin && !seen.has(this)) {
        seen.add(this)
        skin.fit(all)
      }
      return all
    }
    const level = lod.set = function (this: CaptainLod, n) {
      if (active === skin && !seen.has(this)) read.call(this)
      set.call(this, n)
    }
    return () => {
      active = undefined
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      skin.dispose()
    }
  },
  onModeChange(ctx, mode) {
    if (active) active.cityLow = mode === 'city' && ctx.hook<{ quality: string } | null>('cityInfo')?.quality === 'low'
  },
}
export default plugin
