import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-plan-switch',
  label: 'Keep the active battle plan after a refused switch',
  mount() {
    let live = true
    const give = BattlePlans.prototype.give
    const attempt = BattlePlans.prototype.give = function (this: BattlePlans, id) {
      const { plan, part, turns } = this
      if (!live || !plan || plan === id || this.match.stage !== 'outer') return give.call(this, id)

      // give() clears the old parties before either new party has orders.
      // Save the existing members only on a switch. The new plan creates
      // fresh members, so the old ones keep their accepted orders intact.
      const members = Array.from(this['members'])
      const detached = Array.from(this['theirs'])
      const main = this['main'], lure = this['lure']
      const elapsed = this['t'], ready = this['ready'], wait = this['wait']
      const refusal = give.call(this, id)
      if (refusal !== null && !this.plan) {
        // Neither party could start. Resume at the same point without
        // reissuing commands, spending cooldowns or recalling detachments.
        this.plan = plan
        this.part = part
        this.turns = turns
        this['main'] = main
        this['lure'] = lure
        this['t'] = elapsed
        this['ready'] = ready
        this['wait'] = wait
        for (const [squad, member] of members) this['members'].set(squad, member)
        for (const squad of detached) this['theirs'].add(squad)
      }
      return refusal
    }
    return () => {
      live = false
      if (BattlePlans.prototype.give === attempt) BattlePlans.prototype.give = give
    }
  },
}

export default plugin
