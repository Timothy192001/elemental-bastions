import { Touches } from '../mobile-combat-touch-polish/touches.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'guard-release',
  label: 'Drop a queued second Block when another move releases it',
  mount() {
    let live = true
    const proto = Touches.prototype
    const release = proto['release']
    const finish = proto['release'] = function (this: Touches, held, left) {
      // A second tap waits for a frame with the guard down. If another
      // action ends that tap first, replaying it would raise Block with
      // no release left to lower it. Pointer IDs can be reused across taps.
      if (live && this['again']?.held === held) this['again'] = null
      release.call(this, held, left)
    }
    return () => {
      live = false
      if (proto['release'] === finish) proto['release'] = release
    }
  },
}

export default plugin
