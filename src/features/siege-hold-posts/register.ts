import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { inPolygon } from '../../bases/layout/geometry.ts'
import { cellAt, orderUnit, type InnerState, type InnerUnit, type InnerZoneId } from '../../bases/siege/inner/index.ts'
import type { Given } from '../clean-hud-orders/rules.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import { OrdersDrawer } from '../orders-drawer/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

// Finish securing the ground already occupied. A squad between posts
// falls back along the streets to friendly ground or the breach.
function post(s: InnerState, u: InnerUnit): InnerZoneId {
  const cell = cellAt(s.nav, u.x, u.z)
  let best: InnerZoneId = 'gate-court'
  let cost = Infinity
  for (const zone of s.zones) {
    if (!zone.open) continue
    const distance = s.fields[zone.id][cell]
    if (!Number.isFinite(distance)) continue
    if (inPolygon(zone.area, u.x, u.z)) return zone.id
    if ((zone.taken || zone.id === 'gate-court') && distance < cost) {
      cost = distance
      best = zone.id
    }
  }
  return best
}

const plugin: FeaturePlugin = {
  id: 'siege-hold-posts',
  label: 'Hold captured ground inside the walls',
  mount(ctx) {
    let live = true
    const pending = new WeakMap<HTMLElement, Given>()
    const extra = Tray.prototype.give
    const remember = Tray.prototype.give = function (this: Tray, id) {
      extra.call(this, id)
      const order = this['given']
      if (live && order?.stage === 'inner') pending.set(this.root, order)
    }

    // Use the drawer's accepted Hold Line only. The squad wheel still
    // has its own Regroup and Retreat still goes all the way to the gate.
    const give = OrdersDrawer.prototype.give
    const hold = OrdersDrawer.prototype.give = function (this: OrdersDrawer, id) {
      give.call(this, id)
      if (!live || id !== 'hold' || this.isOpen || ctx.mode !== 'siege') return
      const m = ctx.hook<SiegeMatch | null>('siegeMatch')
      if (m?.o.player !== 'attacker' || m.stage !== 'inner' || !m.inner || m.inner.result) return

      // An earlier Focus Target would otherwise send the Plaza defenders
      // on to the core as soon as it opens. Let the tray retire its cue
      // even when the same post or tile is chosen twice.
      const previous = pending.get(this.root)
      if (previous) {
        previous.goal = null
        pending.delete(this.root)
        this['was'] = ''
      }
      for (const u of m.inner.units) {
        if (u.side === 'attacker' && u.soldiers > 0) orderUnit(m.inner, u.id, post(m.inner, u))
      }
    }
    return () => {
      live = false
      if (OrdersDrawer.prototype.give === hold) OrdersDrawer.prototype.give = give
      if (Tray.prototype.give === remember) Tray.prototype.give = extra
    }
  },
}

export default plugin
