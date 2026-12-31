// Main's shared budget test for the woven siege banners (tests/siege-woven-banners.vitest.ts, "costs nearly no memory a
// frame") read 35 bytes a frame on most CI runs and 643 on some. That test imports the feature's own `stir`, so only a change
// to src/features/siege-woven-banners can move it: siege-woven-banners.patch here is that change, for the integrator.
// steady.ts is the same frame, checked and measured from this folder (fall-probe.ts, tests/main-ci-budget-tests-green-4.vitest.ts).
// README.md says what and why. Nothing on the page, nothing drawn, nothing done a frame: the plugin only gives the repair its
// name in the feature list.
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'main-ci-budget-tests-green-4',
  label: 'Steady siege banner frame',
  mount() {
    return () => {}
  },
}

export default plugin
