// The hero's coat hangs as it was cut in the raid on the walkable base ("Defend"). Two features each hang a robe on that hero:
// `hero-cloth-folds-physics` always, `combat-siege` over it while there is a raid. Together they pulled the hem out into a
// sheet metres long. Now one moves a body at a time. Looks only. See README.md.
import type { Object3D } from 'three'
import { RobeMotion } from '../../bases/city-expansion/robe-secondary-physics/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { OneRobe } from './one.ts'

const plugin: FeaturePlugin = {
  id: 'raid-steady-robe',
  label: 'One robe a body',

  mount() {
    const proto = RobeMotion.prototype
    const { update } = proto
    const one = new OneRobe()
    let on = true
    const mine: typeof update = function (this: RobeMotion, dt, level) {
      // (one that would do nothing anyway asks for nothing)
      if (on && dt > 0 && this.enabled && !one.mayMove((this as unknown as { root: Object3D }).root, this)) return
      update.call(this, dt, level)
    }
    proto.update = mine
    return () => {
      on = false
      // (somebody may have wrapped it again since: theirs stays, and ours only passes on)
      if (proto.update === mine) proto.update = update
    }
  },
}

export default plugin
