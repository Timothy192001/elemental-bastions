import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import type { Courtyard } from './city.ts'

let live: Courtyard | null = null

const plugin: FeaturePlugin = {
  id: 'base-courtyard-npcs',
  label: 'Courtyard watch and market',
  mount(ctx) {
    const proto = CityWorld.prototype
    const { build } = proto
    let mounted = true
    let generation = 0
    const prepare: CityWorld['build'] = async function (this: CityWorld, rest) {
      const mine = ++generation
      const ready = !mounted ? null : import('./city.ts').catch(e => {
        console.warn('Courtyard', e)
        return null
      })
      const [whole, module] = await Promise.all([build.call(this, rest), ready])
      if (!whole || !module || !mounted || mine !== generation || !this.scene.children.length) return whole
      live?.dispose()
      try {
        live = new module.Courtyard(this, () => { live = null }, ctx.mode === 'visit')
      } catch (e) {
        console.warn('Courtyard', e)
      }
      return whole
    }
    proto.build = prepare
    return () => {
      mounted = false
      if (proto.build === prepare) proto.build = build
      live?.dispose()
    }
  },
  update(ctx, dt) {
    if (live && !ctx.paused) live.step(dt)
  },
  onModeChange(_ctx, mode) {
    if (mode !== 'city' && mode !== 'visit') live?.dispose()
  },
}
export default plugin
