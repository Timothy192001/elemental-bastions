import type { CommandRequest } from '../../bases/siege/commands/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import type { FeaturePlugin } from '../types.ts'

// Retreat and Hold both issue regroup. Only the tray knows which was
// pressed. Remember the exact accepted request, never a refused tap.
const plugin: FeaturePlugin = {
  id: 'siege-army-retreat',
  label: 'Withdraw the marching ranks on Retreat',
  mount() {
    let live = true
    const retreats = new WeakSet<CommandRequest>()
    const give = Tray.prototype.give
    const record = Tray.prototype.give = function (this: Tray, id) {
      const m = this['match']
      const before = m?.['last']
      give.call(this, id)
      if (!live || id !== 'retreat' || m?.stage !== 'outer') return
      const request = m['last']
      if (request && request !== before && request.command === 'regroup' && this['given']?.order === request) {
        retreats.add(request)
      }
    }

    const step = Army.prototype.step
    const march = Army.prototype.step = function (this: Army, dt) {
      const m = this.match
      const request = m['last']
      if (live && dt > 0 && m.stage === 'outer' && !m.result && request && retreats.has(request)) {
        // Consume this request before the regular sync maps it to Hold.
        // A selected squad can fall back without stopping all three roads.
        this['last'] = request
        if (!request.squads) {
          this.order = null
          // Stop at the rear limit used by Rally. Leave room behind the
          // front for the rest of each column to form up across the camp.
          const home = this['start'] - 18
          const fronts = this['fronts']
          const distance = dt * 5.6 * (this.shape === 'phalanx' ? 0.78 : 1)
          for (let i = 0; i < fronts.length; i++) fronts[i] = Math.max(home, fronts[i] - distance)
        }
      }
      // The usual road widths, obstacle avoidance, turns, casualties and
      // volleys still apply. Any subsequent command supersedes Retreat.
      step.call(this, dt)
    }
    return () => {
      live = false
      if (Army.prototype.step === march) Army.prototype.step = step
      if (Tray.prototype.give === record) Tray.prototype.give = give
    }
  },
}

export default plugin
