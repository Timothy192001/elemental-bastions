import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { OrdersDrawer } from '../orders-drawer/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-hold-shortcut',
  label: 'Keep squads near the front on keyboard Hold',
  mount(ctx) {
    let live = true
    const digit = OrdersDrawer.prototype.digit
    const shortcut = OrdersDrawer.prototype.digit = function (this: OrdersDrawer, n) {
      // O then 2 normally uses the old Regroup tile, which only offers
      // muster points and the first road junction. The army's Hold tile
      // can gather at any nearby waypoint, even at the foot of the wall.
      if (live && n === 2 && this.isOpen && ctx.mode === 'siege' && this.root.classList.contains('ebat-army')) {
        const match = ctx.hook<SiegeMatch | null>('siegeMatch')
        if (match?.stage === 'outer' && match.o.player === 'attacker') {
          const hold = this.root.querySelector<HTMLButtonElement>('button[data-tactic="hold"]:not([hidden])')
          if (hold && !hold.disabled) {
            // Use the same acceptance, cooldown message and close action as a tap.
            hold.click()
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
