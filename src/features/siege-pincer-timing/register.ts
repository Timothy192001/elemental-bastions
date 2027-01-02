import { BattlePlans } from '../siege-battle-plans/siege.ts'
import type { FeaturePlugin } from '../types.ts'

// The commander accepts or refuses a whole wing at once. Check only the
// flank each current member will actually take, before either side commits.
function recharging(plan: BattlePlans): boolean {
  const { commander } = plan.match
  for (const [id, member] of plan['members']) {
    const flank = member.party === 0 ? 'flank-left' : 'flank-right'
    const ready = commander.plans.get(id)?.readyAt[flank]
    if (ready !== undefined && ready > commander.clock) return true
  }
  return false
}

const plugin: FeaturePlugin = {
  id: 'siege-pincer-timing',
  label: 'Launch both Pincer wings together',
  mount() {
    let live = true
    const waiting = new WeakSet<BattlePlans>()
    const proto = BattlePlans.prototype
    const formed = proto['formed']
    const check = proto['formed'] = function (this: BattlePlans) {
      const ready = formed.call(this)
      if (!live || this.plan !== 'pincer') return ready
      if (ready && recharging(this)) {
        waiting.add(this)
        return false
      }
      waiting.delete(this)
      return ready
    }

    // A Pincer ordered past the forks would normally strike immediately.
    // During the extra wait use Hold's nearest waypoint for each wing,
    // so a cooling flank never calls both parties back to the first fork.
    const issue = proto['issue']
    const hold = proto['issue'] = function (this: BattlePlans, request) {
      if (!live || this.plan !== 'pincer' || request.command !== 'regroup' || !waiting.has(this)) {
        return issue.call(this, request)
      }
      const { ground } = this.match.commander
      const { rally } = ground
      ground.rally = undefined
      try {
        return issue.call(this, request)
      } finally {
        ground.rally = rally
      }
    }
    return () => {
      live = false
      if (proto['issue'] === hold) proto['issue'] = issue
      if (proto['formed'] === check) proto['formed'] = formed
    }
  },
}

export default plugin
