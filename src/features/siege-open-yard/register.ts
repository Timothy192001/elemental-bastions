// The middle of the yard is open in a base siege. Last Stand's Heartstone is hidden there but was still solid: the hero ran on the
// spot against nothing, half way between the gate and the Citadel. No button, nothing on the page. README.md.
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeaturePlugin } from '../types.ts'
import { clearYard, restoreYard } from './yard.ts'

const plugin: FeaturePlugin = {
  id: 'siege-open-yard',
  label: 'Nothing unseen stands in the yard of a siege',

  mount(ctx) {
    // (a match sets its cores down before its siege is made, and drops the last siege before that; a rematch is a new siege)
    const offs = [
      around(Stage3.prototype, 'init', (init) => function (this: Stage3) {
        init.call(this)
        clearYard(ctx.scene)
      }),
      around(Stage3.prototype, 'dispose', (dispose) => function (this: Stage3) {
        dispose.call(this)
        restoreYard(ctx.scene)
      }),
    ]
    return () => {
      for (const off of offs) off()
      restoreYard(ctx.scene)
    }
  },
}

export default plugin
