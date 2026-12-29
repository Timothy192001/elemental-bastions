import { zoneState } from '../../bases/siege/inner/index.ts'
import { StreetFight } from '../siege-after-breach/siege.ts'
import type { FeaturePlugin } from '../types.ts'

const noHelp = 'Their last reserves are already out.'

// The Workshop slows surviving guns. The Training Ground stops future
// reinforcements. Split Up still explicitly asks for both places.
function spent(fight: StreetFight): string | null {
  const s = fight.match.inner
  if (!s || s.result || fight.part !== 'detour') return null
  if (fight.detour === 'help' && s.relief === 0) return noHelp
  if (fight.detour === 'guns') {
    for (const gun of s.turrets) if (gun.hp > 0) return null
    return 'The last gun is down.'
  }
  return null
}

const plugin: FeaturePlugin = {
  id: 'siege-detour-objectives',
  label: 'Resume the advance when a Siege detour loses its purpose',
  mount() {
    let live = true
    const proto = StreetFight.prototype
    const give = proto.give
    const check = proto.give = function (this: StreetFight, id) {
      // Quiet Guns already rejects an empty target. Give Cut Off Help
      // the same check before it can replace a useful army order.
      const m = this.match
      if (live && id === 'help' && m.stage === 'inner' && m.inner && !m.inner.result
        && m.inner.relief === 0 && !zoneState(m.inner, 'barracks').taken) return noHelp
      return give.call(this, id)
    }

    // The plan checks its squads before sending them on. At this point
    // direct orders are excluded and normal captures and timeouts have
    // already changed phase. Reuse that transition without claiming land.
    const send = proto['send']
    const advance = proto['send'] = function (this: StreetFight) {
      const reason = live && spent(this)
      if (reason) this['begin']('storm')
      send.call(this)
      if (reason) this.say(reason + ' Storm on!')
    }
    return () => {
      live = false
      if (proto['send'] === advance) proto['send'] = send
      if (proto.give === check) proto.give = give
    }
  },
}

export default plugin
