import type { Scene } from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { FeaturePlugin } from '../types.ts'
import { lightScene } from './light.ts'
import { CitySurfaces } from './surfaces.ts'

const plugin: FeaturePlugin = {
  id: 'astra-graphics-movement-v4',
  label: 'Courtyard and arena light and surface detail',
  mount(ctx) {
    const field = lightScene(ctx.scene, false, () => ctx.phase !== 'menu')
    const proto = CityWorld.prototype
    const { update, dispose } = proto
    const surfaces = new CitySurfaces()
    let live = true
    let city: Scene | undefined
    let detach: (() => void) | undefined
    let dirty = false
    const changed = () => { dirty = true }
    function clear() {
      city?.removeEventListener('childadded', changed)
      detach?.()
      surfaces.dispose()
      city = undefined
    }
    // The starter district and its material replacements exist on the
    // first city step, before compilation. Revisit only after additions.
    const step: CityWorld['update'] = function (this: CityWorld, dt, player, camera, renderer) {
      update.call(this, dt, player, camera, renderer)
      if (!live) return
      if (city !== this.scene) {
        clear()
        city = this.scene
        detach = lightScene(city, true, () => live)
        city.addEventListener('childadded', changed)
        dirty = true
      }
      if (dirty) {
        dirty = false
        city.traverse(surfaces.visit)
      }
    }
    const close = function (this: CityWorld) {
      if (city === this.scene) clear()
      dispose.call(this)
    }
    proto.update = step
    proto.dispose = close
    return () => {
      live = false
      clear()
      field()
      if (proto.update === step) proto.update = update
      if (proto.dispose === close) proto.dispose = dispose
    }
  },
}
export default plugin
