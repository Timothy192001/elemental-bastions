import { joinSieges } from '../../bases/integration/stage3/followers.ts'
import { inPolygon } from '../../bases/layout/geometry.ts'
import { INNER, cellAt, orderUnit, troopsInside, zoneState, type InnerState, type InnerUnit } from '../../bases/siege/inner/index.ts'
import type { FeaturePlugin } from '../types.ts'

function gunsUp(s: InnerState): boolean {
  if (!s.turretFire) return false
  for (let i = 0; i < s.turrets.length; i++) if (s.turrets[i].hp > 0) return true
  return false
}

function canReach(s: InnerState, u: InnerUnit): boolean {
  const cell = cellAt(s.nav, u.x, u.z)
  if (cell < 0 || 2 * u.soldiers > troopsInside(s, 'attacker')) return false
  // An abandoned capture drains while the new crew follows the streets.
  const travel = s.fields.forge[cell] / u.speed
  const progress = Math.max(0, zoneState(s, 'forge').progress - travel / INNER.capture.drain)
  const capture = (1 - progress) * INNER.capture.zone * Math.max(1, INNER.capture.crew / u.soldiers)
  return travel + capture < INNER.limit - s.time
}

const plugin: FeaturePlugin = {
  id: 'siege-workshop-relief',
  label: 'Replace a fallen Workshop flank with one reserve wave',
  mount() {
    let live = true
    const leave = joinSieges(m => {
      if (m.o.player !== 'attacker') return null
      let wing: InnerUnit | undefined
      let next = 0
      let replaced = false
      const command = m.command
      m.command = request => {
        const result = command.call(m, request)
        const s = m.inner
        if (!live || !result.ok || !s || m.stage !== 'inner') return result
        if (request.squads) {
          if (wing && (!wing.soldiers || result.squads.includes(wing.id))) wing = undefined
          return result
        }
        // The existing Flank order chooses the first squad and objective.
        // Only follow an actual Workshop assignment, never a Training Ground raid.
        wing = request.command === 'scatter' && s.reserve > 0
          ? s.units.find(u => u.side === 'attacker' && u.soldiers > 0 && u.order === 'forge')
          : undefined
        next = s.units.length
        replaced = false
        return result
      }

      return {
        figures: [],
        step() {
          if (!wing) return
          const s = m.inner
          if (!s || s.result || m.stage !== 'inner' || wing.order !== 'forge' || (!live && !replaced)) {
            wing = undefined
            return
          }
          if (!replaced && wing.soldiers) {
            next = s.units.length
            return
          }
          const zone = zoneState(s, 'forge')
          const useful = live && zone.open && !zone.taken && gunsUp(s)
          if (replaced) {
            // Keep the original half-army rule, including its exception
            // for an uncontested capture already in progress.
            const main = troopsInside(s, 'attacker') - wing.soldiers
            if (wing.soldiers && useful && (main >= wing.soldiers ||
              (main > 0 && zone.progress > 0 && !zone.contested && inPolygon(zone.area, wing.x, wing.z)))) return
            if (wing.soldiers) orderUnit(s, wing.id, 'auto')
            wing = undefined
            return
          }

          // Retreat and Focus Target bypass match.command. Do not revive a
          // flank after the player has sent the surviving force elsewhere.
          for (let i = 0; i < s.units.length; i++) {
            const u = s.units[i]
            if (u.side === 'attacker' && u.soldiers && u.order !== 'auto') {
              wing = undefined
              return
            }
          }
          // Both armies append reinforcements. Leave earlier waves alone.
          while (useful && next < s.units.length) {
            const u = s.units[next++]
            if (u.side !== 'attacker' || !u.soldiers || !canReach(s, u)) continue
            if (orderUnit(s, u.id, 'forge')) {
              wing = u
              replaced = true
              return
            }
          }
          if (!useful || !s.reserve) wing = undefined
        },
      }
    })
    return () => {
      live = false
      leave()
    }
  },
}

export default plugin
