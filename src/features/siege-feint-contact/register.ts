import { FACE } from '../../bases/integration/stage3/ground.ts'
import { COMMAND_RULES } from '../../bases/siege/commands/index.ts'
import { SHIELD_MARCH } from '../../bases/siege/shield-march/march.ts'
import { PLAN } from '../siege-battle-plans/rules.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-feint-contact',
  label: 'Time the Feint to the decoy’s advance',
  mount() {
    let live = true
    const progress = new WeakMap<BattlePlans, { turn: number; best: number; moved: number; deadline: number }>()
    const formed = BattlePlans.prototype['formed']
    const ready = BattlePlans.prototype['formed'] = function (this: BattlePlans) {
      const due = formed.call(this)
      if (!live || this.plan !== 'feint' || this.match.stage !== 'outer') return due

      const { scene, commander, bands } = this.match
      for (let i = 0; i < scene.squads.length; i++) {
        const id = scene.squads[i].id
        const member = this['members'].get(id)
        if (member?.party !== 1 || !member.told) continue
        const order = commander.orders.get(id)
        const band = bands.get(id)
        if (order?.command !== 'shield-march' || order.task !== 'march'
          || !band?.q.members.length || band.q.broken) return due

        // A marching squad turns to fight only when an enemy closes in.
        // Seize that opening even if the scouts intercepted it far from the guns.
        if (band.chasing && !band.march.up) return true
        const z = band.proxy.z
        if (z > FACE - PLAN.lured || band.broken || band.q.members.length < SHIELD_MARCH.minSquad
          || this.match.timeLeft <= PLAN.column) return due

        // On an open road the old formation timer can run out first.
        // Allow one extra wait only while the decoy gains new ground.
        const t = this['t']
        let mark = progress.get(this)
        if (!mark || mark.turn !== this.turns) {
          mark = { turn: this.turns, best: z, moved: t, deadline: Infinity }
          progress.set(this, mark)
        }
        if (z > mark.best + COMMAND_RULES.arrive) {
          mark.best = z
          mark.moved = t
        }
        if (!due) return false
        if (mark.deadline === Infinity) mark.deadline = t + PLAN.wait
        return t >= mark.deadline || t - mark.moved >= COMMAND_RULES.strikeWait
      }
      return due
    }
    return () => {
      live = false
      if (BattlePlans.prototype['formed'] === ready) BattlePlans.prototype['formed'] = formed
    }
  },
}

export default plugin
