import { cooldownLeft } from '../../bases/siege/commands/index.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// Feint needs one shield squad. Wait only if every live squad is recharging.
// Check before give() drops the old plan and issues the main party's orders.
function waitForShield(plans: BattlePlans): number {
  const squads = plans['standing']()
  if (squads.length < 2) return 0
  let wait = Infinity
  for (const squad of squads) {
    const left = cooldownLeft(plans.match.commander, 'shield-march', [squad.id])
    if (!left) return 0
    wait = Math.min(wait, left)
  }
  return wait
}

// The planner has picked the two roads and assigned the centre squad.
// If it can't march, take the ready squad nearest the decoy road's entrance.
function assignDecoy(plans: BattlePlans): void {
  const { bands, commander, ground } = plans.match
  const at = ground.field.lanes[plans['lure']].line[0]
  let original, replacement
  let best = Infinity
  for (const [id, member] of plans['members']) {
    const cooling = cooldownLeft(commander, 'shield-march', [id])
    if (member.party === 1) {
      if (!cooling) return
      original = member
    } else if (!cooling) {
      const { x, z } = bands.get(id)!.proxy
      const dx = x - at.x, dz = z - at.z
      const distance = dx * dx + dz * dz
      if (distance < best) {
        best = distance
        replacement = member
      }
    }
  }
  if (original && replacement) {
    original.party = 0
    replacement.party = 1
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-feint-decoy',
  label: 'Send a ready shield squad to lead a Feint',
  mount() {
    let live = true
    const proto = BattlePlans.prototype
    const give = proto.give
    const check = proto.give = function (this: BattlePlans, id) {
      if (live && id === 'feint' && this.plan !== id && this.match.stage === 'outer') {
        const wait = waitForShield(this)
        if (wait > 0) return `Ready in ${Math.ceil(wait)} s.`
      }
      return give.call(this, id)
    }
    const begin = proto['begin']
    const assign = proto['begin'] = function (this: BattlePlans, part) {
      begin.call(this, part)
      if (live && part === 'gather' && this.plan === 'feint') assignDecoy(this)
    }
    return () => {
      live = false
      if (proto.give === check) proto.give = give
      if (proto['begin'] === assign) proto['begin'] = begin
    }
  },
}

export default plugin
