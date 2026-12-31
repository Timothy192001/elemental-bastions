import { Material, MeshStandardMaterial } from 'three'
import { CaptainLod, COAT } from '../../game/captain.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'
import { Relief } from './relief.ts'
import { shade } from './shading.ts'

let cityLow = false
const plugin: FeaturePlugin = {
  id: 'astra-brow-compression',
  label: 'Skin folds between drawn brows',
  mount() {
    let live = true, settings = getSettings()
    const off = onSettingsChange(s => { settings = s })
    const detail = {
      get value() {
        if (!live || cityLow || settings.reduceMotion || settings.quality === 'low') return 0
        return settings.quality === 'auto' && !COAT.strength.value ? 0 : 1
      },
    }

    // Install during the same parts pass as skin lighting. The material
    // carries only the quality switch, never an individual expression.
    const undo = new Map<Material, () => void>()
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (!live || seen.has(this)) return all
      seen.add(this)
      if (!all.some(p => (p.mesh.material as Material).userData?.heroEyes)) return all
      for (const { mesh } of all) {
        const m = mesh.material
        if (!(m instanceof MeshStandardMaterial) || !m.userData.heroSkin || undo.has(m)) continue
        const before = m.onBeforeCompile, oldKey = m.customProgramCacheKey
        const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
        let fitted = true
        const compile: Material['onBeforeCompile'] = (sh, renderer) => {
          before.call(m, sh, renderer)
          if (fitted) shade(sh, detail)
        }
        const key = () => (base ?? oldKey.call(m)) + (fitted ? '|astra-brow' : '')
        const restore = () => {
          fitted = false
          if (m.onBeforeCompile === compile) m.onBeforeCompile = before
          if (m.customProgramCacheKey === key) m.customProgramCacheKey = oldKey
          m.removeEventListener('dispose', restore)
          undo.delete(m)
          m.needsUpdate = true
        }
        m.onBeforeCompile = compile
        m.customProgramCacheKey = key
        m.addEventListener('dispose', restore)
        undo.set(m, restore)
        m.needsUpdate = true
      }
      return all
    }
    const level = lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    }

    // HeroFace dresses the current level and writes the final mixed pose
    // here in both scenes. Sample before Three uploads the geometry.
    const faces = new Map<HeroFace, Relief | null>()
    const proto = HeroFace.prototype
    const { update, dispose } = proto
    const pose = proto.update = function (this: HeroFace, dt, s, cue, show = true) {
      update.call(this, dt, s, cue, show)
      if (!live) return
      let relief = faces.get(this)
      if (relief === undefined) faces.set(this, relief = Relief.fit(this))
      relief?.sample(show && detail.value > 0)
    }
    const remove = proto.dispose = function (this: HeroFace) {
      faces.get(this)?.clear()
      faces.delete(this)
      dispose.call(this)
    }
    return () => {
      live = cityLow = false
      off()
      if (proto.update === pose) proto.update = update
      if (proto.dispose === remove) proto.dispose = dispose
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      for (const relief of faces.values()) relief?.clear()
      faces.clear()
      for (const restore of undo.values()) restore()
    }
  },
  onModeChange(ctx, mode) {
    cityLow = (mode === 'city' || mode === 'visit') && ctx.hook<{ quality: string } | null>('cityInfo')?.quality === 'low'
  },
}

export default plugin
