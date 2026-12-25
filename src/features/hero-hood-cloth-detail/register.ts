// Hood and robe of the hero at home, seen from close by: threads in the cloth, shade in its folds, stitches in its trim and
// a hem that sways a little at a walk. Looks only: no control, no bone, no clip. See README.md.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { ATTRIBUTE, Cloth } from './cloth.ts'

const plugin: FeaturePlugin = {
  id: 'hero-hood-cloth-detail',
  label: 'Hero hood and robe cloth',

  mount() {
    // The city keeps its hero to itself, so they are met where they are posed: first behind the loading screen, before
    // the city compiles its shaders.
    const worn = new Map<BaseHero, Cloth | null>()
    const marked = new Set<THREE.BufferGeometry>()
    let on = true
    let calm = getSettings().reduceMotion
    const deaf = onSettingsChange((s) => { calm = s.reduceMotion })
    const proto = BaseHero.prototype
    const { update, dispose } = proto

    const posed = (proto.update = function (this: BaseHero, dt: number, level = 0): void {
      if (on && dt > 0) {
        let cloth = worn.get(this)
        if (cloth === undefined) {
          cloth = null // (a body that cannot be dressed is left as it is)
          try {
            cloth = new Cloth(this, marked)
          } catch (e) {
            console.warn('The detail of the robe could not be put on:', e)
          }
          worn.set(this, cloth)
        }
        cloth?.update(dt, calm)
      }
      update.call(this, dt, level)
    })
    const gone = (proto.dispose = function (this: BaseHero): void {
      worn.get(this)?.dispose()
      worn.delete(this)
      dispose.call(this)
    })

    return () => {
      on = false
      deaf()
      for (const cloth of worn.values()) cloth?.dispose()
      worn.clear()
      for (const geo of marked) geo.deleteAttribute(ATTRIBUTE)
      marked.clear()
      // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
      if (proto.update === posed) proto.update = update
      if (proto.dispose === gone) proto.dispose = dispose
    }
  },
}

export default plugin
