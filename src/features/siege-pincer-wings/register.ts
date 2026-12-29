import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { Army } from '../astra-siege-grand-army-tactics/army.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// A Pincer can issue two orders in one tick. The army normally sees only
// the last one. Count only the squads still following the plan, and only
// orders the commander accepted (one flank may still be on cooldown).
function wings(plan: BattlePlans): number {
  const { scene, commander } = plan.match
  let mask = 0
  for (let i = 0; i < scene.squads.length; i++) {
    const id = scene.squads[i].id
    if (!plan['members'].has(id)) continue
    const command = commander.orders.get(id)?.command
    if (command === 'flank-left') mask |= 1
    if (command === 'flank-right') mask |= 2
  }
  return mask
}

const plugin: FeaturePlugin = {
  id: 'siege-pincer-wings',
  label: 'Bring both army wings into the Pincer',
  mount() {
    let live = true
    const plans = new WeakMap<SiegeMatch, { controller: BattlePlans; split: boolean }>()
    const give = BattlePlans.prototype.give
    const remember = BattlePlans.prototype.give = function (this: BattlePlans, id) {
      const why = give.call(this, id)
      if (live && !why && id === 'pincer') plans.set(this.match, { controller: this, split: false })
      return why
    }

    const advance = Army.prototype['advance']
    const march = Army.prototype['advance'] = function (this: Army, dt) {
      const m = this.match
      const state = live && plans.get(m)
      if (!state) return advance.call(this, dt)
      state.split = false
      if (state.controller.plan !== 'pincer' || m.stage !== 'outer') return advance.call(this, dt)

      const fronts = this['fronts']
      if (state.controller.part === 'gather') {
        // The middle stays at its post. Never pull a wing back if the
        // player called the plan after passing the assembly point.
        const lanes = m.ground.field.lanes
        const distance = dt * 4.7 * (this.shape === 'phalanx' ? 0.78 : 1)
        fronts[1] += Math.min(distance, Math.max(0, lanes.left.line[1].z - fronts[1]))
        fronts[2] += Math.min(distance, Math.max(0, lanes.right.line[1].z - fronts[2]))
        return
      }

      const mask = wings(state.controller)
      if (mask !== 3) {
        if (mask) this.order = mask === 1 ? 'left' : 'right'
        return advance.call(this, dt)
      }

      // Evaluate each flank from the same starting line. Take the leading
      // road from each and the support road once. No soldier moves twice.
      const center = fronts[0], right = fronts[2]
      this.order = 'left'
      advance.call(this, dt)
      const left = fronts[1]
      fronts[0] = center
      fronts[2] = right
      this.order = 'right'
      advance.call(this, dt)
      fronts[1] = left
      this.order = null
      state.split = true
    }

    // Only the breachers take a different slot on a flanking road.
    // Keep the army's ordinary layouts, clearance and collision handling.
    const place = Army.prototype['place']
    const deploy = Army.prototype['place'] = function (this: Army, i) {
      if (i % 4 !== 2 || this.order !== null || !live || !plans.get(this.match)?.split) return place.call(this, i)
      const lane = (i >> 2) % 3
      this.order = lane === 1 ? 'left' : lane === 2 ? 'right' : null
      try {
        place.call(this, i)
      } finally {
        this.order = null
      }
    }

    return () => {
      live = false
      if (Army.prototype['advance'] === march) Army.prototype['advance'] = advance
      if (Army.prototype['place'] === deploy) Army.prototype['place'] = place
      if (BattlePlans.prototype.give === remember) BattlePlans.prototype.give = give
    }
  },
}

export default plugin
