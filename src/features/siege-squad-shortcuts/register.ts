import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { EXTRAS } from '../clean-hud-orders/rules.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import { flankLane, TILES } from '../orders-drawer/rules.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-squad-shortcuts',
  label: 'Direct order shortcuts to the selected Siege squad',
  mount(ctx) {
    // The tray hears keys before the army drawer. Keep its existing focus,
    // pause and repeat checks, and only handle orders on the Squad lanes page.
    const key = Tray.prototype.key
    const shortcut = Tray.prototype.key = function (this: Tray, code) {
      const root = this.root
      if (ctx.mode !== 'siege' || !this.isOpen || this.onMore || !root.classList.contains('eblo-page')) {
        return key.call(this, code)
      }

      // Retreat and Focus Target command the whole army. Require an explicit
      // All selection, even if the selected squad just fell.
      const extra = EXTRAS.find(x => x.key === code)
      if (extra && !root.querySelector('.eblo-grid [data-squad=""][aria-pressed="true"]')) {
        const note = root.querySelector('.ebod-note')
        if (note) note.textContent = 'Select All for ' + extra.name
        return true
      }

      const digit = /^Digit([1-4])$/.exec(code)
      if (!digit) return key.call(this, code)
      const match = ctx.hook<SiegeMatch | null>('siegeMatch')
      if (!match || match.stage !== 'outer' || match.result || match.o.player !== 'attacker') return true

      // A tile tap already checks the live roster and cooldown. Never fall
      // through to the army shortcut if a tile or squad is unavailable.
      const action = TILES.attack[Number(digit[1]) - 1].id
      const tile = action === 'flank' ? `[data-lane="${flankLane(match)}"]` : `[data-maneuver="${action}"]`
      root.querySelector<HTMLButtonElement>('.eblo-grid button' + tile)?.click()
      return true
    }
    return () => {
      if (Tray.prototype.key === shortcut) Tray.prototype.key = key
    }
  },
}

export default plugin
