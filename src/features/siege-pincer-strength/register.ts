import { cooldownLeft } from '../../bases/siege/commands/index.ts'
import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// The plan inserts whole squads from left to right. Move only the divide
// between the wings so neither party has to cross through the other.
function balance(plan: BattlePlans): void {
  const members = plan['members']
  if (members.size < 3) return
  const left = plan['count'](0)
  const right = plan['count'](1)
  let gap = Math.abs(left - right)
  if (gap <= 1) return

  const { bands, commander } = plan.match
  const ids = Array.from(members.keys())
  // A cooldown on one squad can stall its whole party. Keep the original
  // groups if either the gathering or the immediate strike could be delayed.
  if (cooldownLeft(commander, 'regroup', ids) || cooldownLeft(commander, 'flank-left', ids)
    || cooldownLeft(commander, 'flank-right', ids)) return

  let soldiers = 0
  let split = 0
  for (let i = 1; i < ids.length; i++) {
    soldiers += bands.get(ids[i - 1])!.q.members.length
    const difference = Math.abs(left + right - 2 * soldiers)
    if (difference < gap) {
      gap = difference
      split = i
    }
  }
  if (!split) return
  for (let i = 0; i < ids.length; i++) members.get(ids[i])!.party = i < split ? 0 : 1
}

const plugin: FeaturePlugin = {
  id: 'siege-pincer-strength',
  label: 'Balance Pincer wings by surviving soldiers',
  mount() {
    let live = true
    const proto = BattlePlans.prototype
    const begin = proto['begin']
    // Once, before the first orders. Losses on the march must not
    // recall a squad or undo a separate order from the player.
    const form = proto['begin'] = function (this: BattlePlans, part) {
      if (live && this.plan === 'pincer' && part === 'gather') balance(this)
      begin.call(this, part)
    }
    return () => {
      live = false
      if (proto['begin'] === form) proto['begin'] = begin
    }
  },
}

export default plugin
