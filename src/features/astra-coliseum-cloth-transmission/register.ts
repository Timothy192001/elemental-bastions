import { InstancedMesh, MeshStandardMaterial, type Object3D } from 'three'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { transmit } from './silk.ts'

const plugin: FeaturePlugin = {
  id: 'astra-coliseum-cloth-transmission',
  label: 'Sun through the coliseum banners',

  mount({ scene }) {
    const relief = { value: 1 }
    const tune = (s: Settings): void => {
      relief.value = s.reduceMotion ? 0.25 : s.quality === 'low' ? 0.55 : 1
    }
    tune(getSettings())
    const stop = onSettingsChange(tune)
    let release: (() => void) | undefined

    // The court adds its finished batch directly to the field. Catch it before
    // the first compile, including a new court made without a mode change.
    function inspect(child: Object3D): void {
      if (child.name !== 'coliseum-banners' || !(child instanceof InstancedMesh)
        || child.geometry.getAttribute('aHang')?.itemSize !== 4) return
      const m = child.material
      if (!(m instanceof MeshStandardMaterial) || !m.map) return

      release?.()
      const previous = m.onBeforeCompile
      const key = m.customProgramCacheKey
      let live = true
      const compile: typeof previous = (shader, renderer) => {
        previous.call(m, shader, renderer)
        if (live) transmit(shader, relief)
      }
      const cache = () => key.call(m) + (live ? '|sun-through-cloth-1' : '')
      m.onBeforeCompile = compile
      m.customProgramCacheKey = cache
      m.needsUpdate = true
      const detach = (): void => {
        live = false
        child.removeEventListener('removed', detach)
        m.removeEventListener('dispose', detach)
        if (m.onBeforeCompile === compile) m.onBeforeCompile = previous
        if (m.customProgramCacheKey === cache) m.customProgramCacheKey = key
        m.needsUpdate = true
        release = undefined
      }
      release = detach
      child.addEventListener('removed', detach)
      m.addEventListener('dispose', detach)
    }

    const added = (e: { child: Object3D }): void => inspect(e.child)
    for (const child of scene.children) inspect(child)
    scene.addEventListener('childadded', added)
    return () => {
      scene.removeEventListener('childadded', added)
      stop()
      release?.()
    }
  },
}
export default plugin
