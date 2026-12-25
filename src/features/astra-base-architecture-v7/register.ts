import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import { finishScene } from './surfaces.ts'

const plugin: FeaturePlugin = {
  id: 'astra-base-architecture-v7',
  label: 'Courtyard surfaces and skyline',
  mount() {
    const proto = CityWorld.prototype
    const { build, dispose } = proto
    const open = new Map<CityWorld, () => void>()
    let live = true
    const prepare: CityWorld['build'] = async function (this: CityWorld, rest) {
      const ready = await build.call(this, rest)
      if (ready && live && !open.has(this) && this.scene.getObjectByName('courtyard-earth')) {
        open.set(this, finishScene(this.scene))
      }
      return ready
    }
    const release = function (this: CityWorld) {
      open.get(this)?.()
      open.delete(this)
      dispose.call(this)
    }
    proto.build = prepare
    proto.dispose = release
    return () => {
      live = false
      if (proto.build === prepare) proto.build = build
      if (proto.dispose === release) proto.dispose = dispose
      for (const undo of open.values()) undo()
      open.clear()
    }
  },
}

export default plugin
