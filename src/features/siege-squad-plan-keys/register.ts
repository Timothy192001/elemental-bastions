import { PLANS } from '../siege-battle-plans/rules.ts'
import { PlanTiles } from '../siege-battle-plans/tiles.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-squad-plan-keys',
  label: 'Require All for battle plan shortcuts on Squad lanes',
  mount() {
    // The plan keys reach a separate handler from Retreat and Focus Target.
    // Keep its existing keyboard checks and only guard the Squad lanes page.
    const key = PlanTiles.prototype.key
    let live = true
    const guarded = PlanTiles.prototype.key = function (this: PlanTiles, code) {
      const plan = live && this.open && PLANS.find(p => p.key === code)
      if (plan) {
        const root = this.row.closest('.ebod-siege.eblo-page:not(.ebho-2)')
        // A fallen squad can leave no pressed selector. That still isn't All.
        if (root && !root.querySelector('.eblo-grid button[data-squad=""][aria-pressed="true"]:enabled')) {
          const note = root.querySelector('.ebod-note')
          if (note) note.textContent = 'Select All for ' + plan.name
          return true
        }
      }
      return key.call(this, code)
    }
    return () => {
      live = false
      if (PlanTiles.prototype.key === guarded) PlanTiles.prototype.key = key
    }
  },
}

export default plugin
