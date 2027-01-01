import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-rally-standfast',
  label: 'Keep rallied ranks in place while the hero is down',
  modes: ['siege'],
  mount() {
    let live = true
    const place = Army.prototype['place']
    const deploy = Army.prototype['place'] = function (this: Army, i) {
      // Rally stops the fronts on a fall, but normal placement sends each
      // file sideways to its old road. Hold the ground already reached.
      // The lane guide assigns detached columns before this fallback.
      if (live && this.order === 'rally' && this.match.stage === 'outer' && this.match.hero?.up === false) {
        const f = this.figures[i]
        this['goalX'][i] = f.x
        this['goalZ'][i] = f.z
        return
      }
      place.call(this, i)
    }
    return () => {
      live = false
      if (Army.prototype['place'] === deploy) Army.prototype['place'] = place
    }
  },
}

export default plugin
