// The garrison on the stairs up a besieged wall (src/features/siege-wall-stairs), ticked without leaving a heap of small
// numbers behind: quick.ts. Nothing on the page; every man stands, turns and runs exactly where he did.
import type { FeaturePlugin } from '../types.ts'
import { WallStairs } from '../siege-wall-stairs/siege.ts'
import { quickStep } from './quick.ts'

const plugin: FeaturePlugin = {
  id: 'siege-wall-stairs-alloc-budget',
  label: 'Siege wall stairs without per-tick garbage',

  mount() {
    const step = WallStairs.prototype.step
    const quick = quickStep()
    WallStairs.prototype.step = quick
    return () => {
      if (WallStairs.prototype.step === quick) WallStairs.prototype.step = step
    }
  },
}

export default plugin
