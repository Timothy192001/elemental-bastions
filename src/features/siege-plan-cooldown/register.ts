import { FACE } from '../../bases/integration/stage3/ground.ts'
import { cooldownLeft } from '../../bases/siege/commands/index.ts'
import { PLAN } from '../siege-battle-plans/rules.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// A Feint puts only the lure on shield cooldown. Shield March needs every
// squad at once, so that one cooldown can reject the entire replacement.
// Check before give() clears the current plan and its squad overrides.
function marchWait(plans: BattlePlans): number {
  const { bands, commander } = plans.match
  const squads: string[] = []
  for (const band of bands.values()) {
    if (band.q.side !== 'attack' || !band.q.members.length) continue
    // At the wall the plan starts directly with an attack, without shields.
    if (band.proxy.z > FACE - PLAN.storm) return 0
    squads.push(band.id)
  }
  return squads.length < 2 ? 0 : cooldownLeft(commander, 'shield-march', squads)
}

const plugin: FeaturePlugin = {
  id: 'siege-plan-cooldown',
  label: 'Keep the current plan while Shield March recharges',
  mount() {
    let live = true
    const give = BattlePlans.prototype.give
    const guarded: typeof give = function (this: BattlePlans, id) {
      if (live && id === 'column' && this.plan && this.plan !== id && this.match.stage === 'outer') {
        const wait = marchWait(this)
        if (wait > 0) return `Ready in ${Math.ceil(wait)} s.`
      }
      return give.call(this, id)
    }
    BattlePlans.prototype.give = guarded
    return () => {
      live = false
      if (BattlePlans.prototype.give === guarded) BattlePlans.prototype.give = give
    }
  },
}

export default plugin
