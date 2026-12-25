// Depth beyond the base's walls: aqueducts, far towers with their banners, drifting cloud and haze between the outer city
// and the mountains, round every walkable city (also visited or defended). No controls. See README.md.
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { Horizon, skyOf } from './horizon.ts'

const plugin: FeaturePlugin = {
  id: 'base-sky-horizon-depth',
  label: 'Depth on the horizon beyond the base',

  mount() {
    const open = new Set<Horizon>()
    const proto = CityWorld.prototype
    const { build } = proto
    let live = true
    // Put up as a city is finished, behind its own loading page: its shaders are compiled with all the others.
    const deep: CityWorld['build'] = async function (this: CityWorld, rest) {
      const whole = await build.call(this, rest)
      if (!whole || !live) return whole
      try {
        const sky = skyOf(this.scene)
        if (sky) {
          const horizon = new Horizon(sky, this.plan.faction, this.quality, getSettings().reduceMotion)
          open.add(horizon)
          horizon.group.addEventListener('removed', () => open.delete(horizon))
          this.scene.add(horizon.group)
        }
      } catch (e) {
        // (a city without it is better than none)
        console.warn('horizon depth unavailable', e)
      }
      return whole
    }
    proto.build = deep
    return () => {
      live = false
      if (proto.build === deep) proto.build = build
      for (const horizon of [...open]) horizon.dispose()
    }
  },
}

export default plugin
