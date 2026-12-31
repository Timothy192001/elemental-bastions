import { laneAt } from '../siege-bf-battle-line-ai/ground.ts'
import { Lines } from '../siege-bf-battle-line-ai/lines.ts'
import type { FeaturePlugin } from '../types.ts'

// Use the battle line's eight metre allowance for nearby cover in both axes.
const REACH = 8
type Unit = Parameters<Lines['read']>[0]

const plugin: FeaturePlugin = {
  id: 'siege-local-hold',
  label: 'Keep Hold near the squad on the battlefield',
  modes: ['siege'],
  mount() {
    let live = true
    const origins = new WeakMap<Unit, { x: number; z: number }>()
    const read = Lines.prototype['read']
    const remember: typeof read = function (this: Lines, unit) {
      const previous = unit.request
      read.call(this, unit)
      if (!live || previous === unit.request || unit.action !== 'hold') return

      // Take one position per accepted Hold. A shove must not move the
      // destination, and All sends the same request to several squads.
      const { x, z } = unit.band.proxy
      origins.set(unit, { x, z })
      // Count strength and choose fallback cover on the occupied road.
      // The drawer keeps the ordered road for a subsequent Charge.
      if (this['orders']?.find(unit.band.id)?.lane) {
        unit.lane = laneAt(this.match.ground.field, x, z)
      }
    }
    Lines.prototype['read'] = remember

    const send = Lines.prototype['send']
    const hold: typeof send = function (this: Lines, unit, x, z, post) {
      // Check the actual slot after the line has spaced out its squads.
      // Leave morale retreats and other uses of regroup to their own routes.
      if (live && unit.action === 'hold' && !unit.retreat) {
        const origin = origins.get(unit)
        if (origin) {
          const dx = x - origin.x, dz = z - origin.z
          if (dx * dx + dz * dz >= REACH * REACH) {
            return send.call(this, unit, origin.x, origin.z)
          }
        }
      }
      return send.call(this, unit, x, z, post)
    }
    Lines.prototype['send'] = hold
    return () => {
      live = false
      if (Lines.prototype['read'] === remember) Lines.prototype['read'] = read
      if (Lines.prototype['send'] === hold) Lines.prototype['send'] = send
    }
  },
}

export default plugin
