import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeaturePlugin } from '../types.ts'

let leave: (() => void) | undefined

const plugin: FeaturePlugin = {
  id: 'astra-city-realism',
  label: 'City stonework, lanterns and cannon fire',
  mount(ctx) {
    // Meet each walkable world before compileAsync, including a new faction
    // opened without leaving city mode. Keep the shaders out of menu startup.
    const proto = CityWorld.prototype
    const build = proto.build
    let live = true
    const prepare: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = import('./city.ts').then(m => m.prepareCity(this)).catch(e => {
        console.warn('City materials unavailable', e)
      })
      const [whole, apply] = await Promise.all([build.call(this, rest), ready])
      if (whole && apply && live && ctx.mode === 'city' && this.scene.children.length) {
        leave?.()
        leave = apply(() => ctx.hook<CityDefense | null>('cityRaid'))
      }
      return whole
    }
    proto.build = prepare
    return () => {
      live = false
      if (proto.build === prepare) proto.build = build
      leave?.()
      leave = undefined
    }
  },
  onModeChange(_ctx, mode) {
    if (mode === 'city') return
    leave?.()
    leave = undefined
  },
}
export default plugin
