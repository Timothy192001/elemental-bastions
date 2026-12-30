import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { OrdersDrawer } from '../orders-drawer/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-charge-shortcut',
  label: 'Spread squads across the wall on keyboard Charge',
  mount(ctx) {
    let live = true
    const digit = OrdersDrawer.prototype.digit
    const shortcut = OrdersDrawer.prototype.digit = function (this: OrdersDrawer, n) {
      if (live && n === 1 && this.isOpen && ctx.mode === 'siege' && this.root.classList.contains('ebat-army')) {
        const match = ctx.hook<SiegeMatch | null>('siegeMatch')
        if (match?.stage === 'outer' && match.o.player === 'attacker') {
          // O then 1 used Attack Wall, so a column could all pick the same
          // section. Let Charge split the squads, handle a lone survivor
          // and share its cooldown with taps.
          const charge = this.root.querySelector<HTMLButtonElement>('button[data-tactic="charge"]:not([hidden])')
          if (charge && !charge.disabled) {
            charge.click()
            return true
          }
        }
      }
      return digit.call(this, n)
    }
    return () => {
      live = false
      if (OrdersDrawer.prototype.digit === shortcut) OrdersDrawer.prototype.digit = digit
    }
  },
}

export default plugin
