import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { orderUnit } from '../../bases/siege/inner/index.ts'
import { Tray } from '../clean-hud-orders/tray.ts'
import type { FeaturePlugin } from '../types.ts'

const plugin: FeaturePlugin = {
  id: 'siege-inner-retreat',
  label: 'Bring reinforcements back to the gate during Retreat',
  mount() {
    let live = true
    const next = new WeakMap<SiegeMatch, number>()
    const give = Tray.prototype.give
    const remember = Tray.prototype.give = function (this: Tray, id) {
      const before = this['given']
      give.call(this, id)
      const order = this['given']
      const m = this['match']
      if (!live || order === before || order?.stage !== 'inner' || m?.o.player !== 'attacker' || !m.inner) return
      next.delete(m)
      if (id !== 'retreat') return

      // The tray sends units straight to the gate. Register the same order
      // with the commander so the opening tactic also yields to the player.
      if (m.command({ command: 'regroup' }).ok && m.inner.reserve > 0) next.set(m, m.inner.units.length)
    }

    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      // Both armies append waves to this list. Read each arrival once so
      // a squad sent out again can never be pulled back on the next tick.
      const receive = () => {
        const first = next.get(m)
        const s = m.inner
        if (!live || first === undefined || !s || s.result || m.stage !== 'inner' || first === s.units.length) return
        for (let i = first; i < s.units.length; i++) {
          const u = s.units[i]
          if (u.side === 'attacker' && u.order === 'auto') orderUnit(s, u.id, 'gate-court')
        }
        if (s.reserve > 0) next.set(m, s.units.length)
        else next.delete(m)
      }

      const command = m.command
      m.command = request => {
        // A squad may get its own orders on the very step it arrives.
        if (request.squads) receive()
        const result = command.call(m, request)
        if (result.ok && !request.squads) next.delete(m)
        return result
      }
      return { figures: [], step: receive }
    })

    return () => {
      live = false
      leave()
      if (Tray.prototype.give === remember) Tray.prototype.give = give
    }
  },
}

export default plugin
