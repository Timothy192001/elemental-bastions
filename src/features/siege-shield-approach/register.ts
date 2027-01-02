import { COMMAND_RULES } from '../../bases/siege/commands/index.ts'
import { SHIELD_MARCH } from '../../bases/siege/shield-march/march.ts'
import { PLAN } from '../siege-battle-plans/rules.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// The long approach can take more than 45 seconds even before the
// column reaches turret range. Only count ground gained by this plan.
function front(plan: BattlePlans): number {
  const { scene, commander, bands } = plan.match
  let z = -Infinity
  for (let i = 0; i < scene.squads.length; i++) {
    const squad = scene.squads[i]
    if (squad.soldiers < SHIELD_MARCH.minSquad || !plan['members'].has(squad.id)) continue
    const order = commander.orders.get(squad.id)
    if (order?.command !== 'shield-march' || order.task !== 'march') continue
    const band = bands.get(squad.id)
    if (band && !band.broken && !band.q.broken) z = Math.max(z, band.proxy.z)
  }
  return z
}

const plugin: FeaturePlugin = {
  id: 'siege-shield-approach',
  label: 'Keep Shield March together on the long approach',
  mount() {
    let live = true
    const progress = new WeakMap<BattlePlans, { turn: number; best: number; moved: number }>()
    const formed = BattlePlans.prototype['formed']
    const ready = BattlePlans.prototype['formed'] = function (this: BattlePlans) {
      const due = formed.call(this)
      if (!live || this.plan !== 'column' || this.match.stage !== 'outer') return due
      const t = this['t']
      if (due && (t < PLAN.column || this['nearWall'](0, PLAN.storm) || this.match.timeLeft <= PLAN.column)) return true

      // A new plan starts with no credit. Regaining ground after a
      // knockback or shuffling in place must not keep resetting the wait.
      const z = front(this)
      let mark = progress.get(this)
      if (!mark || mark.turn !== this.turns) {
        mark = { turn: this.turns, best: z, moved: 0 }
        progress.set(this, mark)
      }
      if (z > mark.best + COMMAND_RULES.arrive) {
        if (Number.isFinite(mark.best)) mark.moved = t
        mark.best = z
      }
      return due && (z === -Infinity || t - mark.moved >= COMMAND_RULES.strikeWait)
    }
    return () => {
      live = false
      if (BattlePlans.prototype['formed'] === ready) BattlePlans.prototype['formed'] = formed
    }
  },
}

export default plugin
