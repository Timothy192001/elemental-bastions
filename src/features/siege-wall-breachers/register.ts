import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-wall-breachers',
  label: 'Send breachers to the selected wall',
  mount() {
    let live = true
    const step = Army.prototype.step
    const march = Army.prototype.step = function (this: Army, dt) {
      const m = this.match
      const request = m['last']
      if (!live || dt <= 0 || m.stage !== 'outer' || m.result || request?.command !== 'attack-wall' || !request.target) {
        return step.call(this, dt)
      }

      // The commander records only accepted orders. An explicit wall strike
      // is called "gate" by the ranks even when the squads target a side.
      const { lanes } = m.ground.field
      const road = request.target === lanes.left.goal ? 'left' : request.target === lanes.right.goal ? 'right' : null
      if (!road) return step.call(this, dt)

      // Consume the order before step's own sync. Use the flank's marching
      // pace and hammer slots together, keeping the original order for the tray.
      this['sync']()
      if (this.order !== 'gate') return step.call(this, dt)
      this.order = road
      try {
        step.call(this, dt)
      } finally {
        if (this.order === road && this['last'] === request) this.order = 'gate'
      }
    }
    return () => {
      live = false
      if (Army.prototype.step === march) Army.prototype.step = step
    }
  },
}

export default plugin
