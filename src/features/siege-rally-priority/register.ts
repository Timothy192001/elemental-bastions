import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { orderUnit, zoneState, type InnerUnit } from '../../bases/siege/inner/index.ts'
import type { Given } from '../clean-hud-orders/rules.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import { OrdersDrawer } from '../orders-drawer/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

// A squad escorting the hero through the Plaza has the same destination
// as a squad waiting to storm the core. Only the latter should move on.
interface Party {
  order: Given
  units: InnerUnit[]
  split: boolean
}

const plugin: FeaturePlugin = {
  id: 'siege-rally-priority',
  label: 'Keep reassigned squads with the hero after a breach',
  mount() {
    let live = true
    const inner = new WeakSet<HTMLElement>()
    const parties = new WeakMap<SiegeMatch, Party>()
    const give = Tray.prototype.give
    const remember = Tray.prototype.give = function (this: Tray, id) {
      const before = this['given']
      give.call(this, id)
      const order = this['given']
      const m = this['match']
      if (!live || !m?.inner || order === before || order?.stage !== 'inner') return
      const units = m.inner.units.filter(u => u.side === 'attacker' && u.soldiers > 0 && u.order === order.goal)
      inner.add(this.root)
      parties.set(m, { order, units, split: false })
    }

    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        if (live && result.ok && m.stage === 'inner') {
          const party = parties.get(m)
          if (party) {
            party.units = party.units.filter(u => u.soldiers > 0 && !result.squads.includes(u.id))
            party.split = true
            if (!party.units.length) {
              party.order.goal = null
              parties.delete(m)
            }
          }
        }
        return result
      }

      return {
        figures: [],
        step() {
          const party = live && parties.get(m)
          if (!party || !party.split) return
          const s = m.inner
          const { units, order } = party
          if (!s || s.result || m.stage !== 'inner' || !order.goal) {
            parties.delete(m)
            return
          }
          // Run before the tray checks destinations. Retire its cue if
          // only a detached escort remains at the old destination.
          const storm = order.goal === 'plaza' && zoneState(s, 'citadel').open
          let remaining = 0
          for (let i = 0; i < units.length; i++) {
            const u = units[i]
            if (!u.soldiers || u.order !== order.goal) continue
            units[remaining++] = u
            if (storm) orderUnit(s, u.id, 'core')
          }
          if (!remaining) {
            order.goal = null
            parties.delete(m)
          } else {
            if (remaining !== units.length) units.length = remaining
            if (storm) order.goal = 'core'
          }
        },
      }
    })

    // Rally → Focus Target → Rally can repeat the drawer's cached tile.
    const send = OrdersDrawer.prototype.give
    const refresh = OrdersDrawer.prototype.give = function (this: OrdersDrawer, id) {
      send.call(this, id)
      if (live && id === 'rally' && !this.isOpen && inner.has(this.root)) this['was'] = ''
    }
    return () => {
      live = false
      leave()
      if (Tray.prototype.give === remember) Tray.prototype.give = give
      if (OrdersDrawer.prototype.give === refresh) OrdersDrawer.prototype.give = send
    }
  },
}

export default plugin
