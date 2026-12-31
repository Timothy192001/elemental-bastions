// The wall stairs' garrison ticks for next to nothing left behind (lean-stairs.ts, README.md): the same men on the same
// steps, only without the kilobytes a tick the old tick could leave once the engine had thrown its fast copy away.
// Nothing on the page, nothing drawn, no settings. Runs before siege-wall-stairs mounts (folder order), and changes the
// prototype, so every siege's WallStairs ticks the lean way, however it was made.
import type { FeaturePlugin } from '../types.ts'
import { installLeanStairs } from './lean-stairs.ts'

const plugin: FeaturePlugin = {
  id: 'main-ci-budget-tests-green-3',
  label: 'Lean wall-stairs tick',

  mount() {
    return installLeanStairs()
  },
}

export default plugin
