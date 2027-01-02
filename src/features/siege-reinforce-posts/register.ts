import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { cellAt, orderUnit, type InnerState, type InnerUnit, type InnerZone } from '../../bases/siege/inner/index.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import { OrdersDrawer } from '../orders-drawer/drawer.ts'
import type { FeaturePlugin } from '../types.ts'

// Count soldiers already assigned, including those still on the road.
// Break ties by walking distance through the streets.
function reinforce(s: InnerState, unit: InnerUnit, posts: InnerZone[]): void {
  const cell = cellAt(s.nav, unit.x, unit.z)
  let best: InnerZone | undefined
  let fewest = Infinity
  let shortest = Infinity
  for (const post of posts) {
    const distance = s.fields[post.id][cell]
    if (!post.open || !Number.isFinite(distance)) continue
    let count = 0
    for (const u of s.units) {
      if (u.side === 'attacker' && u.order === post.id) count += u.soldiers
    }
    if (count < fewest || (count === fewest && distance < shortest)) {
      best = post
      fewest = count
      shortest = distance
    }
  }
  if (best) orderUnit(s, unit.id, best.id)
}

const plugin: FeaturePlugin = {
  id: 'siege-reinforce-posts',
  label: 'Reinforce the thinnest post on Hold Line',
  mount(ctx) {
    let live = true
    const lines = new WeakMap<SiegeMatch, { posts: InnerZone[]; next: number }>()
    const give = OrdersDrawer.prototype.give
    const hold = OrdersDrawer.prototype.give = function (this: OrdersDrawer, id) {
      give.call(this, id)
      if (!live || id !== 'hold' || this.isOpen || ctx.mode !== 'siege') return
      const m = ctx.hook<SiegeMatch | null>('siegeMatch')
      if (m?.o.player !== 'attacker' || m.stage !== 'inner') return
      const s = m.inner
      if (!s || s.result || !s.reserve) return

      // siege-hold-posts has finished assigning the line. Remember the
      // places themselves so a wiped-out squad still leaves a post to fill.
      const posts = s.zones.filter(z => z.open && s.units.some(u =>
        u.side === 'attacker' && u.soldiers > 0 && u.order === z.id))
      if (posts.length) lines.set(m, { posts, next: s.units.length })
    }

    // Retreat and Focus Target go straight to the units, bypassing command.
    const extra = Tray.prototype.give
    const change = Tray.prototype.give = function (this: Tray, id) {
      const before = this['given']
      extra.call(this, id)
      const m = this['match']
      if (m && this['given'] !== before) lines.delete(m)
    }

    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      const receive = () => {
        const line = lines.get(m)
        const s = m.inner
        if (!live || !line || !s || s.result || m.stage !== 'inner') return
        while (line.next < s.units.length) {
          const u = s.units[line.next++]
          if (u.side === 'attacker' && u.soldiers > 0 && u.order === 'auto') reinforce(s, u, line.posts)
        }
        if (!s.reserve) lines.delete(m)
      }
      const command = m.command
      m.command = request => {
        // Let a detachment order win even on the tick a new squad joins.
        if (request.squads) receive()
        const result = command.call(m, request)
        if (result.ok && !request.squads) lines.delete(m)
        return result
      }
      return { figures: [], step: receive }
    })
    return () => {
      live = false
      leave()
      if (Tray.prototype.give === change) Tray.prototype.give = extra
      if (OrdersDrawer.prototype.give === hold) OrdersDrawer.prototype.give = give
    }
  },
}

export default plugin
